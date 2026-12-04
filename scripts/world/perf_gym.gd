extends "res://scripts/world/lookdev_plot.gd"
## Night-plot performance gym (#102): the cycle-3 look-dev night plot with a live VR budget
## readout. Reach it from the main menu ("Gym: night plot performance") or --gym-perf.
##
## Overlay: FPS, frame time (ms), the 3D render's own time where the driver reports it, draw
## calls, primitives, objects and visible lights, and a bar against the VR budget: 11.1 ms
## (90 fps) with 13.9 ms (72 fps) marked. Vsync is off in the gym so the frame time is the
## real cost, not the monitor's refresh.
## Stereo sim renders the plot twice, side by side, at headset-like per-eye resolution
## (EYE_SIZE, 1832x1920 each, 64 mm apart, 90 degree vertical view), with the normal 3D view off,
## so the numbers are what a headset would pay.
## Toggles for each render feature of the #86 pass (+ MSAA and the lantern's own shadow). Each
## row shows that feature's cost: measured live when you flip it (frame time with it on minus
## off, a second either side), or for every row at once with "Measure every feature" (key M).
##
## --perf-report=DIR (with --gym-perf): turns on Stereo sim with everything on, measures the
## all-on frame and each feature's cost from the wide still and from over the shoulder at the
## grave, saves perf-report.md / perf-report.csv and overlay screenshots into DIR, then quits.
## --perf-frames=N: frames sampled per measurement (default 60; fewer for a software renderer).
## --perf-quick: only the all-on frame from each view (for before/after comparisons).

const EYE_SIZE := Vector2i(1832, 1920)
const IPD := 0.064
const EYE_FOV := 90.0
const BUDGET_90 := 1000.0 / 90.0
const BUDGET_72 := 1000.0 / 72.0
const BAR_MAX_MS := 25.0

## [id, label]: every switchable render cost in the plot.
const FEATURES := [
	["moon_shadows", "Moon shadows"],
	["glow", "Glow (lantern bloom)"],
	["fog", "Height fog"],
	["haze", "Lantern haze billboard"],
	["contact", "Contact-shadow quads"],
	["painterly", "Painterly textures"],
	["msaa", "MSAA 4x"],
	["lantern_shadow", "Lantern shadow (omni)"],
]

var _env_res: Environment
var _gym_moon: DirectionalLight3D
var _style_before := ""
var _vsync_before := DisplayServer.VSYNC_ENABLED
var _on := {}           # feature id -> bool
var _cost := {}         # feature id -> ms (with it on minus off), or null
var _rows := {}         # feature id -> {check, cost}

var _gym_stereo := false
var _eyes: Array[SubViewport] = []
var _eye_cams: Array[Camera3D] = []
var _stereo_layer: CanvasLayer

var _ms := 0.0          # smoothed frame time
var _last_us := 0
var _samples: Array[float] = []
var _sampling := false
var _busy := false      # measuring: ignore input toggles
var _live_flip := {}    # {id, before, frames}

var _ui: CanvasLayer
var _stats: Label
var _bar_fill: ColorRect
var _bar_text: Label
var _stereo_check: CheckButton
var _note: Label


func _ready() -> void:
	super._ready()
	name = "PerfGym"
	_style_before = NightPalette.style
	_vsync_before = DisplayServer.window_get_vsync_mode()
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	_gym_moon = get_node("Moon")
	for c in get_children():
		if c is WorldEnvironment:
			_env_res = c.environment
	for f in FEATURES:
		_on[f[0]] = true
		_cost[f[0]] = null
	_make_eyes()
	_make_ui()
	_apply_all()
	RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)
	if DisplayServer.get_name() != "headless":
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE # the panel needs the mouse; click the view to look
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--perf-report="):
			_report.call_deferred(a.trim_prefix("--perf-report="))


func _exit_tree() -> void:
	DisplayServer.window_set_vsync_mode(_vsync_before)
	NightPalette.set_style(_style_before)
	get_viewport().msaa_3d = Viewport.MSAA_DISABLED
	get_viewport().disable_3d = false


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_F6:
			set_stereo(not _gym_stereo)
			return
		if event.keycode == KEY_M and not _busy:
			measure_all()
			return
		if event.keycode == KEY_F5: # the plot's own F5 flips the textures: keep the row in step
			super._unhandled_input(event)
			_on["painterly"] = NightPalette.style == "pixel"
			_sync_checks()
			return
	super._unhandled_input(event)


