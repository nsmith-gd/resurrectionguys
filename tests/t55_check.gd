extends Node
## Scripted check for #55, the look-dev night plot: walk into the open grave, stand on its floor
## with head and shoulders above the rim, jump at the grave side to climb out; the wagon is
## about 4 m of open ground from the grave's foot. Drives the player with input actions.
##   tools/godot.sh --headless res://tests/t55_check.tscn   -> "T55 PASS" / "T55 FAIL"

var plot: Node3D
var p: FirstPersonPlayer
var fails := 0


func _ready() -> void:
	plot = load("res://scenes/lookdev_plot.tscn").instantiate()
	add_child(plot)
	p = plot.player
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
	check(p.is_on_floor() and absf(p.global_position.y) < 0.05, "spawned standing on the plot")
	for n in ["Grave", "DirtPile", "Shovel", "Lantern", "Wall", "Wagon", "Headstones"]:
		check(plot.has_node(n), "has the " + n)
	# #88: each stone and mound is a collider plus a separately drawn shaped mesh, so count the solid props.
	var solids := plot.get_node("Headstones").get_children().filter(func(c): return c is StaticBody3D)
	check(solids.size() == 7, "four headstones (+3 filled graves)")

	# Walk in from the foot of the grave (south), heading north.
	p.global_position = Vector3(0, 0.05, 2.0)
	p.set_look(0.0, 0.0)
	Input.action_press("move_forward")
	await ticks(50)
	Input.action_release("move_forward")
	await ticks(40)
	var y := p.global_position.y
	check(p.is_on_floor() and absf(y + 1.45) < 0.05, "walked into the grave and stand on its floor (y=%.2f)" % y)
	var head := y + FirstPersonPlayer.HEIGHT
	check(head > 0.25 and head < 0.45 and y + FirstPersonPlayer.EYE_HEIGHT > 0.1,
		"head and shoulders above the rim (head top %.2f m, eyes %.2f m above it)" % [head, y + FirstPersonPlayer.EYE_HEIGHT])

	# A plain jump doesn't clear 1.45 m...
	p.global_position = Vector3(0, -1.45, 0.4) # mid-grave (the lantern post stands at the head end)
	await ticks(5)
	p.set_look(PI * 0.5, 0.0) # face the west side wall
	p.mantle_max = 0.0       # (mantling off for this part)
	Input.action_press("jump")
	await ticks(1)
	Input.action_release("jump")
	await ticks(60)
	check(p.global_position.y < -1.3, "a plain jump doesn't get you out (y=%.2f)" % p.global_position.y)
	# ...but jumping at the side pulls you up and out.
	p.mantle_max = 1.65
	Input.action_press("jump")
	await ticks(1)
	Input.action_release("jump")
	await ticks(60)
	var out := p.global_position
	check(out.y > -0.05 and out.y < 0.2 and absf(out.x) > 0.45, "jumped at the side and climbed out onto the turf (%.2f, %.2f)" % [out.x, out.y])

	var w: Vector3 = plot.wagon_centre()
	var gap: float = (w.z - 3.4 * 0.5) - 1.9 * 0.5
	check(absf(gap - 4.0) < 0.05, "wagon is %.1f m of open ground from the grave's foot" % gap)
	print("T55 PASS" if fails == 0 else "T55 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
