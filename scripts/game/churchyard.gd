extends Node3D
## Greybox churchyard: 20 graves placed around the walled yard (see GRAVE_SPOTS and
## scripts/world/churchyard_map.gd for the walls, paths, church and wagon). Host owns every grave's dig depth
## and pushes changes to clients (reliable, only on change, ~20 Hz). Late joiners
## get a full snapshot. Depth 0 = untouched, 1 = down to the coffin.
## Once the coffin is exposed, holding E at it pries the lid (pry 0..1, host-owned, pauses
## when released). At 1 the lid flips off and the coffin's OUTCOME shows:
##   BODY     a body ragdoll lies inside (host simulates it and streams its pose to clients)
##   LOOT     three trinkets pop out onto the turf; walk over them to pocket them
##   EMPTY    nothing. A dead loss
##   CREATURE something climbs out and chases the nearest crewman (creature.gd)
## The host rolls every grave's outcome at the start of the night and sends the table to
## clients, so everyone sees the same thing when a lid comes off.

## Grave centres (x, z). Headstones stand at the north (-Z) end. Grouped by how far
## the haul back to the wagon (by the south gate) is:
const GRAVE_SPOTS: Array[Vector2] = [
	# 0-4  by the gate: a short haul, the obvious first picks
	Vector2(10, 52), Vector2(16, 51), Vector2(23, 52.5), Vector2(30, 50), Vector2(26, 44),
	# 5-9  the paupers' corner, south-west: scattered, uneven rows
	Vector2(-16, 36), Vector2(-28, 33), Vector2(-40, 39), Vector2(-54, 32), Vector2(-70, 44),
	# 10-14 east of the church
	Vector2(32, -4), Vector2(44, 1), Vector2(56, -6), Vector2(72, 4), Vector2(84, -24),
	# 15-19 west of the church and the far north-west corner: the long, risky walk back
	Vector2(-32, -4), Vector2(-44, -24), Vector2(-60, -40), Vector2(-76, -56), Vector2(-84, -12),
]
const DIG_SECONDS := 40.0      # one digger, untouched grave to coffin
const DIG_STEPS := 8           # the grave fill visibly drops in this many steps
const MOUND_H := 0.45          # fresh grave fill heaped above the turf (m)
const SEND_INTERVAL := 0.05
const PRY_TIME := 1.5          # seconds of holding E to crack a lid
const POSE_SEND_TICKS := 2     # stream a moving body's pose every N physics ticks (30 Hz)

const CoffinBody := preload("res://scripts/game/coffin_body.gd")
const Creature := preload("res://scripts/game/creature.gd")
enum { OUT_BODY, OUT_LOOT, OUT_EMPTY, OUT_CREATURE }
const OUTCOME_NAMES := ["body", "loot", "empty", "creature"]
## Odds for graves outside the gate group (body, loot, empty, creature).
const OUTCOME_WEIGHTS := [45.0, 25.0, 20.0, 10.0]
## Graves 1-4 by the gate always hold one of each outcome (shuffled), so a crew can see
## all four in a single night without crossing the whole yard.
const SAMPLER_GRAVES := [1, 2, 3, 4]
const LOOT_SPOTS: Array[Vector3] = [Vector3(-0.45, 0, 1.4), Vector3(0.45, 0, 1.5), Vector3(0, 0, 1.95)]
const LOOT_REACH := 0.9        # walk this close to a trinket to pocket it
const LOOT_DELAY_MS := 700     # trinkets can't be grabbed until they've landed
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
## The first night's forced grave ("the boss's grave"): the one by the gate, a short haul.
const BOSS_GRAVE := 0
const WAGON_HALF := Vector2(1.7, 0.8) # the wagon's footprint (half size, x by z)
const WAGON_MARGIN := 1.6      # a body (or whoever drags it) this close to the wagon's sides is loaded
const DRAG_REACH := 1.8        # how close you must be to a body's torso to grab it
## Carrying (#71): the body is held up in front of whoever hauls it, across their arms, at
## about waist height, with its head and legs dangling free so it sways as they walk.
const CARRY_AHEAD := 0.8       # m in front of the holder's feet
const CARRY_HEIGHT := 1.05     # m above the holder's feet (the torso's centre): the feet clear the grass
const CARRY_TURN := 12.0       # how hard the torso is turned to lie across the arms (1/s)
const DRAG_SPEED_MAX := 7.0
## pry[i] == BANKED: the body from grave i reached the wagon (lid off, coffin empty).
const BANKED := 2.0

