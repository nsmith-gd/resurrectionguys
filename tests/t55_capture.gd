extends Node
## Captures for #55 (not a check): a labelled top-down of the look-dev night plot and an
## in-pit view, saved to .ballast/media/t55/.
##   xvfb-run tools/godot.sh --resolution 1280x960 res://tests/t55_capture.tscn

const OUT := "res://.ballast/media/t55/"
var plot: Node3D


func _ready() -> void:
	plot = load("res://scenes/lookdev_plot.tscn").instantiate()
	add_child(plot)
	var p: FirstPersonPlayer = plot.player
	await get_tree().create_timer(0.5).timeout
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED # hides "Click to play"
	for c in plot.get_children():
		if c is CanvasLayer:
			c.visible = false # no HUD text over the look-dev shots

	# 1) Top-down, orthographic, crew standing beside the grave for scale.
	p.global_position = Vector3(-1.1, 0, 0.6)
	p.lantern.visible = false
	var cam := Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = 15.0
	add_child(cam)
	cam.look_at_from_position(Vector3(0.6, 30, 1.2), Vector3(0.6, 0, 1.2), Vector3(0, 0, -1))
	cam.make_current()
	var work := OmniLight3D.new() # a work light over the plot so the top-down reads (capture only)
	work.position = Vector3(0.6, 9, 1.2)
	work.omni_range = 16.0
	work.light_energy = 1.4
	work.add_to_group("annot")
	add_child(work)
	var env: Environment = null
	for c in plot.get_children():
		if c is WorldEnvironment:
			env = c.environment
	env.ambient_light_energy = 2.2 # readable top-down (capture only)
	env.fog_enabled = false
	var w: Vector3 = plot.wagon_centre()
	var foot := 0.95
	var wnear := w.z - 1.7
	_dim(Vector3(-0.75, 0.05, -0.95), Vector3(-0.75, 0.05, 0.95), "grave 1.9 m long", Vector3(-1.9, 0, 0))
	_label(Vector3(0, 0.1, 0.1), "1.45 m deep\n0.9 m wide", 0.0065)
	_label(Vector3(-1.1, 0.1, 1.25), "crew 1.8 m", 0.0065)
	_dim(Vector3(1.6, 0.05, foot), Vector3(1.6, 0.05, wnear), "4.0 m open ground\n(about two graves' walk)", Vector3(2.1, 0, 0))
	_label(w + Vector3(0, 0.1, 0.2), "WAGON", 0.008)
	_dim(Vector3(-5.5, 1.6, -3.6), Vector3(5.5, 1.6, -3.6), "churchyard wall 11 m", Vector3(0, 0, 0.55))
	_label(Vector3(1.85, 1.2, 0.0), "dirt pile\n+ shovel", 0.006)
	_label(Vector3(-1.35, 2.0, -1.1), "lantern\non post", 0.006)
	await _shot("lookdev-topdown-labelled.png")
	for n in get_tree().get_nodes_in_group("annot"):
		n.queue_free()
	env.ambient_light_energy = 0.5
	env.fog_enabled = true

	# 2) In the pit: standing on the grave floor, looking south over the rim to the wagon.
	p.global_position = Vector3(0, -1.45, 0.35)
	await get_tree().create_timer(0.4).timeout
	p.set_look(PI - 0.12, deg_to_rad(4))
	p.camera.make_current()
	await _shot("lookdev-in-the-pit.png")
	# 3) From the plot: the grave, pile, shovel and lantern with the wall behind.
	p.lantern.visible = true
	p.global_position = plot.spawn_point()
	await get_tree().create_timer(0.4).timeout
	p.set_look(deg_to_rad(-38.0), deg_to_rad(-12.0))
	await _shot("lookdev-from-the-plot.png")
	get_tree().quit(0)


func _label(at: Vector3, text: String, px: float) -> void:
	var l := Label3D.new()
	l.text = text
	l.pixel_size = px
	l.font_size = 40
	l.outline_size = 10
	l.no_depth_test = true
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.modulate = Color(1, 0.92, 0.6)
	l.position = at + Vector3(0, 3, 0)
	l.add_to_group("annot")
	add_child(l)


func _dim(a: Vector3, b: Vector3, text: String, label_off: Vector3) -> void:
	var line := MeshInstance3D.new()
	var bm := BoxMesh.new()
	var len := a.distance_to(b)
	bm.size = Vector3(0.05, 0.05, len)
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1, 0.85, 0.4)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.no_depth_test = true
	bm.material = m
	line.mesh = bm
	line.add_to_group("annot")
	add_child(line)
	line.look_at_from_position((a + b) * 0.5 + Vector3(0, 2.5, 0), b + Vector3(0, 2.5, 0), Vector3.UP if absf((b - a).normalized().y) < 0.9 else Vector3.FORWARD)
	for end in [a, b]:
		var tick := MeshInstance3D.new()
		var tb := BoxMesh.new()
		tb.size = Vector3(0.35, 0.05, 0.05) if absf(b.x - a.x) < absf(b.z - a.z) else Vector3(0.05, 0.05, 0.35)
		tb.material = m
		tick.mesh = tb
		tick.position = end + Vector3(0, 2.5, 0)
		tick.add_to_group("annot")
		add_child(tick)
	_label((a + b) * 0.5 + label_off, text, 0.0065)


func _shot(name: String) -> void:
	await get_tree().create_timer(0.3).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name)
