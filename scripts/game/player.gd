extends CharacterBody3D
## Networked digger. Host-authoritative:
##   - The owning peer samples input and sends it to the host every physics tick.
##   - The host simulates movement + digging and owns position / rotation / swing.
##   - A MultiplayerSynchronizer (authority = host) replicates that state to all peers.
## No client-side prediction at L0: on LAN the round trip is a few ms.

const SPEED := 4.5
const DIG_REACH := 1.6

## Peer that controls this body (set from spawn data before entering the tree).
var peer_id := 1
## Replicated state.
var swing := 0.0          # 0..1 shovel swing phase, drives the shovel pose
var digging := false

# Host-side latest input from the owner.
var _in_move := Vector2.ZERO
var _in_dig := false

# Local input sampling (owner only). A bot can override for tests.
var bot_input: Callable

var _shovel: Node3D
var _sync: MultiplayerSynchronizer


func setup(id: int, color: Color) -> void:
	peer_id = id
	name = "Player_%d" % id
	_build_body(color)
	_sync = MultiplayerSynchronizer.new()
	_sync.name = "Sync"
	var cfg := SceneReplicationConfig.new()
	for prop in [":position", ":rotation", ":swing", ":digging"]:
		var path := NodePath("." + prop)
		cfg.add_property(path)
		cfg.property_set_replication_mode(path, SceneReplicationConfig.REPLICATION_MODE_ALWAYS)
		cfg.property_set_spawn(path, true)
	_sync.replication_config = cfg
	_sync.replication_interval = 0.0  # every network frame (physics tick)
	add_child(_sync)


func is_local() -> bool:
	return peer_id == multiplayer.get_unique_id()


func _build_body(color: Color) -> void:
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.35
	cap.height = 1.7
	col.shape = cap
	col.position.y = 0.85
	add_child(col)

	var body := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = 0.35
	cm.height = 1.7
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	cm.material = mat
	body.mesh = cm
	body.position.y = 0.85
	add_child(body)

	# Hat brim so facing is readable.
	var hat := MeshInstance3D.new()
	var hm := BoxMesh.new()
	hm.size = Vector3(0.5, 0.25, 0.5)
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color(0.08, 0.07, 0.06)
	hm.material = hmat
	hat.mesh = hm
	hat.position = Vector3(0, 1.8, 0)
	add_child(hat)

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
	add_child(_shovel)


func _physics_process(delta: float) -> void:
	if is_local():
		var move := Vector2.ZERO
		var dig := false
		if bot_input.is_valid():
			var b: Array = bot_input.call(self)
			move = b[0]
			dig = b[1]
		else:
			move = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
			dig = Input.is_action_pressed("dig")
		if multiplayer.is_server():
			_in_move = move
			_in_dig = dig
		else:
			submit_input.rpc_id(1, move, dig)

	if multiplayer.is_server():
		_simulate(delta)
	_pose_shovel()


@rpc("any_peer", "call_remote", "unreliable_ordered")
func submit_input(move: Vector2, dig: bool) -> void:
	if not multiplayer.is_server() or multiplayer.get_remote_sender_id() != peer_id:
		return
	_in_move = move.limit_length(1.0)
	_in_dig = dig


func _simulate(delta: float) -> void:
	var dir := Vector3(_in_move.x, 0, _in_move.y)
	digging = _in_dig
	if digging:
		dir = Vector3.ZERO  # plant your feet to dig
	velocity.x = dir.x * SPEED
	velocity.z = dir.z * SPEED
	if not is_on_floor():
		velocity.y -= 9.8 * delta
	else:
		velocity.y = 0.0
	move_and_slide()
	if dir.length() > 0.1:
		rotation.y = lerp_angle(rotation.y, atan2(-dir.x, -dir.z), 0.25)

	if digging:
		swing = fmod(swing + delta * 1.6, 1.0)
		var yard := get_tree().get_first_node_in_group("churchyard")
		if yard:
			yard.dig_near(global_position, DIG_REACH, delta)
	else:
		swing = move_toward(swing, 0.0, delta * 3.0)


func _pose_shovel() -> void:
	# Down-stroke then lift; rest pose angled at the ground.
	var a := sin(swing * TAU)
	_shovel.rotation_degrees.x = -25.0 - 40.0 * a