# --- features ----------------------------------------------------------------

func set_feature(id: String, on: bool) -> void:
	_on[id] = on
	_apply(id)
	_sync_checks()


func _apply_all() -> void:
	for f in FEATURES:
		_apply(f[0])


func _apply(id: String) -> void:
	var on: bool = _on[id]
	match id:
		"moon_shadows":
			_gym_moon.shadow_enabled = on
		"glow":
			_env_res.glow_enabled = on
		"fog":
			_env_res.fog_enabled = on
		"haze":
			_haze.visible = on
		"contact":
			get_node("ContactShadows").visible = on
		"painterly":
			NightPalette.set_style("pixel" if on else "cues")
		"msaa":
			var m := Viewport.MSAA_4X if on else Viewport.MSAA_DISABLED
			get_viewport().msaa_3d = m
			for e in _eyes:
				e.msaa_3d = m
		"lantern_shadow":
			_lantern_light.shadow_enabled = on


# --- stereo sim --------------------------------------------------------------

func _make_eyes() -> void:
	_stereo_layer = CanvasLayer.new()
	_stereo_layer.name = "StereoSim"
	_stereo_layer.layer = 1 # under the greyscale view and the HUD
	add_child(_stereo_layer)
	var bg := ColorRect.new()
	bg.color = Color.BLACK
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_stereo_layer.add_child(bg)
	var row := HBoxContainer.new()
	row.set_anchors_preset(Control.PRESET_FULL_RECT)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_theme_constant_override("separation", 4)
	_stereo_layer.add_child(row)
	for i in 2:
		var sv := SubViewport.new()
		sv.name = "Eye%s" % ("L" if i == 0 else "R")
		sv.size = EYE_SIZE
		sv.world_3d = get_viewport().world_3d
		sv.render_target_update_mode = SubViewport.UPDATE_DISABLED
		sv.positional_shadow_atlas_size = get_viewport().positional_shadow_atlas_size
		var cam := Camera3D.new()
		cam.fov = EYE_FOV
		cam.near = 0.05
		cam.cull_mask = get_viewport().get_camera_3d().cull_mask if get_viewport().get_camera_3d() else cam.cull_mask
		sv.add_child(cam)
		add_child(sv)
		_eyes.append(sv)
		_eye_cams.append(cam)
		var tr := TextureRect.new()
		tr.texture = sv.get_texture()
		tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		tr.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tr.size_flags_vertical = Control.SIZE_EXPAND_FILL
		tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		row.add_child(tr)
		RenderingServer.viewport_set_measure_render_time(sv.get_viewport_rid(), true)
	_stereo_layer.visible = false


func set_stereo(on: bool) -> void:
	_gym_stereo = on
	_stereo_layer.visible = on
	get_viewport().disable_3d = on # the headset pays for the two eyes, not a third flat view
	for e in _eyes:
		e.render_target_update_mode = SubViewport.UPDATE_ALWAYS if on else SubViewport.UPDATE_DISABLED
	if _stereo_check:
		_stereo_check.set_pressed_no_signal(on)


func is_stereo() -> bool:
	return _gym_stereo


func _follow_eyes() -> void:
	var cam := get_viewport().get_camera_3d()
	if cam == null:
		return
	var xf := cam.global_transform
	for i in 2:
		var side := -0.5 if i == 0 else 0.5
		_eye_cams[i].global_transform = Transform3D(xf.basis, xf.origin + xf.basis.x * side * IPD)
		_eye_cams[i].cull_mask = cam.cull_mask


# --- readout -----------------------------------------------------------------

func _process(delta: float) -> void:
	super._process(delta)
	if _gym_stereo:
		_follow_eyes()
	# Wall-clock time between frames: `delta` is capped (8 physics steps) on very slow frames.
	var now := Time.get_ticks_usec()
	var ms := (now - _last_us) / 1000.0 if _last_us > 0 else delta * 1000.0
	_last_us = now
	_ms = ms if _ms == 0.0 else lerpf(_ms, ms, 0.08)
	if _sampling:
		_samples.append(ms)
	_live_cost_tick()
	_update_ui()


