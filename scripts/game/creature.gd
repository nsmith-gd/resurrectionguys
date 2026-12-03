extends CharacterBody3D
## Placeholder hostile (greybox): a hunched grey-green figure with two glowing eyes that
## climbs out of a "restless" coffin when its lid comes off. Built the same on every peer
## from the grave's replicated lid state, so everyone sees it rise.
##
## HOST simulates it:
##   RISING  climbs out of the coffin (RISE_TIME)
##   HUNT    shambles after the nearest standing crewman within AGGRO_RANGE at CHASE_SPEED:
##           faster than a walk, slower than a jog, so you can outrun it. Within HIT_RANGE it
##           knocks them flat (Player.catch: the same downed ragdoll a mate drags to the wagon).
##   SATED   stands over whoever it just knocked down for a moment
##   GIVE_UP chased too long (CHASE_LIMIT) or lost them (LOSE_RANGE): trudges back to its grave
##   IDLE    lurks at its grave; someone walking within WAKE_RANGE sets it off again
## and sends its position, facing and state to clients through the churchyard (20 Hz).

enum { RISING, HUNT, SATED, GIVE_UP, IDLE }
const STATE_NAMES := ["rising", "hunt", "sated", "give up", "idle"]

const BODY := Color(0.36, 0.42, 0.34)
const EYES := Color(1.0, 0.25, 0.1)
const RISE_TIME := 1.6
const CHASE_SPEED := 5.0     # crew walk 4.2, jog 7.0
const HOME_SPEED := 1.6
const TURN_RATE := 6.0       # rad/s
const AGGRO_RANGE := 18.0    # notices crew this close when it rises (or after a kill)
const WAKE_RANGE := 9.0      # once it has given up, only someone this close sets it off again
const LOSE_RANGE := 16.0    # target got this far ahead: gives up
const CHASE_LIMIT := 12.0    # s of chasing before it loses interest
const HIT_RANGE := 1.15
const SATED_TIME := 2.5
const IDLE_COOLDOWN := 6.0   # after giving up, ignores everyone this long
const GRAVITY := 22.0
const KNOCK_REASON := "Knocked flat by the creature!"

var grave := -1
var home := Vector3.ZERO     # world position it rose from
var state := RISING
var target: Node3D = null
var _state_t := 0.0
var _chase_t := 0.0
var _yaw := 0.0
var _t := 0.0
var _model: Node3D
var _rise_sfx: AudioStreamPlayer3D
var _hunt_sfx: AudioStreamPlayer3D
# client: newest host state
var _net_pos := Vector3.INF
var _net_yaw := 0.0


func build(animate: bool) -> void:
	add_to_group("creature")
	collision_layer = 0
	collision_mask = 1 # the world (walls, stones, church); walks through crew and bodies
	var col := CollisionShape3D.new()
	var cs := CapsuleShape3D.new()
	cs.radius = 0.32
	cs.height = 1.7
	col.shape = cs
	col.position.y = 0.85
	add_child(col)
	_yaw = rotation.y
	_model = Node3D.new()
	_model.name = "Model"
	add_child(_model)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = BODY
	var body := MeshInstance3D.new()
	var cap := CapsuleMesh.new()
	cap.radius = 0.32
	cap.height = 1.7
	cap.material = mat
	body.mesh = cap
	body.position.y = 0.85
	body.rotation.x = deg_to_rad(14.0) # hunched forward
	_model.add_child(body)
	var head := MeshInstance3D.new()
	var hs := SphereMesh.new()
	hs.radius = 0.2
	hs.height = 0.36
	hs.material = mat
	head.mesh = hs
	head.position = Vector3(0, 1.62, -0.2)
	_model.add_child(head)
	for x in [-0.32, 0.32]: # long arms reaching forward
		var arm := MeshInstance3D.new()
		var am := BoxMesh.new()
		am.size = Vector3(0.1, 0.1, 0.75)
		am.material = mat
		arm.mesh = am
		arm.position = Vector3(x, 1.2, -0.45)
		arm.rotation.x = deg_to_rad(-12.0)
		_model.add_child(arm)
	var eye_mat := StandardMaterial3D.new()
	eye_mat.albedo_color = EYES
	eye_mat.emission_enabled = true
	eye_mat.emission = EYES
	eye_mat.emission_energy_multiplier = 4.0
	eye_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for x in [-0.07, 0.07]:
		var eye := MeshInstance3D.new()
		var es := SphereMesh.new()
		es.radius = 0.035
		es.height = 0.07
		es.material = eye_mat
		eye.mesh = es
		eye.position = Vector3(x, 1.66, -0.38)
		_model.add_child(eye)
	var glow := OmniLight3D.new()
	glow.light_color = EYES
	glow.light_energy = 0.8
	glow.omni_range = 2.5
	glow.position = Vector3(0, 1.66, -0.5)
	_model.add_child(glow)
	_rise_sfx = _sfx("res://assets/audio/tier1/creature_rising.ogg", 2.0)
	_hunt_sfx = _sfx("res://assets/audio/tier1/creature_hunting_loop.ogg", -2.0)
	if animate:
		# Climbs up out of the coffin before it moves.
		_model.position.y = -1.7
		var t := create_tween()
		t.tween_property(_model, "position:y", 0.0, RISE_TIME).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
		if _rise_sfx:
			_rise_sfx.play()
	else:
		state = IDLE # late joiner / snapshot: it's already up
		_state_t = IDLE_COOLDOWN


