extends Node
## Scripted check for #43: replicated movement under lag. Opens the main scene and starts
## Net Test (a background host whose crewman runs circles and hops, joined through the lag
## simulator). This process's own crewman also runs circles and hops (predicted). At 50 ms
## and at 150 ms added latency (+20 ms jitter, 2% loss) it watches both capsules as drawn:
##   - no visible snaps (drawn capsule jumping further in one frame than it can run),
##   - no stalls (the mate standing still on screen while really running),
##   - your own crewman's prediction errors stay small and are blended out,
##   - the mate's jumps show (takeoff, arc, landing) on your screen;
##   - at 150 ms you run at a raised grave (0.5 m) and jump onto it: no snap, and you end up
##     standing on top, where the host has you too.
##   tools/godot.sh --headless res://tests/t43_check.tscn   -> "T43 PASS" / "T43 FAIL"
## Captures (not in check.sh): xvfb-run tools/godot.sh res://tests/t43_check.tscn -- --frames=DIR
## saves ~6 s of the 150 ms run as PNG frames.

const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const TestPlot := preload("res://scripts/world/test_plot.gd")

var fails := 0
var main: Node
var frames_dir := ""


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--frames="):
			frames_dir = a.trim_prefix("--frames=")
			DirAccess.make_dir_recursive_absolute(frames_dir)
	get_tree().create_timer(120.0).timeout.connect(func():
		print("T43 FAIL (timed out)")
		_finish(1))
	main = load("res://scenes/main.tscn").instantiate()
	get_tree().root.add_child.call_deferred(main)
	await get_tree().process_frame
	await get_tree().process_frame
	get_tree().current_scene = main
	main.start_net_test()
	var t := 0.0
	while not Net.in_session and t < 15.0:
		await get_tree().create_timer(0.25).timeout
		t += 0.25
	check(Net.in_session and not multiplayer.is_server(), "joined the background host as a client")
	if fails > 0:
		_finish(1)
		return
	var me: Node3D = null
	while me == null:
		await get_tree().process_frame
		me = main._local_player()
	me.bot_input = main._wander_drive # run circles and hop, like the mate
	var ov: Node = Net.overlay
	for lag in [50.0, 150.0]:
		ov.set_lag(lag, 20.0, 2.0)
		await get_tree().create_timer(2.0).timeout # settle
		await _measure(me, lag)
	await _grave_jump(me)
	print("T43 PASS" if fails == 0 else "T43 FAIL (%d)" % fails)
	_finish(0 if fails == 0 else 1)


func _measure(me: Node3D, lag: float) -> void:
	var mate: Node3D = null
	for p in main.get_node("Players").get_children():
		if not p.is_local():
			mate = p
	me.corrections = 0
	me.max_correction = 0.0
	var max_v := CrewMotor.SPRINT_SPEED * 1.6 + 2.0 # m/s; a drawn step faster than this is a snap
	var snaps := {"me": 0, "mate": 0}
	var stalls := 0
	var frames := 0
	var mate_path := 0.0
	var mate_top := -INF
	var mate_floor := INF
	var last := {}
	var t := 0.0
	var shot_t := 0.0
	var shot_n := 0
	while t < 8.0:
		await get_tree().process_frame
		var dt := get_process_delta_time()
		t += dt
		frames += 1
		if frames_dir != "" and mate != null: # captures: look at the mate, no panels
			Net.overlay.show_tuning(false)
			Net.overlay.set_ghosts(false)
			Net.overlay._layer_panel.visible = false
			var to: Vector3 = mate.smoothed_position() - me.smoothed_position()
			me.look_yaw = atan2(-to.x, -to.z)
			me.look_pitch = -0.12
		if frames_dir != "" and lag > 100.0 and t > 1.0 and t - shot_t >= 1.0 / 15.0:
			shot_t = t
			get_viewport().get_texture().get_image().save_png("%s/f%03d.png" % [frames_dir, shot_n])
			shot_n += 1
		for who in ["me", "mate"]:
			var p: Node3D = me if who == "me" else mate
			if p == null or not is_instance_valid(p):
				continue
			var d: Vector3 = p.smoothed_position()
			if last.has(who):
				var step: float = d.distance_to(last[who])
				if step > max_v * maxf(dt, 1.0 / 240.0) + 0.05:
					snaps[who] += 1
				if who == "mate":
					mate_path += step
					if step < 1e-5 and p.velocity.length() > 1.0 and dt > 1.0 / 400.0:
						stalls += 1
					mate_top = maxf(mate_top, d.y)
					mate_floor = minf(mate_floor, d.y)
			last[who] = d
	var s: Dictionary = Net.overlay.stats()
	print("  info %d ms: rtt %.0f ms | you: snaps %d, corrections %d (>10 cm), worst prediction error %.2f m, host guessed %d | mate: snaps %d, stalled frames %d/%d, path %.1f m, jump height %.2f m, ghost gap avg %.2f m"
		% [lag, s.rtt_host, snaps.me, me.corrections, me.max_correction, me.guesses, snaps.mate, stalls, frames, mate_path, mate_top - mate_floor, s.gap.x])
	check(snaps.me == 0, "%d ms: your crewman never snaps on screen" % lag)
	check(me.max_correction < 1.0, "%d ms: your prediction stays close to the host (worst %.2f m)" % [lag, me.max_correction])
	check(mate != null and snaps.mate == 0, "%d ms: the mate never snaps on screen" % lag)
	check(stalls <= frames / 50, "%d ms: the mate doesn't freeze while running (%d/%d frames)" % [lag, stalls, frames])
	check(mate_path > 15.0, "%d ms: the mate keeps running on screen (%.1f m)" % [lag, mate_path])
	check(mate_top - mate_floor > 0.6, "%d ms: the mate's jumps show (%.2f m)" % [lag, mate_top - mate_floor])


