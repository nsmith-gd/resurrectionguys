extends CharacterBody3D
## Networked crewman: a first-person capsule on the host-authoritative sim loop.
##   - The owning peer samples ONE input command per physics tick (see crew_motor.gd for
##     its shape) and sends it to the host. The host queues it and never trusts anything
##     else from the client.
##   - Only the host simulates: each tick it consumes one queued command per crewman and
##     steps movement (walk / sprint / jump) and digging. All game state lives here on the
##     host body; a MultiplayerSynchronizer (authority = host) snapshots it to every peer.
##   - Movement reaches every peer as one snapshot per tick (`snap`: the host's position,
##     velocity, yaw, motor state, and the seq of the last input it applied).
##   - Your own crewman on a client is PREDICTED: your input moves it at once with the same
##     CrewMotor the host runs. Each snapshot says which of your inputs the host has applied;
##     if the host's result differs from what you predicted for that input, the body is reset
##     to the host's state and your newer inputs are replayed on top (reconciliation). Any
##     visible difference is blended out over ~0.1 s instead of snapping.
##   - Everyone else's crewman is INTERPOLATED: snapshots are buffered and drawn a short,
##     jitter-adaptive delay behind the newest one, on the timeline of that player's own input
##     seq (one step per their tick), so uneven arrival never shows as stutter. Jumps (takeoff,
##     arc, landing) are just positions on that timeline.
##   - The body itself (collision, the F3 ghost) sits at the newest host state; only the drawn
##     capsule is smoothed. The camera takes its look straight from local input.
## Single player is simply hosting with nobody joined: same code path.

const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
const CoffinBody := preload("res://scripts/game/coffin_body.gd")

const DIG_REACH := 1.6
const MOUSE_SENS := 0.0022
const MAX_PITCH := PI / 2.0 - 0.01
const MAX_QUEUED_CMDS := 60 # cap a client's input backlog (1 s) so latency can't build up
const SEND_REDUNDANCY := 3 # each input packet repeats the last 3 commands: loss can't drop one
const STARVE_HOLD := 30 # host: ticks (0.5 s) to wait for late inputs before guessing (reusing the last)
const SNAP_SIZE := 13
const CREW_LAYER := 2 # physics layer 2 (bit value 2)
const TELEPORT_DIST := 3.0 # corrections bigger than this snap (respawn, stuck): no blending
const RECONCILE_EPS := 0.02 # metres; smaller prediction errors are ignored
const CORRECTION_SMOOTH := 0.1 # s, time constant for blending out a correction
const EXTRAPOLATE_MAX := 6.0 # ticks a remote crewman may be extrapolated past its newest snapshot

## Peer that controls this body (set from spawn data before entering the tree).
var peer_id := 1
## Replicated state (host writes, everyone reads).
var pitch := 0.0
var swing := 0.0 # 0..1 shovel swing phase, drives the shovel pose
var digging := false
var prying := false
var dragging := false # holding E on a body: you carry it in front of you
## Caught by the watch (or otherwise down): you go limp as a ragdoll that mates must drag
## to the wagon to bring you round. Host-owned.
var downed := false: set = _set_downed
## Every peer, while downed: the limp body (host simulates it, clients follow its pose).
var ragdoll: Node3D
var body_color := Color.WHITE
var _rag_tick := 0
var down_reason := ""
var grounded := false
var speed := 0.0 # horizontal, m/s (HUD / debugging)
## Movement snapshot, host -> everyone, every tick:
## [ack_seq, px, py, pz, vx, vy, vz, yaw, grounded, since_ground, jump_buffer, last_jumps, guesses]
var snap := PackedFloat32Array(): set = _set_snap

## Owner-only look, applied to the local camera immediately.
var look_yaw := 0.0
var look_pitch := 0.0
## A bot can drive this player for tests: returns a command Dictionary, or the legacy
## [world_move: Vector2, dig: bool] pair.
var bot_input: Callable

