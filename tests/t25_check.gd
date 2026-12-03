extends Node3D
## Scripted check for #25: dig a grave down to the coffin, hold E to pry (with a release
## partway, which must pause, not reset), then the lid flips off and a body lies inside.
## Runs as the host (single player). Drives the player with input commands only.
##   tools/godot.sh --headless res://tests/t25_check.tscn   -> "T25 PASS" / "T25 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")

const GRAVE := 7

var p: CharacterBody3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0


func _ready() -> void:
	var ground := StaticBody3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(120, 0.2, 120)
	col.shape = box
	col.position.y = -0.1
	ground.add_child(col)
	add_child(ground)
	yard = Churchyard.new()
	add_child(yard)
	yard.outcomes[GRAVE] = Churchyard.OUT_BODY # this check is about the body; t7 covers the other outcomes
	yard.dig_seconds = 6.0 # this check is about the lid, not the dig (see t6_check)
	p = Player.new()
	p.setup(1, Color.WHITE)
	p.position = yard.grave_position(GRAVE) + Vector3(0, 0.2, 1.4) # at the foot of the grave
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


func _run() -> void:
	await ticks(20)
	cmd.use = true
	await ticks(30)
	check(yard.pry[GRAVE] == 0.0, "E does nothing before the coffin is dug out")
	cmd.use = false

	cmd.dig = true
	for i in 900:
		await ticks(1)
		if yard.depths[GRAVE] >= 1.0:
			break
	cmd.dig = false
	check(yard.depths[GRAVE] >= 1.0, "dug down to the coffin")
	check(yard.coffin_near(p.global_position, Player.DIG_REACH) == GRAVE, "standing at the exposed coffin")

	cmd.use = true
	await ticks(45) # 0.75 s
	cmd.use = false
	var half: float = yard.pry[GRAVE]
	check(half > 0.4 and half < 0.6, "0.75 s of prying is about half way (%.2f)" % half)
	await ticks(60)
	check(is_equal_approx(yard.pry[GRAVE], half), "letting go pauses progress (%.2f)" % yard.pry[GRAVE])
	check(not yard.bodies.has(GRAVE), "lid still on")

	cmd.use = true
	var t := 0
	while yard.pry[GRAVE] < 1.0 and t < 120:
		await ticks(1)
		t += 1
	cmd.use = false
	var total := 45 + t
	check(total >= 85 and total <= 95, "about 1.5 s of prying in total (%.2f s)" % (total / 60.0))
	check(yard.bodies.has(GRAVE), "a body lies in the coffin")
	await ticks(40)
	var hinge: Node3D = yard.get_child(GRAVE).get_node("Lid")
	check(hinge.rotation.z > deg_to_rad(150), "lid flipped off (%.0f deg)" % rad_to_deg(hinge.rotation.z))
	check(yard.coffin_near(p.global_position, Player.DIG_REACH) == -1, "no more pry prompt once open")

	await ticks(180)
	var body: Node3D = yard.bodies[GRAVE]
	var ok: bool = body.parts.size() == 6
	var lowest := INF
	for part in body.parts:
		lowest = minf(lowest, part.global_position.y)
		ok = ok and Vector2(part.global_position.x, part.global_position.z).distance_to(
			Vector2(yard.grave_position(GRAVE).x, yard.grave_position(GRAVE).z)) < 1.6
	check(ok and lowest > -0.05, "body settles in the grave, nothing through the ground (lowest part %.2f)" % lowest)

	print("T25 PASS" if fails == 0 else "T25 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