func _ready() -> void:
	home = global_position


func _sfx(path: String, db: float) -> AudioStreamPlayer3D:
	if not ResourceLoader.exists(path):
		return null
	var s := AudioStreamPlayer3D.new()
	s.stream = load(path)
	s.volume_db = db
	s.unit_size = 6.0
	s.max_distance = 45.0
	s.position.y = 1.5
	add_child(s)
	return s


# --- host: the hunt ------------------------------------------------------------------

func _physics_process(delta: float) -> void:
	if not multiplayer.is_server():
		return
	_state_t += delta
	var want := Vector3.ZERO
	match state:
		RISING:
			if _state_t >= RISE_TIME:
				_set_state(HUNT if _pick_target(AGGRO_RANGE) else IDLE)
		HUNT:
			_chase_t += delta
			if not _valid(target):
				if not _pick_target(AGGRO_RANGE):
					_set_state(GIVE_UP)
			elif _chase_t > CHASE_LIMIT or _flat(target.global_position) > LOSE_RANGE:
				print("[Creature] grave %d lost interest in %s" % [grave, target.name])
				_set_state(GIVE_UP)
			else:
				var to := target.global_position - global_position
				to.y = 0.0
				want = to.normalized() * CHASE_SPEED
				if to.length() <= HIT_RANGE:
					target.catch(KNOCK_REASON)
					print("[Creature] grave %d knocked %s flat" % [grave, target.name])
					_set_state(SATED)
		SATED:
			if _state_t >= SATED_TIME:
				_set_state(HUNT if _pick_target(AGGRO_RANGE) else GIVE_UP)
		GIVE_UP:
			var to := home - global_position
			to.y = 0.0
			if to.length() < 0.4:
				_set_state(IDLE)
			else:
				want = to.normalized() * HOME_SPEED
		IDLE:
			if _state_t >= IDLE_COOLDOWN and _pick_target(WAKE_RANGE):
				_set_state(HUNT)
	if want.length() > 0.01:
		_yaw = rotate_toward(_yaw, atan2(-want.x, -want.z), TURN_RATE * delta)
	velocity.x = want.x
	velocity.z = want.z
	velocity.y = 0.0 if is_on_floor() else velocity.y - GRAVITY * delta
	move_and_slide()
	rotation.y = _yaw


func _set_state(s: int) -> void:
	state = s
	_state_t = 0.0
	if s == HUNT:
		_chase_t = 0.0
	if s != HUNT and s != SATED:
		target = null
	_apply_state_fx()


## Nearest standing crewman within range (flat distance from here). True if found.
func _pick_target(range_m: float) -> bool:
	target = null
	var best := range_m
	for p in get_tree().get_nodes_in_group("crew"):
		if not _valid(p):
			continue
		var d := _flat(p.global_position)
		if d <= best:
			best = d
			target = p
	return target != null


func _valid(p: Node) -> bool:
	return p != null and is_instance_valid(p) and p.has_method("can_be_caught") and p.can_be_caught()


func _flat(p: Vector3) -> float:
	return Vector2(p.x - global_position.x, p.z - global_position.z).length()


## Host -> churchyard -> clients.
func net_state() -> Array:
	return [global_position, _yaw, state]


## Client: newest host state.
func apply_net_state(pos: Vector3, yaw: float, s: int) -> void:
	_net_pos = pos
	_net_yaw = yaw
	if s != state:
		state = s
		_apply_state_fx()


# --- every peer: drawing -------------------------------------------------------------

func _apply_state_fx() -> void:
	if _hunt_sfx:
		if state == HUNT and not _hunt_sfx.playing:
			_hunt_sfx.play()
		elif state != HUNT:
			_hunt_sfx.stop()


func _process(delta: float) -> void:
	_t += delta
	if not multiplayer.is_server() and _net_pos != Vector3.INF:
		var k := minf(1.0, delta * 12.0)
		if global_position.distance_to(_net_pos) > 3.0:
			k = 1.0
		global_position = global_position.lerp(_net_pos, k)
		_yaw = lerp_angle(_yaw, _net_yaw, k)
		rotation.y = _yaw
	if _model == null:
		return
	if state == HUNT:
		# Lurching run: leans in, bobs and rolls with each stride.
		_model.rotation.x = deg_to_rad(-16.0)
		_model.rotation.z = sin(_t * 9.0) * 0.12
		_model.position.y = absf(sin(_t * 9.0)) * 0.08
	elif state != RISING:
		_model.rotation.x = move_toward(_model.rotation.x, 0.0, delta)
		_model.rotation.z = sin(_t * 1.7) * 0.08 # sways where it stands
		_model.position.y = move_toward(_model.position.y, 0.0, delta)