func _gpu_ms() -> float:
	var t := 0.0
	if _gym_stereo:
		for e in _eyes:
			t += RenderingServer.viewport_get_measured_render_time_gpu(e.get_viewport_rid())
	else:
		t = RenderingServer.viewport_get_measured_render_time_gpu(get_viewport().get_viewport_rid())
	return t


func _visible_lights() -> int:
	var cam := get_viewport().get_camera_3d()
	var n := 0
	for l in find_children("*", "Light3D", true, false):
		if not (l as Light3D).is_visible_in_tree():
			continue
		if l is OmniLight3D and cam:
			var p := (l as Node3D).global_position
			var r := (l as OmniLight3D).omni_range
			var inside := true
			for plane in cam.get_frustum():
				if plane.distance_to(p) > r:
					inside = false
					break
			if not inside:
				continue
		n += 1
	return n


func stats() -> Dictionary:
	return {
		"ms": _ms,
		"fps": Performance.get_monitor(Performance.TIME_FPS),
		"draw_calls": int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)),
		"primitives": int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)),
		"objects": int(Performance.get_monitor(Performance.RENDER_TOTAL_OBJECTS_IN_FRAME)),
		"lights": _visible_lights(),
		"gpu_ms": _gpu_ms(),
	}


func _update_ui() -> void:
	if _stats == null:
		return
	var s := stats()
	var res := "%dx%d x2 eyes (stereo sim)" % [EYE_SIZE.x, EYE_SIZE.y] if _gym_stereo else "%dx%d (flat)" % [get_viewport().size.x, get_viewport().size.y]
	var gpu := "%.2f ms" % s["gpu_ms"] if s["gpu_ms"] > 0.0 else "n/a on this driver"
	_stats.text = "FPS %d   ·   frame %.2f ms\n3D render (GPU) %s\ndraw calls %d   ·   primitives %s\nobjects %d   ·   visible lights %d\n%s" % [
		s["fps"], s["ms"], gpu, s["draw_calls"], _thousands(s["primitives"]), s["objects"], s["lights"], res]
	var w: float = _bar_fill.get_parent().size.x
	_bar_fill.size.x = clampf(_ms / BAR_MAX_MS, 0.0, 1.0) * w
	_bar_fill.color = Color("#3fae5a") if _ms <= BUDGET_90 else (Color("#d9a23a") if _ms <= BUDGET_72 else Color("#d1463c"))
	_bar_text.text = "%.1f ms  —  %s" % [_ms, "in budget (90 fps)" if _ms <= BUDGET_90 else ("72 fps only" if _ms <= BUDGET_72 else "over budget")]
	for f in FEATURES:
		var c = _cost[f[0]]
		(_rows[f[0]]["cost"] as Label).text = "—" if c == null else "%+.2f ms" % c


static func _thousands(n: int) -> String:
	var s := str(n)
	var out := ""
	while s.length() > 3:
		out = "," + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return s + out


# --- costs -------------------------------------------------------------------

## A flip by hand: the cost is the frame time a second after minus a second before.
func _flip_by_hand(id: String, on: bool) -> void:
	if _busy:
		_sync_checks()
		return
	_live_flip = {"id": id, "on": on, "before": _ms, "frames": 0}
	set_feature(id, on)


func _live_cost_tick() -> void:
	if _live_flip.is_empty():
		return
	_live_flip["frames"] += 1
	if _live_flip["frames"] < 60:
		return
	var d: float = _ms - _live_flip["before"]
	_cost[_live_flip["id"]] = d if _live_flip["on"] else -d
	_live_flip = {}


## Median frame time over `frames` frames, after `warm` frames to settle.
func measure_ms(frames := 60, warm := -1) -> float:
	if warm < 0:
		warm = clampi(frames / 4, 3, 15)
	for i in warm:
		await get_tree().process_frame
	_samples.clear()
	_sampling = true
	while _samples.size() < frames:
		await get_tree().process_frame
	_sampling = false
	var s := _samples.duplicate()
	s.sort()
	return s[s.size() / 2]


