class_name Carry
extends Node
## Grab / carry / throw for GrabbableProps. Child of Player.
## Light props are pulled to a hold point in front of the camera. Heavy ones
## (bodies) are held by the spot you grabbed with a strength-limited spring,
## so they swing, drag and lag behind you: that's the slapstick.

@export var reach := 2.6
@export var hold_min := 1.1
@export var hold_max := 1.9
@export var heavy_mass := 35.0  # above this, hang it from the grab point
@export var max_force := 1500.0  # newtons the player can put into a held prop
@export var light_gain := 14.0
@export var heavy_gain := 9.0
@export var break_distance := 2.2  # lose your grip if it gets snagged this far away
@export var throw_k := 60.0  # throw speed = throw_k / sqrt(mass)
@export var throw_speed_cap := 14.0

var held: GrabbableProp = null
## What the crosshair is over right now (for the HUD).
var looking_at: GrabbableProp = null
var throws := 0

var _player: FirstPersonPlayer
var _grab_local := Vector3.ZERO
var _hold_dist := 1.5


func _ready() -> void:
	_player = get_parent() as FirstPersonPlayer


func _physics_process(delta: float) -> void:
	if held and not is_instance_valid(held):
		held = null
		_player.load_factor = 1.0
	if not _player.is_local():
		return
	if not _player.controls_enabled:
		release()
		looking_at = null
		return

	looking_at = null if held else _raycast_prop()
	if held:
		if Input.is_action_just_pressed("primary"):
			throw()
		elif Input.is_action_just_pressed("grab") or Input.is_action_just_pressed("drop") or Input.is_action_just_pressed("secondary"):
			release()
	elif looking_at and (Input.is_action_just_pressed("grab") or Input.is_action_just_pressed("primary")):
		grab(looking_at, _last_hit_point, _last_hit_dist)

	if held:
		_hold(delta)


var _last_hit_point := Vector3.ZERO
var _last_hit_dist := 0.0


func _raycast_prop() -> GrabbableProp:
	var from := _player.eye_position()
	var to := from + _player.look_dir() * reach
	var q := PhysicsRayQueryParameters3D.create(from, to)
	q.exclude = [_player.get_rid()]
	var hit := _player.get_world_3d().direct_space_state.intersect_ray(q)
	if hit.is_empty():
		return null
	var prop := hit.collider as GrabbableProp
	if prop == null:
		return null
	_last_hit_point = hit.position
	_last_hit_dist = from.distance_to(hit.position)
	return prop


func grab(prop: GrabbableProp, world_point: Vector3, dist: float) -> void:
	held = prop
	if prop.mass > heavy_mass:
		_grab_local = prop.global_transform.affine_inverse() * world_point
	else:
		_grab_local = Vector3.ZERO
	_hold_dist = clampf(dist, hold_min, hold_max)
	prop.sleeping = false
	# The held thing mustn't shove its own carrier around.
	prop.add_collision_exception_with(_player)
	_player.add_collision_exception_with(prop)
	_player.load_factor = clampf(1.0 - prop.mass / 160.0, 0.5, 1.0)


func release() -> void:
	if held == null:
		return
	if is_instance_valid(held):
		held.remove_collision_exception_with(_player)
		_player.remove_collision_exception_with(held)
	held = null
	_player.load_factor = 1.0


func throw() -> void:
	var prop := held
	if prop == null:
		return
	var speed := minf(throw_speed_cap, throw_k / sqrt(prop.mass))
	var dir := _player.look_dir()
	dir.y += 0.15
	dir = dir.normalized()
	var pv := _player.velocity
	release()
	_player.ignore_hits_from(prop)
	prop.linear_velocity = Vector3(pv.x, maxf(0.0, pv.y), pv.z) + dir * speed
	# A bit of end-over-end tumble so it reads as thrown, not launched.
	prop.angular_velocity = Vector3.UP.cross(dir) * -4.0
	throws += 1


func _hold(delta: float) -> void:
	var prop := held
	var target := _player.eye_position() + _player.look_dir() * _hold_dist
	var com := prop.global_position
	var grab_world := prop.global_transform * _grab_local
	var to_target := target - grab_world
	if to_target.length() > break_distance:
		release()
		return
	var heavy := prop.mass > heavy_mass
	var arm := grab_world - com
	var point_vel := prop.linear_velocity + prop.angular_velocity.cross(arm)
	var carrier_vel := Vector3(_player.velocity.x, 0, _player.velocity.z)
	var desired_vel := to_target * (heavy_gain if heavy else light_gain) + carrier_vel
	var impulse := (desired_vel - point_vel) * prop.mass * (0.35 if heavy else 0.6)
	impulse.y += prop.mass * 9.8 * delta  # hold it up against gravity
	var max_impulse := max_force * delta
	if impulse.length() > max_impulse:
		impulse = impulse.normalized() * max_impulse
	if heavy:
		prop.apply_impulse(impulse, arm)
		prop.angular_velocity *= 0.97  # dangle, don't windmill
	else:
		prop.apply_central_impulse(impulse)
		prop.angular_velocity *= 0.85
