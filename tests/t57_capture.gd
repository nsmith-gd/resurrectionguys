extends Node
## Captures for #57 (not a check): the look-dev plot from two fixed cameras, in colour and in
## greyscale (the in-game F2 view). SHOT_PREFIX picks the file prefix ("before" / "after").
##   SHOT_PREFIX=after xvfb-run -a tools/godot.sh --resolution 1280x720 res://tests/t57_capture.tscn

const OUT := "res://.ballast/media/t57/"
# Fixed cameras: [name, position, look-at]
const CAMS := [
	["plot", Vector3(-6.0, 4.2, 11.5), Vector3(0.0, 0.0, 1.0)],
	["grave", Vector3(2.6, 2.4, 3.4), Vector3(-0.3, -0.4, -0.4)],
]
var plot: Node3D


func _ready() -> void:
	var prefix := OS.get_environment("SHOT_PREFIX")
	if prefix == "":
		prefix = "after"
	plot = load("res://scenes/lookdev_plot.tscn").instantiate()
	add_child(plot)
	await get_tree().create_timer(0.5).timeout
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	for c in plot.get_children():
		if c is CanvasLayer and c.name != "GreyView":
			c.visible = false
	plot.player.global_position = Vector3(-6.0, 0, 14.0) # behind the camera, out of shot
	var cam := Camera3D.new()
	cam.fov = 60
	add_child(cam)
	cam.make_current()
	for c in CAMS:
		cam.look_at_from_position(c[1], c[2])
		for grey in [false, true]:
			if plot.has_method("set_greyscale"):
				plot.set_greyscale(grey)
			await get_tree().create_timer(0.4).timeout
			await RenderingServer.frame_post_draw
			var img := get_viewport().get_texture().get_image()
			if grey and not plot.has_method("set_greyscale"):
				img = _grey(img) # the "before" build had no F2 view: same maths, applied to the shot
			var name := "%s-%s-%s.png" % [prefix, c[0], "greyscale" if grey else "colour"]
			img.save_png(ProjectSettings.globalize_path(OUT + name))
			print("  saved " + name)
	get_tree().quit(0)


func _grey(src: Image) -> Image:
	var g := src.duplicate() as Image
	g.convert(Image.FORMAT_RGB8)
	for y in g.get_height():
		for x in g.get_width():
			var c := g.get_pixel(x, y).srgb_to_linear()
			var l := 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
			g.set_pixel(x, y, Color(l, l, l).linear_to_srgb())
	return g
