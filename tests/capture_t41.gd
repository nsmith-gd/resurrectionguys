extends Node
## Capture run for #41 (not part of check.sh): hosts the test plot, adds a second crewman,
## jogs to a grave, jumps onto it and turns round. Saves numbered PNGs.
##   xvfb-run tools/godot.sh --resolution 960x540 res://tests/capture_t41.tscn -- --out=/tmp/frames

const TestPlot := preload("res://scripts/world/test_plot.gd")

var out := "/tmp/t41_frames"
var n := 0


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out = a.trim_prefix("--out=")
	DirAccess.make_dir_recursive_absolute(out)
	var main: Node = load("res://scenes/main.tscn").instantiate()
	add_child(main)
	await get_tree().process_frame
	main._map = main.MapId.PLOT
	Net.host(24691)
	for i in 10:
		await get_tree().physics_frame
	main._host_spawn(2) # a stand-in mate on spawn point 2, to show colours and name tags
	var me: CharacterBody3D = main._local_player()
	var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0}
	me.bot_input = func(_p): return cmd
	me.look_pitch = -0.25
	var mate: Node3D = main._players.get_node("Player_2")
	mate.global_position = TestPlot.ORIGIN + Vector3(2.5, 0, 6)
	me.global_position = TestPlot.ORIGIN + Vector3(0, 0, 8.5) # lined up with the middle front grave
	await _shoot(15)
	cmd.mz = 1.0
	cmd.sprint = true
	await _shoot(34)
	cmd.jumps += 1
	await _shoot(30)
	cmd.mz = 0.0
	cmd.sprint = false
	await _shoot(10)
	for i in 40: # turn round on top of the grave to find your mate
		me.look_yaw += PI / 40.0
		cmd.yaw = me.look_yaw
		await _shoot(1)
	await _shoot(15)
	get_tree().quit(0)


func _shoot(frames: int) -> void:
	for i in frames:
		await get_tree().physics_frame
		await RenderingServer.frame_post_draw
		if i % 2 == 0:
			get_viewport().get_texture().get_image().save_png("%s/%04d.png" % [out, n])
			n += 1