# Owner-side command building
var _seq := 0
var _jumps := 0
var _sent: Array[Dictionary] = [] # last few commands, resent for redundancy
# Host-side
var _motor := CrewMotor.new()
var _queue: Array[Dictionary] = []
var _last_cmd := CrewMotor.empty_command()
var _last_seq := 0
var _ack := 0 # seq of the last command applied
var _starved := 0
## Host: ticks it had to guess this crewman's input (none arrived for 0.5 s); replicated.
var guesses := 0
var dropped_cmds := 0
# Client: prediction of your own crewman
var _hist: Array = [] # [seq, cmd, planted, pos, vel, motor_state] per predicted tick
var _offset := Vector3.ZERO # drawn - true, blended to zero after a correction
var _last_snap_seq := -1
var _pending_auth := PackedFloat32Array() # newest own snapshot, reconciled on the next tick
# Remote crewmen: interpolation buffer, on that player's input-seq timeline
var _buf: Array = [] # [seq, pos, yaw, vel]
var _clock := NAN # newest-seq minus local tick count, for the earliest-arriving snapshot
var _jitter := 0.0 # ticks
var _delay := 3.0 # ticks behind the newest snapshot we draw
var _draw_pos := Vector3.INF
var _draw_yaw := 0.0
## Stats for tests / the overlay.
var _down_t := 0.0 # host: seconds spent downed
var _grace := 0.0 # host: seconds of "just got up" during which the watch can't catch you again
const DOWN_EYE_HEIGHT := 0.35
const ALL_DOWN_WAKE := 6.0 # s: if the whole crew is down, everyone wakes at the wagon after this
const GRACE_AFTER_REVIVE := 3.0

var corrections := 0
var max_correction := 0.0

var _visual: Node3D
## Draw your own capsule too (captures from an outside camera; first person hides it).
var show_self := false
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
	body_color = color
	CrewMotor.setup_body(self)
	# Crewmen walk through each other (layer 2, colliding only with the world and props on
	# layer 1): two can share a grave, nobody body-blocks a mate, and the host and a
	# client's prediction never disagree about who bumped whom.
	collision_layer = CREW_LAYER
	collision_mask = 1
	_build_body(color)
	_build_tag(display_name if display_name != "" else "Player", color)
	_sync = MultiplayerSynchronizer.new()
	_sync.name = "Sync"
	var cfg := SceneReplicationConfig.new()
	for prop in [":snap", ":pitch", ":swing", ":digging", ":prying", ":dragging", ":grounded", ":speed", ":downed", ":down_reason"]:
		var path := NodePath("." + prop)
		cfg.add_property(path)
		cfg.property_set_replication_mode(path, SceneReplicationConfig.REPLICATION_MODE_ALWAYS)
		cfg.property_set_spawn(path, true)
	_sync.replication_config = cfg
	_sync.replication_interval = 0.0 # every network frame (physics tick)
	add_child(_sync)


func _ready() -> void:
	add_to_group("crew")
	_motor.spawn_point = position
	if snap.size() >= SNAP_SIZE and not multiplayer.is_server():
		_on_snapshot(snap) # late joiner: start where they really are
	look_yaw = rotation.y
	_motor.shove = multiplayer.is_server()
	_apply_collision()
	# First person: you don't see your own capsule or name tag (they'd block the view).
	_visual.visible = not is_local()


func is_local() -> bool:
	return peer_id == multiplayer.get_unique_id()


## Eye height above the feet: lower while lying downed.
func eye_height() -> float:
	return DOWN_EYE_HEIGHT if downed else CrewMotor.EYE_HEIGHT


## Host: can the watch catch this crewman right now?
func can_be_caught() -> bool:
	return not downed and _grace <= 0.0


## Host: knock this crewman down (caught by the watch, ...). Replicates to everyone.
func catch(reason: String) -> void:
	if not multiplayer.is_server() or not can_be_caught():
		return
	downed = true
	down_reason = reason
	_down_t = 0.0
	# Go limp: a ragdoll drops where you stood, facing the way you faced, with a little
	# shove forward so it folds over. You (and your camera) ride along with it.
	var xf := Transform3D(Basis(Vector3.UP, rotation.y), global_position + Vector3(0, 0.5, 0))
	_spawn_ragdoll(xf)
	# (A velocity, not an impulse: the parts' masses aren't on the physics server until
	# the next step, so an impulse now would fling the body across the yard.)
	var torso: RigidBody3D = ragdoll.parts[0]
	torso.linear_velocity = Vector3(-sin(rotation.y), 0.5, -cos(rotation.y)) * 1.8
	if _online():
		_rpc_rag_spawn.rpc(xf)
	velocity = Vector3.ZERO
	print("[Player] %s is down: %s" % [name, reason])


