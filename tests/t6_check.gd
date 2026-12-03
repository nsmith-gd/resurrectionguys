extends Node3D
## Scripted check for #6: hold to dig. One digger takes ~40 s from untouched to the
## coffin, the grave fill drops in visible steps, the coffin shows at the end; two
## diggers on one grave are clearly faster. Runs as the host at 4x time scale.
##   tools/godot.sh --headless res://tests/t6_check.tscn   -> "T6 PASS" / "T6 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")

var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "pitch": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0
var steps_heard := 0


func _ready() -> void:
	Engine.time_scale = 4.0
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
	yard.dig_step.connect(func(_g, _s): steps_heard += 1)
	_run()


func spawn(id: int, at: Vector3) -> CharacterBody3D:
	var p := Player.new()
	p.setup(id, Color.WHITE)
	p.position = at
	if id == 1:
		p.bot_input = func(_pl): return cmd
	add_child(p)
	return p


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


## Dig grave g until the coffin shows; returns simulated seconds spent digging.
func dig(g: int, mate: CharacterBody3D) -> float:
	await get_tree().create_timer(0.5).timeout # settle on the ground
	var seq := 1000
	var t := 0.0
	var heights := {}
	cmd.dig = true
	while yard.depths[g] < 1.0 and t < 90.0:
		if mate:
			seq += 1
			var c := cmd.duplicate()
			c.seq = seq
			mate.submit_command(c)
		await get_tree().physics_frame
		t += get_physics_process_delta_time()
		var mound: Node3D = yard.get_child(g).get_node("Mound")
		heights[snappedf(mound.scale.y, 0.001)] = true
	cmd.dig = false
	if mate == null:
		check(heights.size() >= 8, "fill drops in visible steps (%d heights seen)" % heights.size())
	return t


func _run() -> void:
	var a := 7
	var me := spawn(1, yard.grave_position(a) + Vector3(0, 0.2, 1.4))
	var solo := await dig(a, null)
	check(solo > 37.0 and solo < 43.0, "one digger reaches the coffin in about 40 s (%.1f s)" % solo)
	var g: Node3D = yard.get_child(a)
	check(g.get_node("Coffin").visible and g.get_node("Lid").visible and not g.get_node("Mound").visible,
			"the coffin is exposed")
	check(steps_heard == 8, "8 shovel-load steps signalled (%d)" % steps_heard)
	check(yard.grave_near(me.global_position, Player.DIG_REACH) == -1, "no dig prompt once dug")

	var b := 12
	me.position = yard.grave_position(b) + Vector3(0, 0.2, 1.4)
	var mate := spawn(2, yard.grave_position(b) + Vector3(0.8, 0.2, 1.2))
	check(yard.grave_near(me.position, Player.DIG_REACH) == b, "dig prompt at an undug grave")
	var duo := await dig(b, mate)
	check(duo > 20.0 and duo < 29.0, "two diggers are faster (%.1f s)" % duo)

	print("T6 PASS" if fails == 0 else "T6 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