## Run at grave 4 (the middle of the south row) from the south, jump near its foot, land on
## top and stand there.
func _grave_jump(me: Node3D) -> void:
	var g: Vector2 = TestPlot.GRAVES[4]
	var top := TestPlot.ORIGIN + Vector3(g.x, TestPlot.GRAVE_SIZE.y, g.y)
	var foot := top + Vector3(0, 0, TestPlot.GRAVE_SIZE.z / 2.0 + 2.5)
	var edge_z := top.z + TestPlot.GRAVE_SIZE.z / 2.0 # the grave's south edge
	var state := {"jumps": 0, "at_foot": false, "jumped": false}
	me.bot_input = func(p: Node3D) -> Dictionary:
		if not state.at_foot and Vector2(p.position.x - foot.x, p.position.z - foot.z).length() < 0.3:
			state.at_foot = true
		var goal: Vector3 = top if state.at_foot else foot
		if state.at_foot and not state.jumped and p.position.z < edge_z + 1.2:
			state.jumped = true
			state.jumps += 1
		var to := Vector3(goal.x - p.position.x, 0, goal.z - p.position.z)
		var dir := to.normalized() * clampf(to.length() * 2.0, 0.0, 1.0)
		return {"yaw": 0.0, "mx": dir.x, "mz": -dir.z, "sprint": false, "jumps": state.jumps, "dig": false, "use": false}
	var snaps := 0
	var last: Vector3 = me.smoothed_position()
	var top_y := -INF
	var t := 0.0
	while t < 9.0:
		await get_tree().process_frame
		var dt := get_process_delta_time()
		t += dt
		var d: Vector3 = me.smoothed_position()
		if d.distance_to(last) > (CrewMotor.SPRINT_SPEED * 1.6 + 2.0) * maxf(dt, 1.0 / 240.0) + 0.05:
			snaps += 1
		last = d
		top_y = maxf(top_y, d.y)
	var on_top: bool = absf(me.position.y - top.y) < 0.08 and Vector2(me.position.x - top.x, me.position.z - top.z).length() < 1.0
	print("  info grave jump at 150 ms: standing at %s (grave top y %.2f), highest drawn %.2f, snaps %d, worst prediction error %.2f m"
		% [me.position.snapped(Vector3.ONE * 0.01), top.y, top_y, snaps, me.max_correction])
	check(on_top, "150 ms: you jump onto the raised grave and stand on top")
	check(snaps == 0, "150 ms: no snap on the way up or on landing")


func _finish(code: int) -> void:
	if main:
		main._stop_net_test_host()
	Net.leave()
	get_tree().quit(code)