## Every feature's cost: everything on, then each one off in turn. Returns {base, costs{id: ms}}.
func measure_all(frames := 60) -> Dictionary:
	_busy = true
	_live_flip = {}
	_say("Measuring each feature's cost…")
	var was := _on.duplicate()
	for f in FEATURES:
		set_feature(f[0], true)
	var base := await measure_ms(frames)
	var costs := {}
	for f in FEATURES:
		set_feature(f[0], false)
		var off := await measure_ms(frames)
		costs[f[0]] = base - off
		print("[perf] %s off: %.2f ms (everything on %.2f ms)" % [f[0], off, base])
		_cost[f[0]] = base - off
		set_feature(f[0], true)
	for id in was:
		set_feature(id, was[id])
	_busy = false
	_say("Measured: everything on %.2f ms" % base)
	return {"base": base, "costs": costs}


# --- report mode ---------------------------------------------------------------

func _report(dir: String) -> void:
	DirAccess.make_dir_recursive_absolute(dir)
	var frames := 60
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--perf-frames="):
			frames = int(a.trim_prefix("--perf-frames="))
	var quick := OS.get_cmdline_user_args().has("--perf-quick") # all-on frame only, no per-feature costs
	await get_tree().create_timer(1.0).timeout
	set_stereo(true)
	var views := [[1, "wide"], [2, "grave"]]
	var rows := {}
	for v in views:
		snap_still(v[0])
		var r := {"base": await measure_ms(frames), "costs": {}} if quick else await measure_all(frames)
		for f in FEATURES:
			set_feature(f[0], true)
		await measure_ms(maxi(4, frames / 4))
		var s := stats()
		s["ms"] = r["base"]
		r["stats"] = s
		rows[v[1]] = r
		await _save_view(dir.path_join("gym-stereo-%s-all-on.png" % v[1]))
	set_stereo(false)
	snap_still(1)
	await measure_ms(maxi(4, frames / 4))
	var flat := stats()
	await _save_view(dir.path_join("gym-flat-wide-all-on.png"))
	var md := "# Night plot performance (stereo sim %dx%d per eye, everything on)\n\n" % [EYE_SIZE.x, EYE_SIZE.y]
	md += "Renderer: %s, %s. Median frame time over %d frames, vsync off.\n\n" % [RenderingServer.get_video_adapter_name(), OS.get_name(), frames]
	md += "| View | Frame ms | Draw calls | Primitives | Objects | Visible lights |\n|---|---:|---:|---:|---:|---:|\n"
	for v in views:
		var s: Dictionary = rows[v[1]]["stats"]
		md += "| %s (stereo) | %.2f | %d | %d | %d | %d |\n" % [v[1], s["ms"], s["draw_calls"], s["primitives"], s["objects"], s["lights"]]
	md += "| wide (flat %dx%d) | %.2f | %d | %d | %d | %d |\n\n" % [get_viewport().size.x, get_viewport().size.y, flat["ms"], flat["draw_calls"], flat["primitives"], flat["objects"], flat["lights"]]
	md += "| Feature | Cost, wide (ms) | Cost, grave (ms) | Share of the frame, grave |\n|---|---:|---:|---:|\n"
	var csv := "feature,cost_wide_ms,cost_grave_ms\n"
	for f in ([] if quick else FEATURES):
		var cw: float = rows["wide"]["costs"][f[0]]
		var cg: float = rows["grave"]["costs"][f[0]]
		md += "| %s | %+.2f | %+.2f | %.0f%% |\n" % [f[1], cw, cg, 100.0 * cg / maxf(rows["grave"]["base"], 0.001)]
		csv += "%s,%.3f,%.3f\n" % [f[0], cw, cg]
	FileAccess.open(dir.path_join("perf-report.md"), FileAccess.WRITE).store_string(md)
	FileAccess.open(dir.path_join("perf-report.csv"), FileAccess.WRITE).store_string(csv)
	print(md)
	print("PERF REPORT SAVED " + dir)
	get_tree().quit(0)


func _save_view(path: String) -> void:
	await get_tree().create_timer(0.3).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(path)


# --- overlay -----------------------------------------------------------------