var depths := PackedFloat32Array()
var pry := PackedFloat32Array() # 0..1 per grave; 1 = lid off, body inside
var bodies := {} # grave index -> CoffinBody
## What each coffin holds (OUT_*). Host rolls it; clients get the table.
var outcomes := PackedByteArray()
## Per grave: bit k set = trinket k still lying there. Host-owned.
var loot_left := PackedByteArray()
## Trinkets pocketed this night, whole crew (host-owned, replicated).
var loot_total := 0
var creatures := {} # grave index -> Creature
var _opened_ms := {} # host: grave -> when its lid came off (loot landing delay)
var _loot_dirty := false
var _pry_dirty := {}
var _pose_tick := 0
var _graves: Array[Node3D] = []
var _dirty := {}
var _send_t := 0.0
## Seconds for one digger to reach the coffin. Tests may shorten it.
var dig_seconds := DIG_SECONDS
var _dig_now := {} # grave -> diggers counted this physics tick (host)
var _dig_last := {} # grave -> diggers last tick (host)
## First night: only the boss's grave can be dug until one body is banked (set by main for real play).
var first_night := false
var _drag_now := {} # holder instance id -> torso (RigidBody3D) being dragged this tick (host)
var _drag_last := {}

## Host only: a shovel-load came out (the fill dropped a step). Noisy moment, for
## the watch / the dead to hear later.
signal dig_step(grave: int, step: int)


func _ready() -> void:
	add_to_group("churchyard")
	process_physics_priority = -100 # roll the digger count before players dig this tick
	depths.resize(GRAVE_SPOTS.size())
	pry.resize(GRAVE_SPOTS.size())
	outcomes.resize(GRAVE_SPOTS.size())
	loot_left.resize(GRAVE_SPOTS.size())
	roll_outcomes()
	for i in GRAVE_SPOTS.size():
		var g := _make_grave(i)
		g.position = Vector3(GRAVE_SPOTS[i].x, 0, GRAVE_SPOTS[i].y)
		add_child(g)
		_graves.append(g)
		_apply(i)
	multiplayer.peer_connected.connect(_on_peer_connected)


func grave_position(i: int) -> Vector3:
	return _graves[i].global_position


func nearest_grave(pos: Vector3) -> int:
	var best := -1
	var bd := INF
	for i in _graves.size():
		var d := pos.distance_to(_graves[i].global_position)
		if d < bd:
			bd = d
			best = i
	return best


## Host only. Called by players' simulation while they dig.
func dig_near(pos: Vector3, reach: float, delta: float) -> void:
	var i := nearest_grave(pos)
	if i < 0 or depths[i] >= 1.0:
		return
	var flat := Vector2(pos.x, pos.z).distance_to(Vector2(_graves[i].global_position.x, _graves[i].global_position.z))
	if flat > reach or not may_dig(i):
		return
	# More hands dig faster, with diminishing returns: 2 diggers ~1.6x, 4 ~2.6x.
	_dig_now[i] = int(_dig_now.get(i, 0)) + 1
	var n := maxi(int(_dig_last.get(i, 0)), int(_dig_now[i]))
	var before := _step_of(depths[i])
	depths[i] = minf(1.0, depths[i] + delta * pow(n, 0.7) / n / dig_seconds)
	if _step_of(depths[i]) != before:
		dig_step.emit(i, _step_of(depths[i]))
	_dirty[i] = true
	_apply(i)


## First night: the boss's grave comes first; the rest open once a body is banked.
func may_dig(i: int) -> bool:
	return not first_night or i == BOSS_GRAVE or banked_count() > 0


## Bodies delivered to the wagon so far (derived from the replicated lid state).
func banked_count() -> int:
	var n := 0
	for v in pry:
		if v >= BANKED:
			n += 1
	return n


## The grave whose body lies within grab reach of pos, or -1.
func body_near(pos: Vector3, reach: float = DRAG_REACH) -> int:
	var best := -1
	var best_d := reach
	for i in bodies:
		var torso: RigidBody3D = bodies[i].parts[0]
		var tp := torso.global_position
		var d := Vector2(pos.x, pos.z).distance_to(Vector2(tp.x, tp.z))
		if d <= best_d and absf(tp.y - pos.y) < 2.5:
			best = i
			best_d = d
	return best


