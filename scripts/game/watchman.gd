extends Node3D
## A night watchman (L0 greybox). Walks a fixed loop of waypoints with a lantern held out
## in front of him, stops at each corner to sweep it side to side, and catches (downs)
## any crewman standing in the lit cone with nothing solid in between.
##
## HOST simulates the patrol and the catch; every peer has the same node (built by main.gd
## at the same path) and draws it from the host's state stream. Catches happen through
## Player.catch() on the host, which replicates the downed state.

const SPEED := 1.8 # m/s, an unhurried walk
const CORNER_PAUSE := 2.5 # s standing at each waypoint, sweeping the lantern
const SWEEP := deg_to_rad(40.0) # lantern swings this far either side while paused
const CONE_RANGE := 9.0 # m: how far the lantern light reaches
const CONE_HALF_ANGLE := deg_to_rad(30.0)
const LANTERN_HEIGHT := 1.35
const SEND_TICKS := 2 # state to clients every 2 physics ticks (30 Hz)

## Patrol loop (x, z). Set before adding to the tree.
var waypoints: Array[Vector2] = []

var _leg := 0 # walking from waypoints[_leg] to waypoints[_leg + 1]
var _pause := 0.0
var _sweep_t := 0.0
var _yaw := 0.0 # body facing (yaw 0 = -Z)
var lantern_yaw := 0.0 # where the light points (body facing + sweep)
var _tick := 0
var _target_pos := Vector3.INF # client: newest host state
var _target_yaw := 0.0

var _body: Node3D
var _lantern: Node3D
var _steps: AudioStreamPlayer3D
var _shout: AudioStreamPlayer3D


func _ready() -> void:
	add_to_group("watchmen")
	if not waypoints.is_empty():
		position = Vector3(waypoints[0].x, 0, waypoints[0].y)
		_yaw = _facing_to(1)
		lantern_yaw = _yaw
	_build()


# --- host: patrol and catch ----------------------------------------------------------

func _physics_process(delta: float) -> void:
	if not multiplayer.is_server():
		return
	_patrol(delta)
	_catch()
	_tick += 1
	if _tick % SEND_TICKS == 0 and multiplayer.has_multiplayer_peer() \
			and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		_recv_state.rpc(position, _yaw, lantern_yaw)


func _patrol(delta: float) -> void:
	if waypoints.size() < 2:
		return
	if _pause > 0.0:
		_pause -= delta
		_sweep_t += delta
		lantern_yaw = _yaw + sin(_sweep_t / CORNER_PAUSE * TAU) * SWEEP
		if _pause <= 0.0:
			_yaw = _facing_to((_leg + 1) % waypoints.size())
			lantern_yaw = _yaw
		return
	var next := waypoints[(_leg + 1) % waypoints.size()]
	var to := Vector3(next.x, 0, next.y) - position
	to.y = 0.0
	var step := SPEED * delta
	if to.length() <= step:
		position = Vector3(next.x, 0, next.y)
		_leg = (_leg + 1) % waypoints.size()
		_pause = CORNER_PAUSE
		_sweep_t = 0.0
		return
	position += to.normalized() * step
	_yaw = atan2(-to.x, -to.z)
	lantern_yaw = _yaw


func _facing_to(i: int) -> float:
	var to := Vector3(waypoints[i].x, 0, waypoints[i].y) - position
	return atan2(-to.x, -to.z) if to.length() > 0.01 else _yaw


func lantern_position() -> Vector3:
	return global_position + Vector3(0, LANTERN_HEIGHT, 0) + Vector3(-sin(lantern_yaw), 0, -cos(lantern_yaw)) * 0.45


## True if a point is lit by the lantern: in range, inside the cone, line of sight clear.
func sees(point: Vector3) -> bool:
	var from := lantern_position()
	var v := point - from
	var flat := Vector2(v.x, v.z)
	if flat.length() > CONE_RANGE or flat.length() < 0.01:
		return flat.length() < 0.6 # right on top of him counts
	var fwd := Vector2(-sin(lantern_yaw), -cos(lantern_yaw))
	if absf(fwd.angle_to(flat)) > CONE_HALF_ANGLE:
		return false
	# Headstones, walls, the church and yews block the light.
	var q := PhysicsRayQueryParameters3D.create(from, point, 1)
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	return hit.is_empty() or (hit.collider is RigidBody3D) # loose props/bodies don't hide you


func _catch() -> void:
	for p in get_tree().get_nodes_in_group("crew"):
		if not p.has_method("catch") or not p.can_be_caught():
			continue
		var chest: Vector3 = p.global_position + Vector3(0, 1.1, 0)
		if sees(chest):
			p.catch("Caught in the watchman's lantern!")
			_shout_now.rpc() if _online() else _shout_now()


func _online() -> bool:
	return multiplayer.has_multiplayer_peer() and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer


# --- every peer: drawing -------------------------------------------------------------

