extends Node3D
## Scripted check for #23, the first night: only the boss's grave can be dug at first; dig it,
## pry the lid, hold E on the body and walk it to the wagon by the gate; it banks (count 1) and
## the other graves open up. Runs as the host on the real churchyard map, input commands only.
##   tools/godot.sh --headless res://tests/t23_check.tscn   -> "T23 PASS" / "T23 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")

var p: CharacterBody3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0


func _ready() -> void:
	ChurchyardMap.build(self)
	yard = Churchyard.new()
	add_child(yard)
	yard.first_night = true
	yard.dig_seconds = 6.0 # the dig itself is t6's job
	p = Player.new()
	p.setup(1, Color.WHITE)
	p.position = ChurchyardMap.SPAWN + Vector3(0, 0.2, 0)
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


## Walk (facing the way we go) until within `near` m of `to`, or give up after `max_s`.
func walk_to(to: Vector3, near: float, max_s := 30.0) -> bool:
	for i in int(max_s * 60):
		var d := Vector2(to.x - p.global_position.x, to.z - p.global_position.z)
		if d.length() <= near:
			cmd.mz = 0.0
			return true
		cmd.yaw = atan2(-d.x, -d.y)
		cmd.mz = 1.0
		await ticks(1)
	cmd.mz = 0.0
	return false


func _run() -> void:
	await ticks(20)
	var boss := Churchyard.BOSS_GRAVE
	check(await walk_to(yard.grave_position(1) + Vector3(0, 0, 1.4), 0.3), "walked to a grave that isn't the boss's")
	cmd.dig = true
	await ticks(120)
	cmd.dig = false
	check(yard.depths[1] == 0.0, "first night: the other graves can't be dug yet")

	check(await walk_to(yard.grave_position(boss) + Vector3(0, 0, 1.4), 0.3), "walked to the boss's grave")
	cmd.dig = true
	for i in 900:
		await ticks(1)
		if yard.depths[boss] >= 1.0:
			break
	cmd.dig = false
	check(yard.depths[boss] >= 1.0, "dug the boss's grave down to the coffin")
	cmd.use = true
	for i in 200:
		await ticks(1)
		if yard.bodies.has(boss):
			break
	cmd.use = false
	check(yard.bodies.has(boss), "pried the lid: a body lies in the coffin")
	await ticks(60)

	check(yard.body_near(p.global_position) == boss, "the body is within grab reach from the foot of the grave")
	cmd.use = true
	await ticks(10)
	check(p.dragging, "holding E grabs the body")
	var w := ChurchyardMap.WAGON
	var start: Vector3 = yard.body_position(boss)
	var arrived := await walk_to(w + Vector3(-1.0, 0, -2.0), 0.4, 40.0) # up to the wagon's side, coming from the graves
	print("  (arrived=%s player %s body %s dragging %s)" % [arrived, p.global_position, yard.body_position(boss), p.dragging])
	for i in 120:
		if yard.banked_count() > 0:
			break
		await ticks(1)
	cmd.use = false
	check(start.distance_to(w) > 8.0, "the haul was a real walk (%.1f m)" % start.distance_to(w))
	check(yard.banked_count() == 1, "the body reached the wagon and was banked (banked %d)" % yard.banked_count())
	check(not yard.bodies.has(boss), "the banked body is in the wagon, not lying about")
	check(yard.may_dig(1), "with one body banked, the other graves open up")
	cmd.use = true
	await ticks(10)
	check(not p.dragging, "nothing left to grab")
	cmd.use = false

	print("T23 PASS" if fails == 0 else "T23 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