## Host: back on your feet at pos.
func revive(pos: Vector3) -> void:
	if not multiplayer.is_server():
		return
	downed = false # (the setter clears the ragdoll on every peer)
	down_reason = ""
	_grace = GRACE_AFTER_REVIVE
	global_position = pos
	velocity = Vector3.ZERO
	print("[Player] %s is back up" % name)


## Host: dragged to the wagon by a mate: back on your feet beside it.
func revive_at_wagon() -> void:
	revive(ChurchyardMap.SPAWN + Vector3(2.0, 0.1, 0.0))


func _set_downed(v: bool) -> void:
	downed = v
	if not v:
		_free_ragdoll()
	if is_inside_tree():
		_apply_collision()


## Who this crewman's capsule collides with. On a client, other crewmen are only drawn
## (their bodies jump to each new host snapshot), so nothing collides with them there.
## While downed the capsule just rides the ragdoll and must not shove it (or anyone).
func _apply_collision() -> void:
	var solid := not downed and (multiplayer.is_server() or is_local())
	collision_layer = CREW_LAYER if solid else 0
	collision_mask = 1 if solid else 0


func _online() -> bool:
	return multiplayer.has_multiplayer_peer() and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer


func _spawn_ragdoll(xf: Transform3D) -> void:
	_free_ragdoll()
	var rag := CoffinBody.new()
	rag.name = "Downed_%d" % peer_id
	rag.skin_color = body_color
	rag.head_color = body_color.darkened(0.25)
	rag.client_solid = false # on clients it's only drawn; your own capsule rides inside it
	var yard := get_tree().get_first_node_in_group("churchyard")
	var parent: Node = yard if yard else get_parent()
	parent.add_child(rag)
	rag.global_transform = xf
	rag.build(multiplayer.is_server())
	rag.parts[0].set_meta("crew", self) # draggable: the churchyard's drag finds it by this
	rag.add_to_group("downed_ragdoll")
	ragdoll = rag


func _free_ragdoll() -> void:
	if ragdoll and is_instance_valid(ragdoll):
		ragdoll.queue_free()
	ragdoll = null


## World position of the limp body's torso (or your feet if there isn't one).
func ragdoll_torso() -> Vector3:
	if ragdoll and is_instance_valid(ragdoll):
		return (ragdoll.parts[0] as RigidBody3D).global_position
	return global_position


@rpc("authority", "call_remote", "reliable")
func _rpc_rag_spawn(xf: Transform3D) -> void:
	_spawn_ragdoll(xf)


@rpc("authority", "call_remote", "unreliable_ordered")
func _rpc_rag_pose(pose: PackedFloat32Array) -> void:
	if ragdoll and is_instance_valid(ragdoll):
		ragdoll.set_pose(pose)


@rpc("authority", "call_remote", "reliable")
func _rpc_rag_pose_reliable(pose: PackedFloat32Array) -> void:
	_rpc_rag_pose(pose)


## Host: send a late joiner the limp body (after the spawner has created us there).
func send_ragdoll_to(peer: int) -> void:
	if not downed or ragdoll == null:
		return
	await get_tree().create_timer(1.0).timeout
	if downed and ragdoll and is_inside_tree():
		_rpc_rag_spawn.rpc_id(peer, ragdoll.global_transform)
		_rpc_rag_pose_reliable.rpc_id(peer, ragdoll.get_pose())


## Host, each tick while downed: stream the limp body's pose (30 Hz while it moves, an
## exact copy when it settles) and keep the capsule (and so your camera) on it.
func _host_ragdoll_tick() -> void:
	if ragdoll == null or not is_instance_valid(ragdoll):
		return
	global_position = ragdoll_torso() - Vector3(0, 0.12, 0)
	velocity = Vector3.ZERO
	if not _online():
		return
	_rag_tick += 1
	var moving: bool = ragdoll.is_moving()
	if moving and _rag_tick % 2 == 0:
		_rpc_rag_pose.rpc(ragdoll.get_pose())
	elif not moving and ragdoll.get_meta("was_moving", true):
		_rpc_rag_pose_reliable.rpc(ragdoll.get_pose())
	ragdoll.set_meta("was_moving", moving)


