extends Node
## Captures for #23 (not a check): plays the first night in the real game scene, jumping the
## host state between steps, and saves one screenshot per prompt to .ballast/media/t23/.
##   xvfb-run tools/godot.sh res://tests/t23_capture.tscn

const OUT := "res://.ballast/media/t23/"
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

	look_at_point(boss)
	await shot("1-walk-to-the-boss-grave.png", 1.5)

	await place(boss + Vector3(0, 0, 1.5), boss + Vector3(0, 0, -0.5), 0.5)
	yard.depths[0] = 0.4
	yard._apply(0)
	await shot("2-dig.png", 1.0)

	yard.depths[0] = 1.0
	yard._apply(0)
	await shot("3-pry-the-lid.png", 1.0)

	yard.pry[0] = 1.0
	yard._apply_lid(0, true)
	await get_tree().create_timer(1.5).timeout
	await shot("4-grab-the-body.png", 0.5)

	# Haul: hold E and walk toward the wagon; an overhead camera shows the body trailing.
	var w := Vector3(6.5, 0, 63)
	cmd.use = true
	var cam := Camera3D.new()
	add_child(cam)
	for i in 50:
		var d := Vector2(w.x - 1.0 - me.global_position.x, w.z - 2.0 - me.global_position.z)
		cmd.yaw = atan2(-d.x, -d.y)
		me.look_yaw = cmd.yaw
		cmd.mz = 1.0
		await get_tree().physics_frame
	cam.look_at_from_position(me.global_position + Vector3(-4.5, 4.0, -2.5), me.global_position + Vector3(0, 0.3, -0.8))
	cam.make_current()
	main._view_cam = cam
	await shot("5-drag-it-to-the-wagon.png", 0.3)
	main._view_cam = null
	for i in 600:
		var d := Vector2(w.x - 1.0 - me.global_position.x, w.z - 2.0 - me.global_position.z)
		if yard.banked_count() > 0 or d.length() < 0.3:
			break
		cmd.yaw = atan2(-d.x, -d.y)
		me.look_yaw = cmd.yaw
		await get_tree().physics_frame
	cmd.mz = 0.0
	cmd.use = false
	await get_tree().create_timer(0.5).timeout # let the HUD catch up before borrowing the camera
	cam.look_at_from_position(w + Vector3(-3.5, 4.2, -4.5), w + Vector3(0.3, 0.9, 0))
	main._view_cam = cam
	await shot("6-banked.png", 1.0)
	print("T23 CAPTURE done, banked=%d" % yard.banked_count())
	get_tree().quit(0)


func look_at_point(p: Vector3) -> void:
	var e: Vector3 = me.eye_position()
	var d := p - e
	me.look_yaw = atan2(-d.x, -d.z)
	me.look_pitch = atan2(d.y, Vector2(d.x, d.z).length())
	cmd.yaw = me.look_yaw
	cmd.pitch = me.look_pitch


func place(at: Vector3, look: Vector3, settle: float) -> void:
	me.global_position = at
	me.velocity = Vector3.ZERO
	await get_tree().create_timer(settle).timeout
	look_at_point(look)


func shot(name: String, wait: float) -> void:
	await get_tree().create_timer(wait).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name + "  goal: " + main._goal.text.replace("\n", " / "))
