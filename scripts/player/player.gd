class_name FirstPersonPlayer
extends CharacterBody3D
## First-person body snatcher: walk, sprint with stamina, jump, mouse look.
## Origin is at the feet. Carrying is handled by the Carry child node.
## Only the multiplayer authority reads local input; others just render.

signal landed(fall_height: float, impact_speed: float)

const RADIUS := 0.35
const HEIGHT := 1.8
const EYE_HEIGHT := 1.65

@export var walk_speed := 3.6
@export var sprint_speed := 6.2
@export var ground_accel := 45.0
@export var air_accel := 8.0
@export var jump_speed := 5.0
@export var gravity := 20.0  # heavier than real for a snappier feel
@export var look_sensitivity := 0.0022
@export var mantle_max := 1.65  # highest ledge (above your feet) you can jump and pull yourself onto
@export var push_strength := 1.2  # how hard you shoulder-barge loose props

@export var stamina_max := 100.0
@export var sprint_drain := 22.0  # per second
@export var jump_cost := 12.0
@export var stamina_regen := 20.0
@export var regen_delay := 0.9
@export var exhausted_until := 25.0  # after running dry, can't sprint again until this much is back

var stamina := stamina_max
var exhausted := false
var sprinting := false
## Speed/jump multiplier from what you're carrying (set by Carry). 1 = empty-handed.
var load_factor := 1.0
## False while ragdolled or otherwise not in control.
var controls_enabled := true

var head: Node3D
var camera: Camera3D
var lantern: OmniLight3D
var body_mesh: MeshInstance3D
var carry: Carry

var _since_stamina_use := 0.0
var _mantle_from := Vector3.INF
var _mantle_to := Vector3.INF
var _mantle_t := 0.0
const MANTLE_TIME := 0.38
var _air_peak_y := 0.0
var _was_on_floor := true
var _last_fall_speed := 0.0


func _ready() -> void:
	PlayerInput.ensure_actions()
	floor_snap_length = 0.3
	floor_max_angle = deg_to_rad(50)

	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = RADIUS
	cap.height = HEIGHT
	col.shape = cap
	col.position.y = HEIGHT * 0.5
	add_child(col)

	# Body visible to other players (hidden from your own camera via layer 2).
	body_mesh = MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = RADIUS
	cm.height = HEIGHT
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.25, 0.2, 0.18)
	cm.material = mat
	body_mesh.mesh = cm
	body_mesh.position.y = HEIGHT * 0.5
	body_mesh.layers = 2
	add_child(body_mesh)

	head = Node3D.new()
	head.name = "Head"
	head.position.y = EYE_HEIGHT
	add_child(head)
	camera = Camera3D.new()
	camera.fov = 75
	camera.near = 0.05
	camera.cull_mask = 0xFFFFF & ~2
	head.add_child(camera)

	# Hand lantern: warm light held low and to the right.
	lantern = OmniLight3D.new()
	lantern.light_color = Color(1.0, 0.7, 0.38)
	lantern.light_energy = 1.6
	lantern.omni_range = 12.0
	lantern.omni_attenuation = 1.4
	lantern.position = Vector3(0.3, -0.4, -0.2)
	camera.add_child(lantern)

	carry = Carry.new()
	carry.name = "Carry"
	add_child(carry)

	if is_local():
		camera.make_current()
	_air_peak_y = global_position.y


func is_local() -> bool:
	return not multiplayer.has_multiplayer_peer() or is_multiplayer_authority()


## Unit vector the player is looking along.
func look_dir() -> Vector3:
	return -camera.global_transform.basis.z


func eye_position() -> Vector3:
	return camera.global_position


func set_look(yaw: float, pitch: float) -> void:
	rotation.y = yaw
	head.rotation.x = clampf(pitch, -PI / 2 + 0.01, PI / 2 - 0.01)


func _unhandled_input(event: InputEvent) -> void:
	if not is_local() or not controls_enabled:
		return
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		set_look(rotation.y - event.relative.x * look_sensitivity, head.rotation.x - event.relative.y * look_sensitivity)