func _make_ui() -> void:
	_ui = CanvasLayer.new()
	_ui.name = "PerfOverlay"
	_ui.layer = 20
	add_child(_ui)
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	panel.position = Vector2(-430, 12)
	panel.custom_minimum_size = Vector2(418, 0)
	panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.03, 0.04, 0.08, 0.82)
	sb.set_content_margin_all(10)
	sb.set_corner_radius_all(4)
	panel.add_theme_stylebox_override("panel", sb)
	_ui.add_child(panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 4)
	panel.add_child(v)
	var title := Label.new()
	title.text = "Night plot performance · VR budget"
	title.add_theme_font_size_override("font_size", 17)
	v.add_child(title)
	_stats = Label.new()
	_stats.add_theme_font_size_override("font_size", 14)
	v.add_child(_stats)
	# Budget bar: 0..BAR_MAX_MS, 90 fps and 72 fps marked.
	var bar := Control.new()
	bar.custom_minimum_size = Vector2(398, 22)
	v.add_child(bar)
	var bg := ColorRect.new()
	bg.color = Color(1, 1, 1, 0.1)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bar.add_child(bg)
	_bar_fill = ColorRect.new()
	_bar_fill.size = Vector2(0, 22)
	bar.add_child(_bar_fill)
	var marks := Control.new()
	marks.custom_minimum_size = Vector2(398, 16)
	v.add_child(marks)
	for m in [[BUDGET_90, "11.1 ms · 90 fps"], [BUDGET_72, "13.9 ms · 72 fps"]]:
		var x: float = m[0] / BAR_MAX_MS * 398.0
		var tick := ColorRect.new()
		tick.color = Color.WHITE if m[0] == BUDGET_90 else Color(1, 0.8, 0.4)
		tick.position = Vector2(x - 1, -26)
		tick.size = Vector2(2, 30)
		marks.add_child(tick)
		var lab := Label.new()
		lab.text = m[1]
		lab.add_theme_font_size_override("font_size", 11)
		lab.position = Vector2(x - (118 if m[0] == BUDGET_90 else -4), 0)
		marks.add_child(lab)
	_bar_text = Label.new()
	_bar_text.add_theme_font_size_override("font_size", 14)
	v.add_child(_bar_text)
	v.add_child(HSeparator.new())
	_stereo_check = CheckButton.new()
	_stereo_check.text = "Stereo sim (2 eyes, %dx%d each)  [F6]" % [EYE_SIZE.x, EYE_SIZE.y]
	_stereo_check.toggled.connect(func(on): set_stereo(on))
	_stereo_check.focus_mode = Control.FOCUS_NONE
	v.add_child(_stereo_check)
	var head := Label.new()
	head.text = "Render features (#86)                     cost"
	head.add_theme_font_size_override("font_size", 12)
	head.modulate = Color(1, 1, 1, 0.6)
	v.add_child(head)
	for f in FEATURES:
		var h := HBoxContainer.new()
		var cb := CheckBox.new()
		cb.text = f[1]
		cb.button_pressed = true
		cb.focus_mode = Control.FOCUS_NONE
		cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var id: String = f[0]
		cb.toggled.connect(func(on): _flip_by_hand(id, on))
		h.add_child(cb)
		var cost := Label.new()
		cost.text = "—"
		cost.custom_minimum_size = Vector2(90, 0)
		cost.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		h.add_child(cost)
		v.add_child(h)
		_rows[id] = {"check": cb, "cost": cost}
	var mb := Button.new()
	mb.text = "Measure every feature  [M]"
	mb.focus_mode = Control.FOCUS_NONE
	mb.pressed.connect(func(): if not _busy: measure_all())
	v.add_child(mb)
	_note = Label.new()
	_note.text = "Cost = frame time with the feature on minus off.\nFlip one and wait a second, or press M for all.\nClick the view to look around · Esc frees the mouse\n1–4: camera stills · Backspace: main menu"
	_note.add_theme_font_size_override("font_size", 11)
	_note.modulate = Color(1, 1, 1, 0.6)
	v.add_child(_note)


func _sync_checks() -> void:
	for f in FEATURES:
		if _rows.has(f[0]):
			(_rows[f[0]]["check"] as CheckBox).set_pressed_no_signal(_on[f[0]])
