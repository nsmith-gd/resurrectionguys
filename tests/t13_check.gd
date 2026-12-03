extends Node3D
## Scripted check for #13: a patrolling watchman's lantern cone catches (downs) a crewman
## who walks into it; behind him, or behind a headstone, you're safe. Runs as the host.
##   tools/godot.sh --headless res://tests/t13_check.tscn   -> "T13 PASS" / "T13 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Watchman := preload("res://scripts/game/watchman.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")

var p: CharacterBody3D
var w: Node3D
var cmd := {}
var fails := 0
var _extra: Array[Node] = []


func _ready() -> void:
	var ground := StaticBody3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(300, 0.2, 300)
	col.shape = box
	col.position.y = -0.1
	ground.add_child(col)
	add_child(ground)
	_run()


## A watchman walking north (-Z) from (0, 0) and a crewman standing at `at`.
func setup(at: Vector3) -> void:
	for n in [p, w]:
		if n:
			n.free()
	for n in _extra:
		n.free()
	_extra.clear()
	w = Watchman.new()
	w.waypoints.assign([Vector2(0, 0), Vector2(0, -60)])
	add_child(w)
	p = Player.new()
	p.setup(1, Color.WHITE)
	p.position = at
	cmd = {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
	p.bot_input = func(_pl): return cmd
	add_child(p)


func wall(at: Vector3, size: Vector3) -> void:
	var sb := StaticBody3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	col.shape = box
	sb.add_child(col)
	sb.position = at
	add_child(sb)
	_extra.append(sb)


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func _run() -> void:
	# Behind him: he walks away, never turns round on this leg.
	setup(Vector3(0, 0.1, 4))
	await ticks(90)
	check(not p.downed, "standing behind the watchman: not caught")

	# Off to the side, outside the cone's angle.
	setup(Vector3(7, 0.1, -3))
	await ticks(30)
	check(not p.downed, "off to the side of the lantern: not caught")

	# Beyond the light's reach, straight ahead.
	setup(Vector3(0, 0.1, -16))
	await ticks(10)
	check(not p.downed, "ahead but beyond the lantern's reach: not caught (yet)")

	# Walk into the cone: caught.
	setup(Vector3(3.0, 0.1, -14))
	await ticks(10)
	cmd.yaw = atan2(3.0, -10.0) # head for a spot just ahead of him: from (3, -14) toward (0, -4)
	cmd.mz = 1.0
	var t := 0
	while not p.downed and t < 180:
		await ticks(1)
		t += 1
	check(p.downed, "walking into the lantern cone gets you caught (%.1f s)" % (t / 60.0))
	check(p.down_reason.contains("lantern"), "caught by the watch: \"%s\"" % p.down_reason)
	await ticks(30) # (the limp body folds over where they stood)
	var at := p.global_position
	await ticks(60)
	check(Vector2(p.global_position.x - at.x, p.global_position.z - at.z).length() < 0.5,
		"a downed crewman can't walk away (moved %.2f m holding forward)" % Vector2(p.global_position.x - at.x, p.global_position.z - at.z).length())
	check(p.eye_height() < 0.5, "downed: you're lying on the ground")

	# Whole crew down (solo): everyone comes round at the wagon, briefly safe from the watch.
	cmd.mz = 0.0
	await ticks(int(Player.ALL_DOWN_WAKE * 60) + 10)
	check(not p.downed, "solo: comes round after a few seconds")
	check(p.global_position.distance_to(ChurchyardMap.SPAWN) < 4.0, "... back at the wagon by the gate (%s)" % p.global_position)
	check(not p.can_be_caught(), "... with a moment's grace before the watch can catch you again")

	# A headstone between you and the lantern hides you.
	setup(Vector3(0, 0.1, -6))
	wall(Vector3(0, 0.75, -2.5), Vector3(2.0, 1.6, 0.3)) # in front of him, before he reaches it
	await ticks(5)
	check(not p.downed, "hiding behind a headstone in the lantern's path: not caught")

	print("T13 PASS" if fails == 0 else "T13 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