## While downed, every input is ignored except looking around.
func _downed_cmd(cmd: Dictionary) -> Dictionary:
	if not downed:
		return cmd
	var c := cmd.duplicate()
	c.mx = 0.0
	c.mz = 0.0
	c.sprint = false
	c.dig = false
	c.use = false
	return c


func eye_position() -> Vector3:
	return global_position + Vector3(0, eye_height(), 0)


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


## Where the capsule is drawn this frame.
func smoothed_position() -> Vector3:
	if not is_local() and _draw_pos != Vector3.INF and not _buf.is_empty():
		return _draw_pos # someone else: interpolated
	if _pos_prev == Vector3.INF:
		return global_position + _offset
	return _pos_prev.lerp(_pos_cur, Engine.get_physics_interpolation_fraction()) + _offset


func _process(delta: float) -> void:
	_offset = _offset * exp(-delta / CORRECTION_SMOOTH) if _offset.length() > 0.001 else Vector3.ZERO
	# Downed: the limp ragdoll stands in for the capsule.
	_visual.visible = (show_self or not is_local()) and not downed
	if not is_local() and not _buf.is_empty():
		_interpolate(delta)
		_visual.global_position = _draw_pos
		_visual.rotation = Vector3(0, wrapf(_draw_yaw - rotation.y, -PI, PI), 0)
		return
	_visual.global_position = smoothed_position()
	# The local crewman turns with your mouse straight away, not a tick later.
	_visual.rotation = Vector3(0, wrapf(look_yaw - rotation.y, -PI, PI) if is_local() else 0.0, 0)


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
	if not _pending_auth.is_empty():
		# Reconcile here, inside the physics tick: move_and_slide() steps by the physics
		# delta only when called from a physics tick (from the network poll it would use
		# the frame time, and the replay would run at the wrong speed).
		var v := _pending_auth
		_pending_auth = PackedFloat32Array()
		_reconcile(v)
	if is_local():
		var cmd := _sample_command()
		if multiplayer.is_server():
			submit_command(cmd)
		else:
			_sent.append(cmd)
			while _sent.size() > SEND_REDUNDANCY:
				_sent.pop_front()
			_rpc_commands.rpc_id(1, _sent)
			_predict(cmd, delta)
	if multiplayer.is_server():
		_simulate(delta)
	_pose_shovel()
	_pos_prev = global_position if _pos_cur == Vector3.INF else _pos_cur
	_pos_cur = global_position


# --- client: prediction of your own crewman ---------------------------------------

func _predicted_planted(cmd: Dictionary) -> bool:
	if downed:
		return true
	if not _motor.grounded:
		return false
	if bool(cmd.dig):
		return true
	var yard := get_tree().get_first_node_in_group("churchyard")
	return bool(cmd.use) and yard != null and yard.coffin_near(global_position, DIG_REACH) >= 0


func _predict(cmd: Dictionary, delta: float) -> void:
	if downed:
		return # limp: the host moves you (along with your ragdoll)
	cmd = _downed_cmd(cmd)
	var planted := _predicted_planted(cmd)
	_motor.step(self, cmd, delta, planted)
	rotation.y = float(cmd.yaw)
	_hist.append([int(cmd.seq), cmd, planted, global_position, velocity, _motor.save_state()])
	while _hist.size() > 240:
		_hist.pop_front()


## A snapshot of our own crewman: compare with what we predicted for that input.
func _reconcile(v: PackedFloat32Array) -> void:
	var ack := int(v[0])
	var auth := Vector3(v[1], v[2], v[3])
	var i := -1
	for k in _hist.size():
		if _hist[k][0] == ack:
			i = k
			break
	if i < 0:
		# Nothing predicted for that input (just spawned, or the host respawned us).
		if _hist.is_empty() or ack > int(_hist[-1][0]) or global_position.distance_to(auth) > TELEPORT_DIST:
			if global_position.distance_to(auth) > RECONCILE_EPS:
				_apply_auth(v)
				_hist.clear()
		return
	var predicted: Vector3 = _hist[i][3]
	_hist = _hist.slice(i + 1)
	var err := predicted.distance_to(auth)
	if err < RECONCILE_EPS:
		return
	var before := global_position
	_apply_auth(v)
	var dt := 1.0 / Engine.physics_ticks_per_second
	for h in _hist: # replay the inputs the host hasn't applied yet
		_motor.step(self, h[1], dt, h[2])
		h[3] = global_position
		h[4] = velocity
		h[5] = _motor.save_state()
	var moved := global_position - before
	if moved.length() > TELEPORT_DIST:
		_offset = Vector3.ZERO
	else:
		_offset -= moved # keep drawing where we were; blend to the corrected spot
	if _pos_cur != Vector3.INF:
		_pos_prev += moved
		_pos_cur += moved
	if err > 0.1:
		corrections += 1
		Net.corrections += 1
	max_correction = maxf(max_correction, err)


