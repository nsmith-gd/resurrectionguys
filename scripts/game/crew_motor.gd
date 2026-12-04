extends RefCounted
## Crew movement: the host's simulation, and a client's prediction of its own crewman. Steps a CharacterBody3D (origin at
## the feet) one tick from one input command. Holds per-body movement state (coyote
## time, jump buffer), so give each crew body its own CrewMotor.
##
## Input command (what every peer sends the host each physics tick):
##   seq: int      increasing per sender; stale/duplicate commands are dropped
##   mx, mz: float strafe right / forward, each in [-1, 1]
##   yaw, pitch    look angles in radians (yaw 0 faces -Z)
##   sprint: bool
##   jumps: int    running count of jump presses (a lost packet can't drop a press)
##   dig: bool     held
##   use: bool     held (E: pry a coffin lid, ...)

const RADIUS := 0.35
const HEIGHT := 1.8
const EYE_HEIGHT := 1.65 # above the feet

const WALK_SPEED := 4.2
const SPRINT_SPEED := 7.0
const GROUND_ACCEL := 70.0 # m/s^2 toward target speed: high = immediate feel
const AIR_ACCEL := 14.0
const GRAVITY := 22.0
const JUMP_SPEED := 7.0 # ~1.1 m apex with GRAVITY 22
const COYOTE_TIME := 0.1 # can still jump this long after walking off an edge
const JUMP_BUFFER := 0.12 # a press this long before landing still jumps
const MAX_FALL := 40.0
const PUSH_IMPULSE := 9.0 # N·s per tick a walking crewman shoves loose props with
const KILL_Y := -10.0 # fell out of the world: back to spawn

var grounded := false
var spawn_point := Vector3.ZERO
## Shove loose props while walking. Off for a client predicting its own crewman (the host
## owns the props; a prediction replay must not push anything).
var shove := true
var _since_ground := 0.0
var _jump_buffer := 0.0
var _last_jumps := -1


static func empty_command() -> Dictionary:
	return {"seq": 0, "mx": 0.0, "mz": 0.0, "yaw": 0.0, "pitch": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}


static func is_valid_command(cmd: Variant) -> bool:
	if not cmd is Dictionary:
		return false
	for k in ["seq", "mx", "mz", "yaw", "pitch", "sprint", "jumps", "dig", "use"]:
		if not cmd.has(k):
			return false
	return absf(float(cmd.mx)) <= 1.0 and absf(float(cmd.mz)) <= 1.0 \
		and is_finite(float(cmd.yaw)) and is_finite(float(cmd.pitch))


## Configure a body's floor handling for crew movement (call once).
static func setup_body(body: CharacterBody3D) -> void:
	body.floor_max_angle = deg_to_rad(50)
	body.floor_snap_length = 0.3
	body.floor_constant_speed = true
	body.floor_block_on_wall = true
	# Never inherit a moving floor's speed: only the static world counts as a platform, and
	# walking off one adds nothing (no launches off bodies, carts or anything pushed about, #70).
	body.platform_floor_layers = 1
	body.platform_wall_layers = 0
	body.platform_on_leave = CharacterBody3D.PLATFORM_ON_LEAVE_DO_NOTHING


## Advance one tick. `planted` stops horizontal movement (e.g. while digging).
func step(body: CharacterBody3D, cmd: Dictionary, dt: float, planted := false) -> void:
	var yaw := float(cmd.yaw)
	var move := Vector2(cmd.mx, cmd.mz).limit_length(1.0)
	if planted:
		move = Vector2.ZERO
	var fwd := Vector3(-sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var wish := right * move.x + fwd * move.y
	var speed := SPRINT_SPEED if (cmd.sprint and move.y > 0.0) else WALK_SPEED
	var accel := (GROUND_ACCEL if grounded else AIR_ACCEL) * dt
	var v := body.velocity
	var hv := Vector2(v.x, v.z).move_toward(Vector2(wish.x, wish.z) * speed, accel)
	v.x = hv.x
	v.z = hv.y

	if _last_jumps >= 0 and int(cmd.jumps) != _last_jumps:
		_jump_buffer = JUMP_BUFFER
	_last_jumps = int(cmd.jumps)
	_since_ground = 0.0 if grounded else _since_ground + dt
	_jump_buffer = maxf(_jump_buffer - dt, 0.0)

	if _jump_buffer > 0.0 and _since_ground <= COYOTE_TIME and v.y <= 0.01 and not planted:
		v.y = JUMP_SPEED
		_jump_buffer = 0.0
		_since_ground = COYOTE_TIME + 1.0
	elif grounded and v.y <= 0.0:
		v.y = 0.0
	v.y = maxf(v.y - GRAVITY * dt, -MAX_FALL)

	body.velocity = v
	body.move_and_slide()
	# Safety net: nothing in the game moves a crewman upward faster than his own jump (#70).
	if body.velocity.y > JUMP_SPEED:
		body.velocity.y = JUMP_SPEED
	grounded = body.is_on_floor()
	if shove:
		_shove_props(body, wish)

	if body.global_position.y < KILL_Y:
		body.global_position = spawn_point
		body.velocity = Vector3.ZERO


## Movement state beyond the body's position and velocity (for snapshots / replay).
func save_state() -> Array:
	return [1.0 if grounded else 0.0, _since_ground, _jump_buffer, float(_last_jumps)]


func load_state(st: Array) -> void:
	grounded = st[0] > 0.5
	_since_ground = st[1]
	_jump_buffer = st[2]
	_last_jumps = int(st[3])


## Walking into a loose prop shoves it: this tick's slide contacts plus a short probe
## along the wish direction, so a held push keeps pushing once pressed flat against it.
func _shove_props(body: CharacterBody3D, wish: Vector3) -> void:
	if wish.length_squared() < 0.01:
		return # standing still next to a prop (or a body lying against you) shoves nothing
	var pushed := {}
	for i in body.get_slide_collision_count():
		var hit := body.get_slide_collision(i)
		_shove(hit.get_collider(), -hit.get_normal(), hit.get_position(), pushed)
	var probe := body.move_and_collide(wish.normalized() * 0.08, true)
	if probe:
		_shove(probe.get_collider(), -probe.get_normal(), probe.get_position(), pushed)


func _shove(obj: Object, dir: Vector3, at: Vector3, pushed: Dictionary) -> void:
	if not (obj is RigidBody3D) or pushed.has(obj):
		return
	pushed[obj] = true
	dir.y = 0.0
	if dir.length_squared() < 0.0001:
		return
	var rb := obj as RigidBody3D
	rb.sleeping = false
	rb.apply_impulse(dir.normalized() * PUSH_IMPULSE, at - rb.global_position)
