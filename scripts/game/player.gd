extends CharacterBody3D
## Networked crewman: a first-person capsule on the host-authoritative sim loop.
##   - The owning peer samples ONE input command per physics tick (see crew_motor.gd for
##     its shape) and sends it to the host. The host queues it and never trusts anything
##     else from the client.
##   - Only the host simulates: each tick it consumes one queued command per crewman and
##     steps movement (walk / sprint / jump) and digging. All game state lives here on the
##     host body; a MultiplayerSynchronizer (authority = host) snapshots it to every peer.
##   - Every peer, the host's own player included, draws from that state. The local
##     player's first-person camera (main.gd) takes its look straight from local input so
##     looking around never waits on the network.
## Single player is simply hosting with nobody joined: same code path.

const CrewMotor := preload("res://scripts/game/crew_motor.gd")

const DIG_REACH := 1.6
const MOUSE_SENS := 0.0022
const MAX_PITCH := PI / 2.0 - 0.01
const MAX_QUEUED_CMDS := 4 # cap a client's input backlog so latency can't build up

## Peer that controls this body (set from spawn data before entering the tree).
var peer_id := 1
## Replicated state (host writes, everyone reads).
var pitch := 0.0
var swing := 0.0 # 0..1 shovel swing phase, drives the shovel pose
var digging := false
var prying := false
var grounded := false
var speed := 0.0 # horizontal, m/s (HUD / debugging)

## Owner-only look, applied to the local camera immediately.
var look_yaw := 0.0
var look_pitch := 0.0
## A bot can drive this player for tests: returns a command Dictionary, or the legacy
## [world_move: Vector2, dig: bool] pair.
var bot_input: Callable

# Owner-side command building
var _seq := 0
var _jumps := 0
# Host-side
var _motor := CrewMotor.new()
var _queue: Array[Dictionary] = []
var _last_cmd := CrewMotor.empty_command()
var _last_seq := 0

var _visual: Node3D
var _tag: Label3D
## Smoothed drawing: the body moves once per physics tick; the visual is drawn between
## the last two tick positions so it glides at any frame rate.
var _pos_prev := Vector3.INF
var _pos_cur := Vector3.INF
var _shovel: Node3D
var _sync: MultiplayerSynchronizer


func setup(id: int, color: Color, display_name := "") -> void:
	peer_id = id
	name = "Player_%d" % id
	CrewMotor.setup_body(self)
	_build_body(color)
	_build_tag(display_name if display_name != "" else "Player", color)
	_sync = MultiplayerSynchronizer.new()
	_sync.name = "Sync"
	var cfg := SceneReplicationConfig.new()
	for prop in [":position", ":rotation", ":pitch", ":swing", ":digging", ":prying", ":grounded", ":speed"]:
		var path := NodePath("." + prop)
		cfg.add_property(path)
		cfg.property_set_replication_mode(path, SceneReplicationConfig.REPLICATION_MODE_ALWAYS)
		cfg.property_set_spawn(path, true)
	_sync.replication_config = cfg
	_sync.replication_interval = 0.0 # every network frame (physics tick)
	add_child(_sync)


func _ready() -> void:
	_motor.spawn_point = position
	look_yaw = rotation.y
	# First person: you don't see your own capsule or name tag (they'd block the view).
	_visual.visible = not is_local()


func is_local() -> bool:
	return peer_id == multiplayer.get_unique_id()


func eye_position() -> Vector3:
	return global_position + Vector3(0, CrewMotor.EYE_HEIGHT, 0)


func _build_body(color: Color) -> void:
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = CrewMotor.RADIUS
	cap.height = CrewMotor.HEIGHT
	col.shape = cap
	col.position.y = CrewMotor.HEIGHT * 0.5
	add_child(col)

	_visual = Node3D.new()
	_visual.name = "Visual"
	add_child(_visual)

	var body := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = CrewMotor.RADIUS
	cm.height = CrewMotor.HEIGHT
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	cm.material = mat
	body.mesh = cm
	body.position.y = CrewMotor.HEIGHT * 0.5
	_visual.add_child(body)

	# Nose: a block sticking out of the face so you can see which way it faces.
	var nose := MeshInstance3D.new()
	var nm := BoxMesh.new()
	nm.size = Vector3(0.14, 0.14, 0.32)
	var nmat := StandardMaterial3D.new()
	nmat.albedo_color = color.darkened(0.45)
	nm.material = nmat
	nose.mesh = nm
	nose.position = Vector3(0, 1.5, -CrewMotor.RADIUS - 0.08)
	_visual.add_child(nose)

	# Hat brim so facing is readable.
	var hat := MeshInstance3D.new()
	var hm := BoxMesh.new()
	hm.size = Vector3(0.5, 0.25, 0.5)
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color(0.08, 0.07, 0.06)
	hm.material = hmat
	hat.mesh = hm
	hat.position = Vector3(0, 1.85, 0)
	_visual.add_child(hat)

	# Shovel: pivot at the hands, blade forward (-Z).
	_shovel = Node3D.new()
	_shovel.position = Vector3(0.3, 1.0, -0.2)
	var shaft := MeshInstance3D.new()
	var sm := BoxMesh.new()
	sm.size = Vector3(0.06, 0.06, 1.1)
	var smat := StandardMaterial3D.new()
	smat.albedo_color = Color(0.45, 0.3, 0.15)
	sm.material = smat
	shaft.mesh = sm
	shaft.position.z = -0.55
	_shovel.add_child(shaft)
	var blade := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.3, 0.04, 0.35)
	var bmat := StandardMaterial3D.new()
	bmat.albedo_color = Color(0.6, 0.62, 0.65)
	bm.material = bmat
	blade.mesh = bm
	blade.position.z = -1.2
	_shovel.add_child(blade)
	_visual.add_child(_shovel)


