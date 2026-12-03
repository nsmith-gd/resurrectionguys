extends Node
## Scripted check for #44: Net Test end to end. Opens the main scene, starts Net Test
## (a background host whose crewman wanders + this process joining through the lag
## simulator), dials in the director's check (200 ms, 20 ms jitter, 5% loss), then
## measures what the overlay reports and how the wandering crewman is drawn.
##   tools/godot.sh --headless res://tests/t44_check.tscn   -> "T44 PASS" / "T44 FAIL"

var fails := 0
var main: Node


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func _ready() -> void:
	get_tree().create_timer(60.0).timeout.connect(func():
		print("T44 FAIL (timed out)")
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
	check(Net.in_session and not multiplayer.is_server(), "Net Test joins its background host as a client")
	check(Net.lag_peer() != null, "the connection runs through the lag simulator")
	if fails > 0:
		_finish(1)
		return
	var ov: Node = Net.overlay
	check(ov._tune.visible, "the F4 tuning panel opens with Net Test")

	# Clean line first, then the director's check.
	await get_tree().create_timer(2.0).timeout
	var clean_rtt: float = ov.rtt_ms(1)
	ov.set_lag(200, 20, 5)
	await get_tree().create_timer(1.5).timeout
	ov._reset_stats()
	var remote: Node3D = null
	var path := 0.0
	var stalls := 0
	var frames := 0
	var last := Vector3.INF
	t = 0.0
	while t < 10.0:
		await get_tree().process_frame
		t += get_process_delta_time()
		for p in main.get_node("Players").get_children():
			if not p.is_local():
				remote = p
		if remote:
			var d: Vector3 = remote.smoothed_position()
			if last != Vector3.INF:
				path += d.distance_to(last)
				frames += 1
				if d.distance_to(last) < 0.0005:
					stalls += 1
			last = d
	var s: Dictionary = ov.stats()
	print("  info clean rtt %.0f ms | at 200 ms/5%%: rtt %.0f ms, loss %.1f%%, corrections %d, ghost gap avg %.2f max %.2f m, remote path %.1f m, stalled frames %d/%d"
		% [clean_rtt, s.rtt_host, s.loss_host, s.corrections, s.gap.x, s.gap.y, path, stalls, frames])
	check(s.role == "Client" and s.state == "Connected" and s.players == 2, "overlay: Client, Connected, 2 players")
	check(s.rtt_host > clean_rtt + 150.0 and s.rtt_host < clean_rtt + 280.0, "ping reflects the added 200 ms (%.0f ms)" % s.rtt_host)
	var lp: LagPeer = Net.lag_peer()
	check(lp.dropped_in + lp.dropped_out > 0, "packets are being dropped (%d in, %d out)" % [lp.dropped_in, lp.dropped_out])
	check(s.loss_host > 0.5 and s.loss_host < 15.0, "overlay reports loss near 5%% (%.1f%%)" % s.loss_host)
	check(remote != null and path > 5.0, "the stand-in mate keeps moving on screen (%.1f m)" % path)
	check(s.uptime > 10.0, "session uptime ticking (%.0f s)" % s.uptime)
	# The ghost exists when toggled and sits on the body's latest host position.
	ov.set_ghosts(true)
	await get_tree().process_frame
	await get_tree().process_frame
	var g: Node3D = remote.get_node_or_null("NetGhost") if remote else null
	check(g != null and g.visible, "ghost capsule shown for the remote crewman")
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--shots="): # captures: overlay + panel + ghost, then panel closed
			var dir := arg.trim_prefix("--shots=")
			ov.overlay_visible = true
			ov._layer_panel.visible = true
			for i in 3:
				await get_tree().create_timer(0.7).timeout
				await RenderingServer.frame_post_draw
				get_viewport().get_texture().get_image().save_png("%s/net_test_%d.png" % [dir, i])
			ov.show_tuning(false)
			DirAccess.make_dir_recursive_absolute(dir + "/frames")
			for i in 30:
				await get_tree().create_timer(0.1).timeout
				await RenderingServer.frame_post_draw
				get_viewport().get_texture().get_image().save_png("%s/frames/f%02d.png" % [dir, i])
			await get_tree().create_timer(0.5).timeout
			await RenderingServer.frame_post_draw
			get_viewport().get_texture().get_image().save_png("%s/net_overlay_ghost.png" % dir)
	print("T44 PASS" if fails == 0 else "T44 FAIL (%d)" % fails)
	_finish(0 if fails == 0 else 1)


func _finish(code: int) -> void:
	if main:
		main._stop_net_test_host()
	Net.leave()
	get_tree().quit(code)
