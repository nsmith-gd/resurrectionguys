extends Node
## Captures for #58 (not a check): the placeholder crew body in the over-the-shoulder view and
## from the side, standing in the grave and standing by the wagon.
##   xvfb-run -a tools/godot.sh --resolution 1280x720 res://tests/t58_capture.tscn

const OUT := "res://.ballast/media/t58/"
var plot: Node3D


func _ready() -> void:
	plot = load("res://scenes/lookdev_plot.tscn").instantiate()
	add_child(plot)
	await get_tree().create_timer(0.5).timeout
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	for c in plot.get_children():
		if c is CanvasLayer and c.name != "GreyView":
			c.visible = false
	var p: FirstPersonPlayer = plot.player
	var side := Camera3D.new()
	side.fov = 55
	add_child(side)
	var w: Vector3 = plot.wagon_centre()
	# [name, crew feet, yaw (0 = facing -Z, north), pitch, side camera pos, side look-at]
	var shots := [
		["in-the-grave", Vector3(0, -1.45, 0.2), 0.0, deg_to_rad(-22.0), Vector3(-3.4, 1.3, 1.4), Vector3(0, -0.5, 0.2)],
		["by-the-wagon", w + Vector3(-1.5, 0, -0.6), deg_to_rad(-90.0), deg_to_rad(-10.0), Vector3(-1.6, 1.3, w.z - 4.8), w + Vector3(-0.9, 0.8, 0.2)],
	]
	for s in shots:
		p.global_position = s[1]
		p.velocity = Vector3.ZERO
		p.set_look(s[2], s[3])
		await get_tree().create_timer(0.6).timeout
		plot.set_ots(true)
		await _shot("%s-over-the-shoulder.png" % s[0])
		side.look_at_from_position(s[4], s[5])
		side.make_current()
		await _shot("%s-side.png" % s[0])
	# First person at the grave edge, for comparison: no body in view.
	plot.set_ots(false)
	p.global_position = Vector3(-1.2, 0, 1.6)
	p.set_look(deg_to_rad(-30.0), deg_to_rad(-30.0))
	await _shot("first-person-at-the-grave.png")
	get_tree().quit(0)


func _shot(name: String) -> void:
	await get_tree().create_timer(0.3).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name)