func _physics_process(delta: float) -> void:
	if not is_local() or not controls_enabled:
		return
	if _mantle_to != Vector3.INF: # pulling yourself up onto a ledge: up first, then over
		_mantle_t = minf(1.0, _mantle_t + delta / MANTLE_TIME)
		var up := minf(1.0, _mantle_t / 0.6)
		var over := clampf((_mantle_t - 0.45) / 0.55, 0.0, 1.0)
		global_position = Vector3(lerpf(_mantle_from.x, _mantle_to.x, over), lerpf(_mantle_from.y, _mantle_to.y + 0.05, up),
			lerpf(_mantle_from.z, _mantle_to.z, over))
		velocity = Vector3.ZERO
		if _mantle_t >= 1.0:
			_mantle_to = Vector3.INF
			_air_peak_y = global_position.y
		return

	var input := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var wish := (transform.basis * Vector3(input.x, 0, input.y))
	wish.y = 0
	if wish.length_squared() > 1.0:
		wish = wish.normalized()
	var moving := wish.length_squared() > 0.01

	# Stamina and sprint (forward-ish only).
	sprinting = Input.is_action_pressed("sprint") and moving and input.y < -0.1 and not exhausted and stamina > 0.0
	if sprinting:
		stamina -= sprint_drain * (2.0 - load_factor) * delta  # heavy loads tire you faster
		_since_stamina_use = 0.0
		if stamina <= 0.0:
			stamina = 0.0
			exhausted = true
	else:
		_since_stamina_use += delta
		if _since_stamina_use > regen_delay:
			stamina = minf(stamina_max, stamina + stamina_regen * delta)
		if exhausted and stamina >= exhausted_until:
			exhausted = false

	var speed := (sprint_speed if sprinting else walk_speed) * load_factor
	var target := wish * speed
	var horiz := Vector3(velocity.x, 0, velocity.z)
	var accel := ground_accel if is_on_floor() else air_accel
	horiz = horiz.move_toward(target, accel * delta)
	velocity.x = horiz.x
	velocity.z = horiz.z

	if is_on_floor() and Input.is_action_just_pressed("jump") and try_mantle():
		return
	if is_on_floor() and Input.is_action_just_pressed("jump") and stamina >= jump_cost * 0.5:
		velocity.y = jump_speed * (0.6 + 0.4 * load_factor)
		stamina = maxf(0.0, stamina - jump_cost)
		_since_stamina_use = 0.0

	if not is_on_floor():
		velocity.y -= gravity * delta
	_last_fall_speed = -velocity.y

	move_and_slide()
	_push_props()
	_track_fall()


## Jumping while facing a ledge too high to jump onto (e.g. the side of an open grave) pulls
## you up and over it, if there's room to stand on top. Returns true if a mantle started.
func try_mantle() -> bool:
	var space := get_world_3d().direct_space_state
	var fwd := -global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var from := global_position + Vector3(0, 0.45, 0)
	var q := PhysicsRayQueryParameters3D.create(from, from + fwd * (RADIUS + 0.5))
	q.exclude = [get_rid()]
	var wall := space.intersect_ray(q)
	if wall.is_empty() or absf(wall.normal.y) > 0.3:
		return false
	var spot: Vector3 = wall.position + fwd * (RADIUS + 0.1)
	var q2 := PhysicsRayQueryParameters3D.create(Vector3(spot.x, global_position.y + mantle_max + 0.4, spot.z),
		Vector3(spot.x, global_position.y + 0.3, spot.z))
	q2.exclude = [get_rid()]
	var top := space.intersect_ray(q2)
	if top.is_empty() or top.normal.y < 0.7:
		return false
	var h: float = top.position.y - global_position.y
	if h < 0.7 or h > mantle_max: # low ledges you just jump onto
		return false
	# Room to stand up there?
	var cap := CapsuleShape3D.new()
	cap.radius = RADIUS * 0.9
	cap.height = HEIGHT * 0.9
	var sq := PhysicsShapeQueryParameters3D.new()
	sq.shape = cap
	sq.transform = Transform3D(Basis(), top.position + Vector3(0, HEIGHT * 0.5 + 0.08, 0))
	sq.exclude = [get_rid()]
	if not space.intersect_shape(sq, 1).is_empty():
		return false
	_mantle_from = global_position
	_mantle_to = top.position
	_mantle_t = 0.0
	return true


func is_mantling() -> bool:
	return _mantle_to != Vector3.INF


## CharacterBody3D doesn't push rigid bodies by itself; shoulder-barge them.
func _push_props() -> void:
	for i in get_slide_collision_count():
		var c := get_slide_collision(i)
		var rb := c.get_collider() as RigidBody3D
		if rb == null or (carry and carry.held == rb):
			continue
		var n := -c.get_normal()
		n.y = 0
		if n.length_squared() < 0.001:
			continue
		var into := maxf(0.0, Vector3(velocity.x, 0, velocity.z).dot(n.normalized()))
		rb.apply_impulse(n.normalized() * into * push_strength * minf(rb.mass, 40.0) * 0.1, c.get_position() - rb.global_position)


func _track_fall() -> void:
	var on_floor := is_on_floor()
	if not on_floor:
		_air_peak_y = maxf(_air_peak_y, global_position.y)
	elif not _was_on_floor:
		landed.emit(_air_peak_y - global_position.y, _last_fall_speed)
	if on_floor:
		_air_peak_y = global_position.y
	_was_on_floor = on_floor
