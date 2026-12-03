extends Node
## Captures for #56 (not a check): the swatch board at the plot edge (moonlit half and lantern
## half, from the same camera height), in colour and in greyscale, plus the cue textures.
##   xvfb-run -a tools/godot.sh --resolution 1280x720 res://tests/t56_capture.tscn

const OUT := "res://.ballast/media/t56/"
var plot: Node3D


func _ready() -> void:
	plot = load("res://scenes/lookdev_plot.tscn").instantiate()
	add_child(plot)
	await get_tree().create_timer(0.5).timeout
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	for c in plot.get_children():
		if c is CanvasLayer:
			c.visible = false
	plot.player.lantern.visible = false # only the moon and the post lantern light the board
	plot.player.global_position = Vector3(6, 0, 8)
	var cam := Camera3D.new()
	cam.fov = 50
	add_child(cam)
	cam.make_current()
	var halves := {}
	for h in [["moon", plot.BOARD_MOON_X], ["lantern", plot.BOARD_LANTERN_X]]:
		var x: float = h[1]
		cam.look_at_from_position(Vector3(x + 0.8, 2.9, plot.BOARD_Z + 2.0), Vector3(x, 0.3, plot.BOARD_Z))
		halves[h[0]] = await _grab()
	# Side by side: moonlit half on the left, lantern half on the right.
	var a: Image = halves["moon"]
	var b: Image = halves["lantern"]
	var w := a.get_width()
	var crop := Rect2i(w / 6, 0, w * 2 / 3, a.get_height())
	var board := Image.create(crop.size.x * 2, crop.size.y, false, Image.FORMAT_RGB8)
	board.blit_rect(a, crop, Vector2i.ZERO)
	board.blit_rect(b, crop, Vector2i(crop.size.x, 0))
	_save(board, "swatch-board-colour.png")
	_save(_grey(board), "swatch-board-greyscale.png")
	# Wide: the whole board along the wall, lantern and grave on the right.
	cam.look_at_from_position(Vector3(-4.2, 2.6, 4.6), Vector3(-4.4, 0.2, -2.4))
	var wide := await _grab()
	_save(wide, "swatch-board-wide.png")
	_save(_grey(wide), "swatch-board-wide-greyscale.png")
	# The plot from the spawn view, now in the palette.
	plot.player.global_position = plot.spawn_point()
	plot.player.camera.make_current()
	plot.player.set_look(deg_to_rad(-38.0), deg_to_rad(-12.0))
	_save(await _grab(), "plot-in-palette.png")
	# Cue textures for the sheet image.
	var P := NightPalette
	for k in [["turf", P.TURF], ["dirt", P.DIRT], ["wood", P.WOOD], ["stone", P.STONE], ["cloth", P.CLOTH]]:
		P.cue_image(k[0], k[1]).save_png(OS.get_environment("CUE_DIR").path_join("cue-%s.png" % k[0]))
	get_tree().quit(0)


func _grab() -> Image:
	await get_tree().create_timer(0.4).timeout
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.convert(Image.FORMAT_RGB8)
	return img


## Greyscale by perceived lightness (Rec. 709 luminance of the linear colour, back to sRGB).
func _grey(src: Image) -> Image:
	var g := src.duplicate() as Image
	for y in g.get_height():
		for x in g.get_width():
			var c := g.get_pixel(x, y).srgb_to_linear()
			var l := 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
			var v := Color(l, l, l).linear_to_srgb()
			g.set_pixel(x, y, v)
	return g


func _save(img: Image, name: String) -> void:
	img.save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name)