## World position of grave i's body (its torso), or Vector3.INF if there is none.
func body_position(i: int) -> Vector3:
	if not bodies.has(i):
		return Vector3.INF
	return (bodies[i].parts[0] as RigidBody3D).global_position


## The torso of the nearest draggable thing within grab reach of holder: a body from a
## coffin, or a downed mate's limp body. Null if none.
func draggable_near(holder: Node3D, reach: float = DRAG_REACH) -> RigidBody3D:
	var pos := holder.global_position
	var best: RigidBody3D = null
	var best_d := reach
	var torsos: Array[RigidBody3D] = []
	for i in bodies:
		torsos.append(bodies[i].parts[0])
	for p in get_tree().get_nodes_in_group("crew"):
		if p != holder and p.downed and p.ragdoll and is_instance_valid(p.ragdoll):
			torsos.append(p.ragdoll.parts[0])
	for t in torsos:
		var tp := t.global_position
		var d := Vector2(pos.x, pos.z).distance_to(Vector2(tp.x, tp.z))
		if d <= best_d and absf(tp.y - pos.y) < 2.5:
			best = t
			best_d = d
	return best


## Host only. Called by a player's simulation while they hold E away from a closed coffin:
## grab the nearest body or downed mate (or keep the one already held) and carry it in front
## of them, held across the arms. Only the torso is steered; the head and limbs hang on their
## joints and swing about. Returns true while carrying.
func drag_near(holder: Node3D, delta: float) -> bool:
	var key := holder.get_instance_id()
	var held: Variant = _drag_last.get(key)
	var torso: RigidBody3D = null
	if held != null and is_instance_valid(held) and (held as RigidBody3D).is_inside_tree():
		torso = held
	else:
		torso = draggable_near(holder)
	if torso == null:
		return false
	_drag_now[key] = torso
	var fwd := -holder.global_transform.basis.z # player faces -Z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var right := fwd.cross(Vector3.UP)
	var target := holder.global_position + fwd * CARRY_AHEAD + Vector3(0, CARRY_HEIGHT, 0)
	var want := (target - torso.global_position) * 9.0
	if want.length() > DRAG_SPEED_MAX:
		want = want.normalized() * DRAG_SPEED_MAX
	if holder is CharacterBody3D: # move with the carrier, so it doesn't trail behind at a walk
		var hv: Vector3 = (holder as CharacterBody3D).velocity
		want += Vector3(hv.x, 0, hv.z)
	want.y += 9.8 * delta * 3.0 # lean against gravity so it rides at the hold height, not below it
	torso.sleeping = false
	torso.linear_velocity = torso.linear_velocity.lerp(want, minf(1.0, delta * 20.0))
	# Lay the torso across the arms: its long axis (local Z) along the holder's right, its back
	# (local -Y) down. A soft turn, so it lags and rocks a little when they turn or stop.
	var goal := Basis(Vector3.UP.cross(right), Vector3.UP, right)
	var q := (goal * torso.global_basis.orthonormalized().inverse()).get_rotation_quaternion()
	var ang := q.get_angle()
	if ang > PI:
		ang -= TAU
	var spin := Vector3.ZERO
	if absf(ang) > 0.001:
		spin = q.get_axis().normalized() * ang * CARRY_TURN
	torso.angular_velocity = torso.angular_velocity.lerp(spin.limit_length(14.0), minf(1.0, delta * 10.0))
	_carry_limbs(torso, delta)
	if at_wagon(holder.global_position): # walked it up to the wagon: heave it in
		_deliver(torso)
	return true


## Where the head and legs ride while carried, in the torso's own frame (a CoffinBody lies along
## its local Z, head toward -Z): legs over one arm, head over the other, both drooping. The arms
## are left to dangle.
const CARRY_LIMBS := {1: Vector3(0, -0.12, -0.5), 4: Vector3(-0.1, -0.35, 0.72), 5: Vector3(0.1, -0.35, 0.72)}
const CARRY_LIMB_GAIN := 5.0   # soft: the limbs lag and bounce behind the torso as you walk


