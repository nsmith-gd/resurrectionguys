extends Node
## Scripted check for #41: third-person capsule on the test plot, via the real main scene.
## Hosts, then sweeps the camera all round while standing beside graves and with your back
## to the wall: the camera must never end up inside a grave, headstone, wall or the ground.
## Then Esc opens the pause menu and Leave Session ends it.
##   tools/godot.sh --headless res://tests/t41_check.tscn   -> "T41 PASS" / "T41 FAIL"

const TestPlot := preload("res://scripts/world/test_plot.gd")

var fails := 0
var main: Node


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func frames(n: int) -> void:
	for i in n:
		await get_tree().physics_frame
		await get_tree().process_frame


func _ready() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	add_child(main)
	await frames(2)
	main._map = main.MapId.PLOT
	check(Net.host(24690) == OK, "hosts")
	await frames(20)
	var me: CharacterBody3D = main._local_player()
	check(me != null, "local crewman spawned")
	if me == null:
		return _done()
	check(me.global_position.distance_to(TestPlot.spawn_point(0)) < 0.2, "spawned on the test plot's first spawn point")
	check(me.display_name() == "Player 1", "name tag reads '%s'" % me.display_name())
	check(me.get_node("Visual").visible and not me.get_node("Visual/NameTag").visible, "own capsule visible, own tag hidden")
	var cam: Camera3D = main._follow
	await frames(5)
	check(cam.current, "third-person camera is the active camera")
	var behind := cam.global_position - (me.global_position + Vector3(0, 1.8, 0))
	check(behind.z > 2.5 and cam.global_position.y > 1.0, "camera sits behind and above you (%.1f m back)" % behind.z)

	# Camera sweeps. Inside test: a point query against static geometry at the camera.
	var space := me.get_world_3d().direct_space_state
	var q := PhysicsPointQueryParameters3D.new()
	q.exclude = [me.get_rid()]
	var bad := 0
	var samples := 0
	var spots := []
	for g in TestPlot.GRAVES: # beside each grave's head and foot
		spots.append(Vector3(g.x + 1.1, 0, g.y - 1.6))
		spots.append(Vector3(g.x - 1.1, 0, g.y + 1.0))
	spots.append(Vector3(4, 0, TestPlot.HALF - 0.6)) # back to the south wall
	spots.append(Vector3(TestPlot.HALF - 0.6, 0, 0)) # back to the east wall
	var min_dist := INF
	for s in spots:
		me.global_position = TestPlot.ORIGIN + s
		me.velocity = Vector3.ZERO
		await frames(3)
		for yi in 12:
			for pitch in [-1.0, -0.4, 0.0, 0.5, 0.95]:
				me.look_yaw = yi * TAU / 12.0
				me.look_pitch = pitch
				await frames(2)
				q.position = cam.global_position
				samples += 1
				min_dist = minf(min_dist, cam.global_position.distance_to(main._arm.global_position))
				if not space.intersect_point(q).is_empty() or cam.global_position.y < TestPlot.ORIGIN.y + 0.03:
					bad += 1
	check(bad == 0, "camera never inside a grave, headstone, wall or the ground (%d/%d samples bad)" % [bad, samples])
	check(min_dist < 1.5, "camera pulls in when something is behind you (closest %.2f m)" % min_dist)

	# Pause menu.
	var esc := InputEventKey.new()
	esc.physical_keycode = KEY_ESCAPE
	esc.pressed = true
	Input.parse_input_event(esc)
	await frames(3)
	check(main._pause.visible, "Esc opens the pause menu")
	var labels := []
	for b in main._pause.get_child(0).get_children():
		if b is Button:
			labels.append(b.text)
	check(labels == ["Resume", "Leave Session", "Quit"], "menu has %s" % [labels])
	main._leave_session()
	await frames(5)
	check(not Net.in_session and main._menu.visible and main._local_player() == null, "Leave Session returns to the main menu")
	_done()


func _done() -> void:
	print("T41 %s" % ("PASS" if fails == 0 else "FAIL"))
	get_tree().quit(0 if fails == 0 else 1)
