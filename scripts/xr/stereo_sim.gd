class_name StereoSim
extends CanvasLayer
## Stereo-sim (#104): draws the 3D world twice a frame, once per eye, like a headset does,
## without a headset. Two SubViewports at a headset's per-eye size, each with a camera that
## follows whatever camera the window is using, offset half the IPD left or right. The window
## shows both eyes side by side (the "mirror view") and stops drawing its own 3D view, so the
## frame time is the cost of two eye renders. A frame-ms readout sits in the top-left corner.

const IPD := 0.064
const QUEST2_EYE := Vector2i(1832, 1920) # Quest 2 default per-eye render size

var eye_size := QUEST2_EYE
var eyes: Array[SubViewport] = []
var cams: Array[Camera3D] = []
var readout: Label
var _ms_avg := 0.0
var _last_us := 0


func _init(size := QUEST2_EYE) -> void:
	eye_size = size
	layer = 50


func _ready() -> void:
	var bg := ColorRect.new()
	bg.color = Color.BLACK
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	for i in 2:
		var vp := SubViewport.new()
		vp.name = "Eye%s" % ["Left", "Right"][i]
		vp.size = eye_size
		vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		add_child(vp)
		var cam := Camera3D.new()
		vp.add_child(cam)
		cam.current = true
		eyes.append(vp)
		cams.append(cam)
		var tr := TextureRect.new()
		tr.texture = vp.get_texture()
		tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		tr.anchor_left = 0.5 * i
		tr.anchor_right = 0.5 * (i + 1)
		tr.anchor_bottom = 1.0
		tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(tr)
	readout = Label.new()
	readout.position = Vector2(12, 8)
	readout.add_theme_font_size_override("font_size", 16)
	readout.add_theme_constant_override("outline_size", 6)
	readout.add_theme_color_override("font_outline_color", Color.BLACK)
	add_child(readout)
	get_viewport().disable_3d = true # only the eyes draw the world
	_follow()


func _exit_tree() -> void:
	get_viewport().disable_3d = false


func _process(delta: float) -> void:
	_follow()
	var now := Time.get_ticks_usec()
	var ms := delta * 1000.0 if _last_us == 0 else (now - _last_us) / 1000.0
	_last_us = now
	_ms_avg = ms if _ms_avg == 0.0 else lerpf(_ms_avg, ms, 0.05)
	readout.text = "Stereo-sim %dx%d per eye  ·  %.1f ms  ·  %d fps  ·  %s" % [
		eye_size.x, eye_size.y, _ms_avg, Engine.get_frames_per_second(), NightRender.PRESET_NAMES.get(NightRender.preset, NightRender.preset)]


## Eye cameras take the window camera's pose, lens and clip planes.
func _follow() -> void:
	var src := get_viewport().get_camera_3d()
	if src == null:
		return
	for i in 2:
		var c := cams[i]
		c.fov = src.fov
		c.near = src.near
		c.far = src.far
		c.cull_mask = src.cull_mask
		c.global_transform = src.global_transform.translated_local(Vector3((i - 0.5) * IPD, 0, 0))


## The positional-shadow owners NightRender.apply_preset should update.
func viewports() -> Array:
	return eyes