## Host: ease the head and legs toward their carry spots. Soft on purpose, so they swing.
func _carry_limbs(torso: RigidBody3D, delta: float) -> void:
	var body := torso.get_parent()
	if body == null or not ("parts" in body):
		return
	var parts: Array = body.parts
	for i in CARRY_LIMBS:
		if i >= parts.size():
			continue
		var limb: RigidBody3D = parts[i]
		var to: Vector3 = torso.global_transform * CARRY_LIMBS[i] - limb.global_position
		var v: Vector3 = torso.linear_velocity + to * CARRY_LIMB_GAIN
		v.y += 9.8 * delta * 2.0
		limb.sleeping = false
		limb.linear_velocity = limb.linear_velocity.lerp(v, minf(1.0, delta * 8.0))


## Host: something dragged reached the wagon. A coffin body is banked; a downed mate
## is brought round beside it.
func _deliver(torso: RigidBody3D) -> void:
	if torso.has_meta("crew"):
		var mate: Node = torso.get_meta("crew")
		if is_instance_valid(mate) and mate.downed:
			mate.revive_at_wagon()
	else:
		for i in bodies:
			if bodies[i].parts[0] == torso:
				_bank(i)
				return


## True if pos is at the wagon: within WAGON_MARGIN of its footprint.
func at_wagon(pos: Vector3) -> bool:
	var w := ChurchyardMap.WAGON
	return absf(pos.x - w.x) <= WAGON_HALF.x + WAGON_MARGIN and absf(pos.z - w.z) <= WAGON_HALF.y + WAGON_MARGIN


## A sacked body lying in the wagon bed for each one banked.
func _show_sack(i: int) -> void:
	if has_node("Sack_%02d" % i):
		return
	var n := get_tree().get_nodes_in_group("wagon_sack").size()
	var sack := MeshInstance3D.new()
	sack.name = "Sack_%02d" % i
	sack.add_to_group("wagon_sack")
	var bm := BoxMesh.new()
	bm.size = Vector3(1.6, 0.3, 0.5)
	bm.material = _mat(Color(0.42, 0.36, 0.26))
	sack.mesh = bm
	sack.position = ChurchyardMap.WAGON + Vector3(0.6, 1.17 + 0.3 * (n / 2), -0.3 + 0.6 * (n % 2))
	add_child(sack)


func _bank(i: int) -> void:
	pry[i] = BANKED
	_pry_dirty[i] = true
	_apply_lid(i, true)
	print("[Churchyard] body from grave %d banked at the wagon (%d banked)" % [i, banked_count()])


## The not-yet-dug grave within reach of pos, or -1.
func grave_near(pos: Vector3, reach: float) -> int:
	var i := nearest_grave(pos)
	if i < 0 or depths[i] >= 1.0:
		return -1
	var gp := _graves[i].global_position
	if Vector2(pos.x, pos.z).distance_to(Vector2(gp.x, gp.z)) > reach:
		return -1
	return i


## Host only: how many crew dug grave i last tick.
func diggers_at(i: int) -> int:
	return int(_dig_last.get(i, 0))


func _step_of(d: float) -> int:
	return DIG_STEPS if d >= 1.0 else floori(d * DIG_STEPS)


## The exposed, still-closed coffin within reach of pos, or -1.
func coffin_near(pos: Vector3, reach: float) -> int:
	var i := nearest_grave(pos)
	if i < 0 or depths[i] < 1.0 or pry[i] >= 1.0:
		return -1
	var gp := _graves[i].global_position
	if Vector2(pos.x, pos.z).distance_to(Vector2(gp.x, gp.z)) > reach:
		return -1
	return i


## Host only. Called by a player's simulation while they hold E. Progress is kept
## when they let go. Returns true if they are prying a lid this tick.
func pry_near(pos: Vector3, reach: float, delta: float) -> bool:
	var i := coffin_near(pos, reach)
	if i < 0:
		return false
	pry[i] = minf(1.0, pry[i] + delta / PRY_TIME)
	_pry_dirty[i] = true
	_apply_lid(i, true)
	return true


