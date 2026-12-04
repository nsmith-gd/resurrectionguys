extends Node
## Captures for #71 (not a check): the real game, solo. Open the boss's grave, hold E on the body
## and walk off with it: shots from first person and from a side camera, plus frames for a clip.
##   xvfb-run -a -s "-screen 0 1280x720x24" tools/godot.sh --resolution 1280x720 res://tests/t71_capture.tscn

const OUT := "res://.ballast/media/t71/"
var main: Node
var me: Node3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "pitch": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}


func _ready() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	add_child(main)
	await get_tree().create_timer(1.0).timeout
	main._play_solo()
	await get_tree().create_timer(2.0).timeout
	me = main._local_player()
	yard = main._yard
	me.bot_input = func(_p): return cmd
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	var boss: Vector3 = yard.grave_position(0)
	me.global_position = boss + Vector3(0, 0.1, 1.5)
	me.velocity = Vector3.ZERO
	yard.depths[0] = 1.0
	yard._apply(0)
	yard.pry[0] = 1.0
	yard._apply_lid(0, true)
	await get_tree().create_timer(1.5).timeout
	cmd.use = true
	set_yaw(0.0, -0.25)
	await get_tree().create_timer(1.2).timeout # lift it out
	# Walk north (away from the wagon) with it, first person.
	cmd.mz = 1.0
	await get_tree().create_timer(1.0).timeout
	await shot("1-first-person-carrying.png")
	var cam := Camera3D.new()
	add_child(cam)
	cam.fov = 55
	main._view_cam = cam
	cam.make_current()
	# Clip: side camera following, weave left/right then stop dead.
	var t := 0.0
	for f in 48:
		set_yaw(sin(t * 1.6) * 0.8, -0.25)
		cmd.mz = 1.0 if f < 36 else 0.0
		var p: Vector3 = me.global_position
		if f % 6 == 0:
			print("  f%d me %s downed %s dragging %s" % [f, p, me.downed, me.dragging])
		cam.look_at_from_position(p + Vector3(3.6, 1.7, 0.6), p + Vector3(0, 0.9, -0.6))
		await get_tree().create_timer(1.0 / 12.0).timeout
		t += 1.0 / 12.0
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + "clip/f%03d.png" % f))
	await shot("2-side-view-carrying.png")
	# Haul it to the wagon and bank it.
	main._view_cam = null
	var w := Vector3(6.5, 0, 63)
	for i in 900:
		var d := Vector2(w.x - 1.0 - me.global_position.x, w.z - 2.0 - me.global_position.z)
		if yard.banked_count() > 0 or d.length() < 0.3:
			break
		set_yaw(atan2(-d.x, -d.y), -0.2)
		cmd.mz = 1.0
		if i == 400:
			var p: Vector3 = me.global_position
			cam.look_at_from_position(p + Vector3(-3.0, 2.2, 2.5), p + Vector3(0, 0.8, -0.5))
			main._view_cam = cam
			await shot("3-carrying-to-the-wagon.png")
			main._view_cam = null
		await get_tree().physics_frame
	cmd.mz = 0.0
	cmd.use = false
	await get_tree().create_timer(0.5).timeout
	cam.look_at_from_position(w + Vector3(-3.5, 4.2, -4.5), w + Vector3(0.3, 0.9, 0))
	main._view_cam = cam
	await shot("4-banked.png")
	print("T71 CAPTURE done, banked=%d" % yard.banked_count())
	get_tree().quit(0)


func set_yaw(y: float, pitch: float) -> void:
	me.look_yaw = y
	me.look_pitch = pitch
	cmd.yaw = y
	cmd.pitch = pitch


func shot(name: String) -> void:
	await get_tree().create_timer(0.1).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name + "  goal: " + main._goal.text.replace("\n", " / "))
