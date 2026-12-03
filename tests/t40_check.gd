extends Node3D
## Scripted check for #40: the greybox test plot. Six crew spawn on its six spawn points
## without touching, a grave box blocks you, you can jump onto one, and the wall holds.
##   tools/godot.sh --headless res://tests/t40_check.tscn   -> "T40 PASS" / "T40 FAIL"

const Player := preload("res://scripts/game/player.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const TestPlot := preload("res://scripts/world/test_plot.gd")

var fails := 0
var crew: Array = []
var cmds: Array = []


func _ready() -> void:
	TestPlot.build(self)
	_run()


func make(slot: int, pos: Vector3) -> CharacterBody3D:
	var p := Player.new()
	p.setup(1, Color.WHITE) # peer 1 = the local host, so it samples its bot input
	p.position = pos
	var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false}
	p.bot_input = func(_pl): return cmd
	add_child(p)
	crew.append(p)
	cmds.append(cmd)
	return p


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func local(p: Node3D) -> Vector3:
	return p.global_position - TestPlot.ORIGIN


func _run() -> void:
	# 1. Six crew on the six spawn points: all land, none overlap.
	for i in 6:
		make(i, TestPlot.spawn_point(i))
	await ticks(60)
	var min_d := INF
	var all_grounded := true
	for i in 6:
		all_grounded = all_grounded and crew[i].grounded
		for j in range(i + 1, 6):
			min_d = minf(min_d, Vector2(crew[i].position.x, crew[i].position.z).distance_to(Vector2(crew[j].position.x, crew[j].position.z)))
	check(all_grounded, "all six land on the ground")
	check(min_d >= CrewMotor.RADIUS * 2.0 + 0.5, "spawns spaced apart (closest pair %.2f m)" % min_d)
	check(TestPlot.spawn_point(6) == TestPlot.spawn_point(0), "slots wrap after six")
	for p in crew:
		p.free()
	crew.clear()
	cmds.clear()

	# 2. Walk north into the middle front grave: it blocks.
	var g: Vector2 = TestPlot.GRAVES[4]
	var south_end := g.y + TestPlot.GRAVE_SIZE.z / 2.0
	var p := make(0, TestPlot.ORIGIN + Vector3(g.x, 0, south_end + 3.0))
	await ticks(20)
	cmds[0].mz = 1.0
	await ticks(150)
	var l := local(p)
	check(l.z >= south_end + CrewMotor.RADIUS - 0.05 and l.y < 0.1,
		"grave box blocks you (stopped at z %.2f, grave end %.2f)" % [l.z, south_end])

	# 3. Jump while pushing forward: you end up standing on top of it.
	cmds[0].jumps += 1
	await ticks(40)
	l = local(p)
	check(p.grounded and absf(l.y - TestPlot.GRAVE_SIZE.y) < 0.06,
		"jumped onto the grave (feet at %.2f m)" % l.y)
	cmds[0].mz = 0.0

	# 4. Sprint-jump at the wall for 6 s: never over it.
	p.free()
	crew.clear()
	cmds.clear()
	p = make(0, TestPlot.ORIGIN + Vector3(10, 0, 14))
	await ticks(20)
	cmds[0].yaw = PI # face +Z (south wall)
	cmds[0].mz = 1.0
	cmds[0].sprint = true
	for k in 12:
		cmds[0].jumps += 1
		await ticks(30)
	l = local(p)
	check(l.z < TestPlot.HALF and l.y < 0.6, "the wall holds (z %.2f, y %.2f)" % [l.z, l.y])

	print("T40 %s" % ("PASS" if fails == 0 else "FAIL"))
	get_tree().quit(0 if fails == 0 else 1)