func _physics_process(_delta: float) -> void:
	_dig_last = _dig_now
	_dig_now = {}
	_drag_last = _drag_now
	_drag_now = {}
	if multiplayer.is_server():
		_bank_arrivals()
		_pick_up_loot()
		_send_creatures()
	if not multiplayer.is_server() or bodies.is_empty() or not _online():
		return
	_pose_tick += 1
	if _pose_tick % POSE_SEND_TICKS != 0:
		return
	for i in bodies:
		var body: Node3D = bodies[i]
		var moving: bool = body.is_moving()
		if moving:
			_recv_pose.rpc(i, body.get_pose())
		elif body.get_meta("was_moving", true):
			_recv_pose_reliable.rpc(i, body.get_pose()) # exact resting pose
		body.set_meta("was_moving", moving)


## Host: any body whose torso has reached the wagon is banked (it goes into the wagon).
func _bank_arrivals() -> void:
	for i in bodies.keys():
		if at_wagon(body_position(i)):
			_bank(i)
	for p in get_tree().get_nodes_in_group("crew"):
		if p.downed and p.ragdoll and is_instance_valid(p.ragdoll) and at_wagon(p.ragdoll_torso()):
			p.revive_at_wagon()


## Host: anyone standing on a landed trinket pockets it.
func _pick_up_loot() -> void:
	var now := Time.get_ticks_msec()
	for i in loot_left.size():
		if loot_left[i] == 0 or pry[i] < 1.0 or now - int(_opened_ms.get(i, 0)) < LOOT_DELAY_MS:
			continue
		for p in get_tree().get_nodes_in_group("crew"):
			var pp: Vector3 = (p as Node3D).global_position
			for k in LOOT_SPOTS.size():
				if (loot_left[i] & (1 << k)) == 0:
					continue
				var lp := loot_position(i, k)
				if Vector2(pp.x, pp.z).distance_to(Vector2(lp.x, lp.z)) <= LOOT_REACH:
					loot_left[i] = loot_left[i] & ~(1 << k) & 0xff
					loot_total += 1
					_loot_dirty = true
					_show_loot(i, true)
					print("[Churchyard] trinket pocketed at grave %d (%d tonight)" % [i, loot_total])


## Host: stream every creature's position, facing and state to clients (20 Hz).
func _send_creatures() -> void:
	if creatures.is_empty() or not _online() or Engine.get_physics_frames() % 3 != 0:
		return
	for i in creatures:
		var st: Array = creatures[i].net_state()
		_recv_creature.rpc(i, st[0], st[1], st[2])


@rpc("authority", "call_remote", "unreliable_ordered")
func _recv_creature(i: int, pos: Vector3, yaw: float, state: int) -> void:
	if creatures.has(i):
		creatures[i].apply_net_state(pos, yaw, state)


## World position of trinket k from grave i.
func loot_position(i: int, k: int) -> Vector3:
	return _graves[i].global_position + LOOT_SPOTS[k]


## Host: roll what every coffin holds. The boss's grave always holds a body; graves 1-4
## hold one of each outcome; the rest are weighted random.
func roll_outcomes(seed_value: int = -1) -> void:
	var rng := RandomNumberGenerator.new()
	if seed_value >= 0:
		rng.seed = seed_value
	else:
		rng.randomize()
	for i in outcomes.size():
		outcomes[i] = rng.rand_weighted(PackedFloat32Array(OUTCOME_WEIGHTS))
	outcomes[BOSS_GRAVE] = OUT_BODY
	var sampler := [OUT_BODY, OUT_LOOT, OUT_EMPTY, OUT_CREATURE]
	for k in range(sampler.size() - 1, 0, -1): # Fisher-Yates with our rng
		var j := rng.randi_range(0, k)
		var tmp = sampler[k]
		sampler[k] = sampler[j]
		sampler[j] = tmp
	for k in SAMPLER_GRAVES.size():
		outcomes[SAMPLER_GRAVES[k]] = sampler[k]
	for i in loot_left.size():
		loot_left[i] = (1 << LOOT_SPOTS.size()) - 1 if outcomes[i] == OUT_LOOT else 0
	loot_total = 0
	if multiplayer.is_server() and is_inside_tree() and _online():
		_recv_outcomes.rpc(outcomes)
		_recv_loot.rpc(loot_left, loot_total)


func _online() -> bool:
	return multiplayer.has_multiplayer_peer() and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer


func _process(delta: float) -> void:
	if multiplayer.is_server() and _loot_dirty:
		_loot_dirty = false
		if _online():
			_recv_loot.rpc(loot_left, loot_total)
	if multiplayer.is_server() and not _pry_dirty.is_empty():
		var pidx := PackedInt32Array(_pry_dirty.keys())
		var pvals := PackedFloat32Array()
		for i in pidx:
			pvals.append(pry[i])
		_pry_dirty.clear()
		if _online():
			_recv_pry.rpc(pidx, pvals)
	if not multiplayer.is_server() or _dirty.is_empty():
		return
	_send_t += delta
	if _send_t < SEND_INTERVAL:
		return
	_send_t = 0.0
	var idx := PackedInt32Array(_dirty.keys())
	var vals := PackedFloat32Array()
	for i in idx:
		vals.append(depths[i])
	_dirty.clear()
	if multiplayer.has_multiplayer_peer() and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		_recv_depths.rpc(idx, vals)


func _on_peer_connected(id: int) -> void:
	if multiplayer.is_server():
		var idx := PackedInt32Array(range(depths.size()))
		_recv_depths.rpc_id(id, idx, depths)
		_recv_outcomes.rpc_id(id, outcomes)
		_recv_loot.rpc_id(id, loot_left, loot_total)
		_recv_pry.rpc_id(id, idx, pry)
		for i in bodies:
			_recv_pose_reliable.rpc_id(id, i, bodies[i].get_pose())
		for p in get_tree().get_nodes_in_group("crew"):
			if p.downed:
				p.send_ragdoll_to(id)


@rpc("authority", "call_remote", "reliable")
func _recv_depths(idx: PackedInt32Array, vals: PackedFloat32Array) -> void:
	for k in idx.size():
		depths[idx[k]] = vals[k]
		_apply(idx[k])


@rpc("authority", "call_remote", "reliable")
func _recv_pry(idx: PackedInt32Array, vals: PackedFloat32Array) -> void:
	for k in idx.size():
		var was := pry[idx[k]]
		pry[idx[k]] = vals[k]
		# Animate only if we watched it happen (not a late-join snapshot).
		_apply_lid(idx[k], was > 0.0 or vals[k] < 1.0)


@rpc("authority", "call_remote", "reliable")
func _recv_outcomes(table: PackedByteArray) -> void:
	if table.size() == outcomes.size():
		outcomes = table


@rpc("authority", "call_remote", "reliable")
func _recv_loot(left: PackedByteArray, total: int) -> void:
	if left.size() != loot_left.size():
		return
	loot_left = left
	loot_total = total
	for i in loot_left.size():
		if pry[i] >= 1.0 and outcomes[i] == OUT_LOOT:
			_show_loot(i, false)


@rpc("authority", "call_remote", "unreliable_ordered")
func _recv_pose(i: int, pose: PackedFloat32Array) -> void:
	if bodies.has(i):
		bodies[i].set_pose(pose)


@rpc("authority", "call_remote", "reliable")
func _recv_pose_reliable(i: int, pose: PackedFloat32Array) -> void:
	_recv_pose(i, pose)


func reset() -> void:
	for sack in get_tree().get_nodes_in_group("wagon_sack"):
		sack.queue_free()
	for i in depths.size():
		depths[i] = 0.0
		pry[i] = 0.0
		_apply(i)
		_apply_lid(i, false)
	if multiplayer.is_server():
		roll_outcomes()


# --- the lid -------------------------------------------------------------------

