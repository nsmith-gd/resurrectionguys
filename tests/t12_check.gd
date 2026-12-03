extends Node3D
## Scripted check for #12, the chaser: open a restless coffin and the creature climbs out and
## chases. Jog away and you outrun it (it loses interest and trudges home); walk near it again
## and it wakes, runs you down at a walk and knocks you flat (the downed ragdoll).
## Real churchyard map, host, input commands only.
##   tools/godot.sh --headless res://tests/t12_check.tscn   -> "T12 PASS" / "T12 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
const Creature := preload("res://scripts/game/creature.gd")

const GRAVE := 6 # paupers' corner: open ground to the west to run along
const WEST := PI / 2.0 # yaw facing -X

var p: CharacterBody3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0


func _ready() -> void:
	ChurchyardMap.build(self)
	yard = Churchyard.new()
	add_child(yard)
	yard.outcomes[GRAVE] = Churchyard.OUT_CREATURE
	p = Player.new()
	p.setup(1, Color.WHITE)
	p.position = yard.grave_position(GRAVE) + Vector3(0, 0.2, 1.5)
	p.bot_input = func(_pl): return cmd
	add_child(p)
	_run()


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func flat(a: Vector3, b: Vector3) -> float:
	return Vector2(a.x - b.x, a.z - b.z).length()


func _run() -> void:
	await ticks(10)
	yard.depths[GRAVE] = 1.0 # the dig is t6's job
	yard._apply(GRAVE)
	cmd.use = true
	for i in 150:
		await ticks(1)
		if yard.pry[GRAVE] >= 1.0:
			break
	cmd.use = false
	var c: Node3D = yard.creatures.get(GRAVE)
	check(c != null, "pried the lid: a creature climbs out")
	if c == null:
		return _done()
	var home: Vector3 = c.global_position

	# 1. Jog away west: it chases, but can't keep up, and gives up.
	cmd.yaw = WEST
	cmd.mz = 1.0
	cmd.sprint = true
	var hunted := false
	var max_travel := 0.0
	var gave_up := false
	for i in 20 * 60:
		await ticks(1)
		hunted = hunted or c.state == Creature.HUNT
		max_travel = maxf(max_travel, flat(c.global_position, home))
		if c.state == Creature.GIVE_UP:
			gave_up = true
			break
	cmd.mz = 0.0
	cmd.sprint = false
	check(hunted and max_travel > 4.0, "it rose and gave chase (%.1f m from its grave)" % max_travel)
	check(gave_up, "jogging, you outran it: it lost interest")
	check(not p.downed, "...and never caught you")
	var lead := p.global_position
	print("  (you %.0f m from the grave)" % flat(lead, home))

	# 2. It trudges home and lurks.
	for i in 20 * 60:
		await ticks(1)
		if c.state == Creature.IDLE:
			break
	check(c.state == Creature.IDLE and flat(c.global_position, home) < 1.0, "it went back to its grave")

	# 3. Walk back up to it: it wakes, and at a walk you can't get away.
	cmd.yaw = -WEST
	cmd.mz = 1.0
	cmd.sprint = true
	for i in 20 * 60:
		await ticks(1)
		if flat(p.global_position, c.global_position) < 7.0:
			break
	cmd.mz = 0.0
	cmd.sprint = false
	var woke := false
	for i in 10 * 60:
		await ticks(1)
		if c.state == Creature.HUNT:
			woke = true
			break
	check(woke, "came within %.0f m of it: it set off again" % Creature.WAKE_RANGE)
	cmd.yaw = WEST
	cmd.mz = 1.0 # walking, not jogging
	for i in 12 * 60:
		await ticks(1)
		if p.downed:
			break
	cmd.mz = 0.0
	check(p.downed and p.down_reason == Creature.KNOCK_REASON, "walking, it caught you and knocked you flat")
	check(p.ragdoll != null, "you're a ragdoll on the ground")
	await ticks(10)
	check(c.state == Creature.SATED, "it stands over you")
	for i in 4 * 60:
		await ticks(1)
		if c.state == Creature.GIVE_UP:
			break
	check(c.state == Creature.GIVE_UP, "nobody else standing: it heads home")
	_done()


func _done() -> void:
	print("T12 PASS" if fails == 0 else "T12 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