## Floating name tag over the head, in the crewman's colour; always readable, even
## through a grave or wall, so you can find your mate.
func _build_tag(text: String, color: Color) -> void:
	_tag = Label3D.new()
	_tag.name = "NameTag"
	_tag.text = text
	_tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_tag.no_depth_test = true
	_tag.fixed_size = false
	_tag.pixel_size = 0.006
	_tag.font_size = 64
	_tag.outline_size = 14
	_tag.modulate = color.lightened(0.35)
	_tag.outline_modulate = Color(0, 0, 0, 0.85)
	_tag.position.y = 2.35
	_visual.add_child(_tag)


func display_name() -> String:
	return _tag.text


## Where to draw the body this frame (between physics ticks).
func smoothed_position() -> Vector3:
	if _pos_prev == Vector3.INF:
		return global_position
	return _pos_prev.lerp(_pos_cur, Engine.get_physics_interpolation_fraction())


func _process(_delta: float) -> void:
	_visual.global_position = smoothed_position()
	# The local crewman turns with your mouse straight away, not a tick later.
	_visual.rotation.y = wrapf(look_yaw - rotation.y, -PI, PI) if is_local() else 0.0


# --- owner: input ----------------------------------------------------------------

static func mouse_captured() -> bool:
	return Input.mouse_mode == Input.MOUSE_MODE_CAPTURED


func _unhandled_input(event: InputEvent) -> void:
	if not is_local():
		return
	# A click on the game (not on a menu button) locks the mouse.
	if event is InputEventMouseButton and event.pressed and not mouse_captured():
		get_viewport().gui_release_focus()
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		get_viewport().set_input_as_handled()


func _input(event: InputEvent) -> void:
	if not is_local() or not mouse_captured():
		return
	if event is InputEventMouseMotion:
		look_yaw = wrapf(look_yaw - event.relative.x * MOUSE_SENS, -PI, PI)
		look_pitch = clampf(look_pitch - event.relative.y * MOUSE_SENS, -MAX_PITCH, MAX_PITCH)
	elif event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_SPACE: # (Esc opens the pause menu: main.gd)
			_jumps += 1


func _sample_command() -> Dictionary:
	_seq += 1
	var cmd := CrewMotor.empty_command()
	cmd.seq = _seq
	cmd.yaw = look_yaw
	cmd.pitch = look_pitch
	cmd.jumps = _jumps
	if bot_input.is_valid():
		var b: Variant = bot_input.call(self)
		if b is Dictionary:
			cmd.merge(b, true)
			cmd.seq = _seq
		else: # legacy [world-space move, dig]
			var move: Vector2 = b[0]
			cmd.yaw = 0.0 # yaw 0: forward is -Z, so world (x, z) = (mx, -mz)
			cmd.mx = clampf(move.x, -1, 1)
			cmd.mz = clampf(-move.y, -1, 1)
			cmd.dig = b[1]
	elif mouse_captured():
		cmd.mx = Input.get_axis("move_left", "move_right")
		cmd.mz = Input.get_axis("move_back", "move_forward")
		cmd.sprint = Input.is_physical_key_pressed(KEY_SHIFT)
		cmd.dig = Input.is_action_pressed("dig")
		cmd.use = Input.is_physical_key_pressed(KEY_E)
	return cmd


func _physics_process(delta: float) -> void:
	if is_local():
		var cmd := _sample_command()
		if multiplayer.is_server():
			submit_command(cmd)
		else:
			_rpc_command.rpc_id(1, cmd)
	if multiplayer.is_server():
		_simulate(delta)
	_pose_shovel()
	_pos_prev = global_position if _pos_cur == Vector3.INF else _pos_cur
	_pos_cur = global_position


# --- host: simulation ------------------------------------------------------------

@rpc("any_peer", "call_remote", "unreliable_ordered")
func _rpc_command(cmd: Dictionary) -> void:
	if multiplayer.is_server() and multiplayer.get_remote_sender_id() == peer_id:
		submit_command(cmd)


## Host only: queue one input command for this crewman.
func submit_command(cmd: Dictionary) -> void:
	if not CrewMotor.is_valid_command(cmd) or int(cmd.seq) <= _last_seq:
		return # malformed, stale or duplicate
	_last_seq = int(cmd.seq)
	_queue.append(cmd)
	while _queue.size() > MAX_QUEUED_CMDS:
		_queue.pop_front()


func _simulate(delta: float) -> void:
	# One command per tick; with none this tick, keep the last held input.
	var cmd: Dictionary = _queue.pop_front() if not _queue.is_empty() else _last_cmd
	_last_cmd = cmd
	var yard := get_tree().get_first_node_in_group("churchyard")
	# Prying a lid (hold E at an exposed coffin) takes priority over digging.
	prying = bool(cmd.use) and _motor.grounded and yard != null \
		and yard.pry_near(global_position, DIG_REACH, delta)
	digging = bool(cmd.dig) and _motor.grounded and not prying
	_motor.step(self, cmd, delta, digging or prying) # plant your feet to work
	rotation.y = float(cmd.yaw)
	pitch = float(cmd.pitch)
	grounded = _motor.grounded
	speed = Vector2(velocity.x, velocity.z).length()

	if digging:
		swing = fmod(swing + delta * 1.6, 1.0)
		if yard:
			yard.dig_near(global_position, DIG_REACH, delta)
	else:
		swing = move_toward(swing, 0.0, delta * 3.0)


func _pose_shovel() -> void:
	# Down-stroke then lift; rest pose angled at the ground.
	var a := sin(swing * TAU)
	_shovel.rotation_degrees.x = -25.0 - 40.0 * a