## Show pry state: a lid that's partway up rattles open a crack; at 1 it flips off
## to the side and the body appears.
func _apply_lid(i: int, animate: bool) -> void:
	var g := _graves[i]
	var hinge: Node3D = g.get_node("Lid")
	var p := pry[i]
	if p < 1.0:
		_clear_contents(i)
		hinge.set_meta("flipped", false)
		# Creaks up a few degrees as the nails give.
		hinge.rotation.z = deg_to_rad(6.0) * p
		return
	if hinge.get_meta("flipped", false):
		if p >= BANKED:
			if bodies.has(i):
				bodies[i].queue_free()
				bodies.erase(i)
			_show_sack(i)
		return
	hinge.set_meta("flipped", true)
	var open_angle := deg_to_rad(172.0)
	if animate:
		var t := create_tween()
		t.tween_property(hinge, "rotation:z", open_angle, 0.45).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	else:
		hinge.rotation.z = open_angle
	if p >= BANKED:
		_show_sack(i)
		return
	_opened_ms[i] = Time.get_ticks_msec()
	match int(outcomes[i]):
		OUT_BODY:
			var body := CoffinBody.new()
			body.name = "Body"
			g.add_child(body)
			body.build(multiplayer.is_server())
			bodies[i] = body
		OUT_LOOT:
			_show_loot(i, animate)
			_callout(i, "Loot! Walk over it", Color(1.0, 0.82, 0.3), animate)
		OUT_EMPTY:
			_callout(i, "Empty. Dead loss.", Color(0.75, 0.75, 0.8), animate)
		OUT_CREATURE:
			var c := Creature.new()
			c.name = "Creature"
			c.grave = i
			c.position = Vector3(0, 0, 0.3)
			c.rotation.y = PI # rises facing the foot of the grave, where whoever opened it stands
			g.add_child(c)
			c.build(animate)
			creatures[i] = c
			_callout(i, "Something's moving... RUN!", Color(1.0, 0.4, 0.3), animate)
	print("[Churchyard] grave %d opened: %s" % [i, OUTCOME_NAMES[outcomes[i]]])


## Lid back on (reset): take away whatever the open coffin showed.
func _clear_contents(i: int) -> void:
	if bodies.has(i):
		bodies[i].queue_free()
		bodies.erase(i)
	if creatures.has(i):
		creatures[i].queue_free()
		creatures.erase(i)
	_opened_ms.erase(i)
	for n in _graves[i].get_children():
		if n.name.begins_with("Loot_") or n.name == "Callout":
			n.queue_free()


## Trinkets lying by grave i: one gold box per bit still set in loot_left[i].
## Appearing ones pop out of the coffin in an arc when `animate`.
func _show_loot(i: int, animate: bool) -> void:
	var g := _graves[i]
	for k in LOOT_SPOTS.size():
		var have := (loot_left[i] & (1 << k)) != 0
		var node: Node3D = g.get_node_or_null("Loot_%d" % k)
		if not have:
			if node:
				node.queue_free()
			continue
		if node:
			continue
		node = Node3D.new()
		node.name = "Loot_%d" % k
		node.add_to_group("loot")
		var m := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.24, 0.16, 0.18)
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(0.95, 0.75, 0.25)
		mat.metallic = 0.8
		mat.roughness = 0.35
		mat.emission_enabled = true
		mat.emission = Color(1.0, 0.7, 0.2)
		mat.emission_energy_multiplier = 0.8
		bm.material = mat
		m.mesh = bm
		m.position.y = 0.25
		node.add_child(m)
		var light := OmniLight3D.new()
		light.light_color = Color(1.0, 0.75, 0.3)
		light.light_energy = 0.6
		light.omni_range = 1.4
		light.position.y = 0.4
		node.add_child(light)
		g.add_child(node)
		var spin := node.create_tween().set_loops()
		spin.tween_property(m, "rotation:y", TAU, 2.5).from(0.0)
		if animate:
			node.position = Vector3(0, 0, 0)
			var t := node.create_tween()
			t.tween_property(node, "position:x", LOOT_SPOTS[k].x, 0.5)
			t.parallel().tween_property(node, "position:z", LOOT_SPOTS[k].z, 0.5)
			t.parallel().tween_property(node, "position:y", 0.9, 0.25).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
			t.parallel().tween_property(node, "position:y", 0.0, 0.25).set_delay(0.25).set_ease(Tween.EASE_IN).set_trans(Tween.TRANS_QUAD)
		else:
			node.position = LOOT_SPOTS[k]


## A floating word over the grave when the lid comes off; fades after a few seconds.
## Kept (faint) for EMPTY so a crew can tell a dead loss from a grave still to check.
func _callout(i: int, text: String, color: Color, animate: bool) -> void:
	var l := Label3D.new()
	l.name = "Callout"
	l.text = text
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.fixed_size = true
	l.pixel_size = 0.0011
	l.font_size = 26
	l.outline_size = 8
	l.modulate = color
	l.position = Vector3(0, 2.2, 0)
	_graves[i].add_child(l)
	var keep := 0.35 if outcomes[i] == OUT_EMPTY else 0.0
	if not animate:
		l.modulate.a = keep
		l.visible = keep > 0.0
		return
	var t := l.create_tween()
	t.tween_interval(4.0)
	t.tween_property(l, "modulate:a", keep, 1.5)


