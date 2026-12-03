class_name FirstPersonPlayer
extends CharacterBody3D
## First-person body snatcher: walk, sprint with stamina, jump, mouse look.
## Origin is at the feet. Carrying is handled by the Carry child node.
## Only the multiplayer authority reads local input; others just render.

signal landed(fall_height: float, impact_speed: float)
signal ragdolled(reason: String)
signal got_up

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
@export var push_strength := 1.2  # how hard you shoulder-barge loose props

@export_group("Ragdoll")
## Dropping further than this (from the top of your jump) flops you over mid-fall.
@export var ragdoll_fall_height := 1.8
## Momentum (kg·m/s) of a prop hitting you that knocks you flat. A hard-thrown
## crate (~170) or a flung body (~500) does it; a skull (~20) doesn't.
@export var ragdoll_hit_momentum := 100.0
@export var ragdoll_min_time := 2.0  # lie there at least this long
@export var ragdoll_max_time := 4.0  # get up by now even if still sliding
@export var ragdoll_settle_speed := 1.2  # get up once slower than this (m/s) after min time
@export_group("")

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
var ragdoll: Ragdoll = null
var is_ragdolled := false

var _col: CollisionShape3D
var _hit_area: Area3D
var _ragdoll_time := 0.0
var _cam_rel := Basis.IDENTITY  # camera orientation relative to the ragdoll's head
var _hit_cooldown := {}  # prop instance id -> seconds left (ignore our own throw briefly)

var _since_stamina_use := 0.0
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
	_col = col

	# Slightly larger sensor that catches props flying into us.
	_hit_area = Area3D.new()
	_hit_area.name = "HitSensor"
	_hit_area.collision_layer = 0
	_hit_area.collision_mask = 1
	var hs := CollisionShape3D.new()
	var hcap := CapsuleShape3D.new()
	hcap.radius = RADIUS + 0.15
	hcap.height = HEIGHT + 0.1
	hs.shape = hcap
	hs.position.y = HEIGHT * 0.5
	_hit_area.add_child(hs)
	add_child(_hit_area)
	_hit_area.body_entered.connect(_on_hit_body)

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
	for k in _hit_cooldown.keys():
		_hit_cooldown[k] -= delta
		if _hit_cooldown[k] <= 0.0:
			_hit_cooldown.erase(k)
	if is_ragdolled:
		_ragdoll_step(delta)
		return
	if not is_local() or not controls_enabled:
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
		if _air_peak_y - global_position.y > ragdoll_fall_height and velocity.y < 0.0:
			go_ragdoll("fall")
			return
	elif not _was_on_floor:
		landed.emit(_air_peak_y - global_position.y, _last_fall_speed)
	if on_floor:
		_air_peak_y = global_position.y
	_was_on_floor = on_floor


# --- Ragdoll -----------------------------------------------------------------

## Something hit us hard (thrown prop, a mate's shove, a creature). `impulse` in kg·m/s.
func take_hit(impulse: Vector3, reason := "hit") -> void:
	if is_ragdolled:
		ragdoll.add_velocity(impulse / 77.0)
		return
	if impulse.length() >= ragdoll_hit_momentum:
		go_ragdoll(reason, impulse / 77.0)


## Ignore hits from this prop for a moment (e.g. the thing we just threw).
func ignore_hits_from(body: Node, seconds := 0.6) -> void:
	_hit_cooldown[body.get_instance_id()] = seconds


func _on_hit_body(body: Node3D) -> void:
	var rb := body as RigidBody3D
	if rb == null or is_ragdolled or (carry and carry.held == rb) or _hit_cooldown.has(rb.get_instance_id()):
		return
	# Only the prop's own motion toward us counts, so walking into a lying body doesn't floor you.
	var to_me := (global_position + Vector3.UP * HEIGHT * 0.5 - rb.global_position).normalized()
	var closing := rb.linear_velocity.dot(to_me)
	if closing <= 0.0:
		return
	take_hit(rb.linear_velocity * rb.mass, "hit")


func go_ragdoll(reason: String, extra_velocity := Vector3.ZERO) -> void:
	if is_ragdolled:
		return
	if carry:
		carry.release()
	is_ragdolled = true
	controls_enabled = false
	_ragdoll_time = 0.0
	_col.set_deferred("disabled", true)
	body_mesh.visible = false
	ragdoll = Ragdoll.spawn(get_parent(), global_transform, velocity + extra_velocity, (body_mesh.mesh.material as StandardMaterial3D).albedo_color)
	# A little tumble so falls read as a flop, not a slide.
	ragdoll.parts["torso"].angular_velocity = global_transform.basis.x * -3.0 + Vector3(randf_range(-1, 1), 0, randf_range(-1, 1))
	_cam_rel = ragdoll.head.global_transform.basis.inverse() * camera.global_transform.basis
	camera.top_level = true
	velocity = Vector3.ZERO
	ragdolled.emit(reason)


func _ragdoll_step(delta: float) -> void:
	_ragdoll_time += delta
	# Keep the (disabled) capsule riding along with the pelvis so "where the player is" stays true.
	global_position = ragdoll.pelvis.global_position - Vector3.UP * 0.95
	if _ragdoll_time >= ragdoll_max_time or (_ragdoll_time >= ragdoll_min_time and ragdoll.speed() < ragdoll_settle_speed):
		get_up()


func _process(_delta: float) -> void:
	if is_ragdolled and ragdoll:
		var h := ragdoll.head.global_transform
		camera.global_transform = Transform3D((h.basis * _cam_rel).orthonormalized(), h.origin)


func get_up() -> void:
	if not is_ragdolled:
		return
	var p := ragdoll.pelvis.global_position
	# Find the floor under the pelvis, ignoring our own limbs.
	var q := PhysicsRayQueryParameters3D.create(p + Vector3.UP * 0.3, p + Vector3.DOWN * 3.0)
	var excl := ragdoll.part_rids()
	excl.append(get_rid())
	q.exclude = excl
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	var feet: Vector3 = hit.position if not hit.is_empty() else p - Vector3.UP * 0.95
	# Face wherever the head was looking (flattened).
	var fwd := -camera.global_transform.basis.z
	fwd.y = 0
	var yaw := atan2(-fwd.x, -fwd.z) if fwd.length_squared() > 0.01 else rotation.y
	ragdoll.queue_free()
	ragdoll = null
	global_position = feet
	velocity = Vector3.ZERO
	camera.top_level = false
	camera.transform = Transform3D.IDENTITY
	set_look(yaw, 0.0)
	_col.disabled = false
	body_mesh.visible = true
	_air_peak_y = feet.y
	_was_on_floor = true
	is_ragdolled = false
	controls_enabled = true
	got_up.emit()