@rpc("authority", "call_remote", "unreliable_ordered")
func _recv_state(pos: Vector3, yaw: float, lyaw: float) -> void:
	_target_pos = pos
	_target_yaw = yaw
	lantern_yaw = lyaw


@rpc("authority", "call_local", "reliable")
func _shout_now() -> void:
	if _shout:
		_shout.play()


func _process(delta: float) -> void:
	if not multiplayer.is_server() and _target_pos != Vector3.INF:
		var k := minf(1.0, delta * 12.0)
		if position.distance_to(_target_pos) > 3.0:
			k = 1.0
		position = position.lerp(_target_pos, k)
		_yaw = lerp_angle(_yaw, _target_yaw, k)
	_body.rotation.y = _yaw
	_lantern.rotation.y = lantern_yaw


func _build() -> void:
	_body = Node3D.new()
	_body.name = "Body"
	add_child(_body)
	var coat := StandardMaterial3D.new()
	coat.albedo_color = Color(0.12, 0.14, 0.22)
	var cm := CapsuleMesh.new()
	cm.radius = 0.36
	cm.height = 1.8
	cm.material = coat
	var torso := MeshInstance3D.new()
	torso.mesh = cm
	torso.position.y = 0.9
	_body.add_child(torso)
	# Tall watchman's hat so he reads as "not one of the crew" at a distance.
	var hat := MeshInstance3D.new()
	var hm := CylinderMesh.new()
	hm.top_radius = 0.2
	hm.bottom_radius = 0.22
	hm.height = 0.4
	var hmat := StandardMaterial3D.new()
	hmat.albedo_color = Color(0.05, 0.05, 0.07)
	hm.material = hmat
	hat.mesh = hm
	hat.position.y = 1.95
	_body.add_child(hat)

	# The lantern and its light cone turn on their own (they sweep while he stands).
	_lantern = Node3D.new()
	_lantern.name = "Lantern"
	add_child(_lantern)
	var lamp := MeshInstance3D.new()
	var lm := BoxMesh.new()
	lm.size = Vector3(0.18, 0.26, 0.18)
	var glow := StandardMaterial3D.new()
	glow.albedo_color = Color(1.0, 0.7, 0.35)
	glow.emission_enabled = true
	glow.emission = Color(1.0, 0.66, 0.3)
	glow.emission_energy_multiplier = 3.0
	lm.material = glow
	lamp.mesh = lm
	lamp.position = Vector3(0, LANTERN_HEIGHT, -0.45)
	_lantern.add_child(lamp)
	var pool := OmniLight3D.new()
	pool.light_color = Color(1.0, 0.68, 0.36)
	pool.light_energy = 0.8
	pool.omni_range = 3.0
	pool.position = lamp.position
	_lantern.add_child(pool)
	var beam := SpotLight3D.new()
	beam.light_color = Color(1.0, 0.72, 0.4)
	beam.light_energy = 4.0
	beam.spot_range = CONE_RANGE + 1.0
	beam.spot_angle = rad_to_deg(CONE_HALF_ANGLE)
	beam.spot_attenuation = 0.6
	beam.position = lamp.position
	beam.rotation.x = deg_to_rad(-8) # tipped a little so it lights the ground ahead
	_lantern.add_child(beam)
	# A faint visible cone, so the danger zone reads even on dark turf.
	var cone := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.05
	cyl.bottom_radius = tan(CONE_HALF_ANGLE) * CONE_RANGE
	cyl.height = CONE_RANGE
	cyl.radial_segments = 24
	cyl.rings = 1
	var haze := StandardMaterial3D.new()
	haze.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	haze.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	haze.cull_mode = BaseMaterial3D.CULL_DISABLED
	haze.albedo_color = Color(1.0, 0.75, 0.4, 0.07)
	haze.no_depth_test = false
	cyl.material = haze
	cone.mesh = cyl
	cone.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Cylinder axis is +Y with the narrow end on top: lay it along -Z, narrow end at the lamp.
	cone.rotation.x = deg_to_rad(90)
	cone.position = lamp.position + Vector3(0, 0, -CONE_RANGE * 0.5)
	_lantern.add_child(cone)

	_steps = AudioStreamPlayer3D.new()
	var steps: AudioStream = load("res://assets/audio/tier2/watchman_footsteps_loop.ogg")
	if steps is AudioStreamOggVorbis:
		steps = steps.duplicate()
		steps.loop = true
	_steps.stream = steps
	_steps.unit_size = 4.0
	_steps.max_distance = 30.0
	_steps.volume_db = -6.0
	_steps.autoplay = true
	add_child(_steps)
	_shout = AudioStreamPlayer3D.new()
	_shout.stream = load("res://assets/audio/tier2/spotted_shout.ogg")
	_shout.unit_size = 8.0
	_shout.position.y = 1.6
	add_child(_shout)