func _apply_auth(v: PackedFloat32Array) -> void:
	global_position = Vector3(v[1], v[2], v[3])
	velocity = Vector3(v[4], v[5], v[6])
	_motor.load_state([v[8], v[9], v[10], v[11]])


# --- remote crewmen: interpolation ------------------------------------------------

func _local_ticks() -> float:
	return Time.get_ticks_usec() * 1e-6 * Engine.physics_ticks_per_second


## Buffer one state on this player's input timeline (seq), for drawing a little later.
func _push_remote(seq: int, pos: Vector3, yaw: float, vel: Vector3) -> void:
	if not _buf.is_empty() and seq <= int(_buf[-1][0]):
		return
	_buf.append([seq, pos, yaw, vel])
	while _buf.size() > 120:
		_buf.pop_front()
	var off := seq - _local_ticks()
	if is_nan(_clock) or off > _clock:
		_clock = off # the quickest arrival so far sets the clock
	else:
		_jitter = maxf(_jitter, _clock - off)
	_clock -= 0.004 # drift down slowly so a route change can't leave us drawing too late


func _interpolate(delta: float) -> void:
	_jitter = maxf(_jitter - delta * 0.5, 0.0) # forget old jitter over a few seconds
	var want := clampf(1.5 + _jitter * 1.1, 2.0, 24.0)
	_delay = move_toward(_delay, want, delta * 6.0) # change pace gently, never jump
	var rt := _local_ticks() + _clock - _delay
	while _buf.size() >= 2 and float(_buf[1][0]) <= rt:
		_buf.pop_front()
	var a: Array = _buf[0]
	if rt <= float(a[0]):
		_draw_pos = a[1]
		_draw_yaw = a[2]
	elif _buf.size() >= 2:
		var b: Array = _buf[1]
		var t := (rt - float(a[0])) / (float(b[0]) - float(a[0]))
		_draw_pos = (a[1] as Vector3).lerp(b[1], t)
		_draw_yaw = lerp_angle(a[2], b[2], t)
	else: # past the newest: carry on along its velocity for a moment, then hold
		var ahead := minf(rt - float(a[0]), EXTRAPOLATE_MAX) / Engine.physics_ticks_per_second
		_draw_pos = (a[1] as Vector3) + (a[3] as Vector3) * ahead
		_draw_yaw = a[2]


# --- snapshots ---------------------------------------------------------------------

func _set_snap(v: PackedFloat32Array) -> void:
	snap = v
	if v.size() < SNAP_SIZE or not is_inside_tree() or multiplayer.is_server():
		return # before _ready: applied there
	_on_snapshot(v)


func _on_snapshot(v: PackedFloat32Array) -> void:
	var seq := int(v[0])
	if seq < _last_snap_seq:
		return
	_last_snap_seq = seq
	grounded = v[8] > 0.5
	guesses = int(v[12])
	if is_local():
		if downed: # nothing to predict while limp: just ride along
			global_position = Vector3(v[1], v[2], v[3])
			velocity = Vector3.ZERO
			_hist.clear()
			return
		_pending_auth = v
		return
	# Someone else: the body (collision, F3 ghost) jumps to the newest state; the capsule
	# is drawn from the buffer.
	global_position = Vector3(v[1], v[2], v[3])
	velocity = Vector3(v[4], v[5], v[6])
	rotation.y = v[7]
	_push_remote(seq, global_position, v[7], velocity)


# --- host: simulation ------------------------------------------------------------