# --- visuals -----------------------------------------------------------------

func _make_grave(i: int) -> Node3D:
	var g := Node3D.new()
	g.name = "Grave_%02d" % i

	var stone := StaticBody3D.new()
	stone.position = Vector3(0, 0.55, -1.3)
	var sm := MeshInstance3D.new()
	var sb := BoxMesh.new()
	sb.size = Vector3(0.9, 1.1, 0.2)
	sb.material = _mat(Color(0.45, 0.45, 0.48))
	sm.mesh = sb
	stone.add_child(sm)
	var sc := CollisionShape3D.new()
	var ss := BoxShape3D.new()
	ss.size = sb.size
	sc.shape = ss
	stone.add_child(sc)
	g.add_child(stone)

	# Mound: shrinks as you dig.
	var mound := MeshInstance3D.new()
	mound.name = "Mound"
	var mb := BoxMesh.new()
	mb.size = Vector3(1.0, MOUND_H, 2.0)
	mb.material = _mat(Color(0.3, 0.22, 0.14))
	mound.mesh = mb
	g.add_child(mound)

	# Hole: dark box that deepens as you dig (drawn just above ground so it reads from above).
	var hole := MeshInstance3D.new()
	hole.name = "Hole"
	var hb := BoxMesh.new()
	hb.size = Vector3(1.0, 0.02, 2.0)
	hb.material = _mat(Color(0.03, 0.02, 0.01))
	hole.mesh = hb
	hole.position.y = 0.011
	g.add_child(hole)

	# Spoil heap beside the grave: grows as you dig.
	var heap := MeshInstance3D.new()
	heap.name = "Heap"
	var hp := BoxMesh.new()
	hp.size = Vector3(1.0, 1.0, 1.6)
	hp.material = _mat(Color(0.35, 0.26, 0.16))
	heap.mesh = hp
	heap.position = Vector3(1.2, 0, 0)
	g.add_child(heap)

	# Coffin, sunk in the ground: only its top shows once the fill is out.
	var coffin := MeshInstance3D.new()
	coffin.name = "Coffin"
	var cb := BoxMesh.new()
	cb.size = Vector3(0.72, 0.06, 1.86)
	cb.material = _mat(Color(0.24, 0.14, 0.08))
	coffin.mesh = cb
	coffin.position.y = 0.0
	g.add_child(coffin)

	# Coffin lid, visible once you're down. Hinged on its -X edge so prying flips
	# it over onto the turf beside the grave (away from the spoil heap).
	var hinge := Node3D.new()
	hinge.name = "Lid"
	hinge.position = Vector3(-0.3, 0.03, 0)
	g.add_child(hinge)
	var lid := MeshInstance3D.new()
	lid.name = "LidMesh"
	var lb := BoxMesh.new()
	lb.size = Vector3(0.6, 0.03, 1.7)
	lb.material = _mat(Color(0.4, 0.25, 0.12))
	lid.mesh = lb
	lid.position.x = 0.3
	hinge.add_child(lid)
	return g


func _apply(i: int) -> void:
	var g := _graves[i]
	# Stepped: the fill drops a shovel-load at a time, down to the coffin.
	var d := float(_step_of(depths[i])) / DIG_STEPS
	var mound: MeshInstance3D = g.get_node("Mound")
	mound.scale.y = maxf(0.01, 1.0 - d)
	mound.position.y = MOUND_H * 0.5 * mound.scale.y
	# Narrows a little each step so the dark cut edge of the grave shows around it.
	mound.scale.x = 1.0 - 0.12 * minf(d * 4.0, 1.0)
	mound.scale.z = 1.0 - 0.06 * minf(d * 4.0, 1.0)
	mound.visible = d < 1.0
	var hole: MeshInstance3D = g.get_node("Hole")
	hole.visible = d > 0.0
	var heap: MeshInstance3D = g.get_node("Heap")
	heap.visible = d > 0.0
	heap.scale = Vector3(0.6 + 0.4 * d, maxf(0.01, d * 0.9), 0.6 + 0.4 * d)
	heap.position.y = heap.scale.y * 0.5
	g.get_node("Lid").visible = d >= 1.0
	g.get_node("Coffin").visible = d >= 1.0


func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	return m