## Inputs from the owning client: the newest command plus the previous couple (redundant,
## so a lost packet loses nothing).
@rpc("any_peer", "call_remote", "unreliable_ordered")
func _rpc_commands(cmds: Array) -> void:
	if not multiplayer.is_server() or multiplayer.get_remote_sender_id() != peer_id or cmds.size() > 8:
		return
	for c in cmds:
		submit_command(c)


## Host only: queue one input command for this crewman.
func submit_command(cmd: Dictionary) -> void:
	if not CrewMotor.is_valid_command(cmd) or int(cmd.seq) <= _last_seq:
		return # malformed, stale or duplicate
	_last_seq = int(cmd.seq)
	_queue.append(cmd)
	while _queue.size() > MAX_QUEUED_CMDS:
		_queue.pop_front()
		dropped_cmds += 1


func _simulate(delta: float) -> void:
	# One command per tick, as the owner sampled them. A backlog (after a lag spike or a
	# hitch on the owner's PC) drains at up to 4 per tick. With nothing queued we wait for
	# the late inputs (so we step exactly once per input and the owner's prediction stays
	# right); only after 0.5 s of silence do we guess by repeating the last input.
	var steps := 1
	if _queue.size() > 2:
		steps = 2
	if _queue.size() > 10:
		steps = 4
	if _queue.is_empty():
		_starved += 1
		if _starved <= STARVE_HOLD and not is_local():
			_write_snap()
			return
	else:
		_starved = 0
	for i in steps:
		if i > 0 and _queue.is_empty():
			break
		_sim_one(delta)
	_write_snap()


func _write_snap() -> void:
	var m := _motor.save_state()
	snap = PackedFloat32Array([_ack, position.x, position.y, position.z, velocity.x, velocity.y, velocity.z,
		rotation.y, m[0], m[1], m[2], m[3], float(guesses)])


func _sim_one(delta: float) -> void:
	var cmd: Dictionary = _last_cmd
	if not _queue.is_empty():
		cmd = _queue.pop_front()
		_ack = int(cmd.seq)
	else:
		guesses += 1
	_last_cmd = cmd
	cmd = _downed_cmd(cmd)
	_grace = maxf(0.0, _grace - delta)
	if downed:
		_tick_downed(delta)
	var yard := get_tree().get_first_node_in_group("churchyard")
	# Prying a lid (hold E at an exposed coffin) takes priority over digging.
	prying = bool(cmd.use) and _motor.grounded and yard != null \
		and yard.pry_near(global_position, DIG_REACH, delta)
	# Away from a closed coffin, holding E grabs the nearest body and carries it in front of you.
	dragging = bool(cmd.use) and not prying and yard != null and yard.has_method("drag_near") \
		and yard.drag_near(self, delta)
	digging = bool(cmd.dig) and _motor.grounded and not prying
	if downed:
		_host_ragdoll_tick() # limp: you go where the body goes
	else:
		_motor.step(self, cmd, delta, digging or prying) # plant your feet to work
	rotation.y = float(cmd.yaw)
	pitch = float(cmd.pitch)
	grounded = _motor.grounded
	speed = Vector2(velocity.x, velocity.z).length()

	if not is_local() and _ack > 0:
		_push_remote(_ack, global_position, rotation.y, velocity)

	if digging:
		swing = fmod(swing + delta * 1.6, 1.0)
		if yard:
			yard.dig_near(global_position, DIG_REACH, delta)
	else:
		swing = move_toward(swing, 0.0, delta * 3.0)


## Host, each tick while downed. If the whole crew is down there's nobody to drag anyone
## back, so after a few seconds everyone comes round at the wagon (keeps solo playable).
func _tick_downed(delta: float) -> void:
	_down_t += delta
	if _down_t < ALL_DOWN_WAKE:
		return
	for p in get_tree().get_nodes_in_group("crew"):
		if not p.downed:
			return
	var i := 0
	for p in get_tree().get_nodes_in_group("crew"):
		p.revive(ChurchyardMap.SPAWN + Vector3(-2.0 + i * 1.0, 0.1, 0.0))
		i += 1


func _pose_shovel() -> void:
	# Down-stroke then lift; rest pose angled at the ground.
	var a := sin(swing * TAU)
	_shovel.rotation_degrees.x = -25.0 - 40.0 * a
