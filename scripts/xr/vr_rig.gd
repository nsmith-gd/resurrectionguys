class_name VrRig
extends Node3D
## VR in the look-dev night plot (#105). Added to the plot by the main menu's "Look-dev: night
## plot (VR)" (or --vr). It takes over the plot's crew member (FirstPersonPlayer):
##   - starts XR: OpenXR on desktop (the game must have started with --xr-mode on; the menu
##     button relaunches it that way), WebXR on the web (an "Enter VR" button, since a browser
##     only starts VR from a click)
##   - the headset sits at the crew body's eye height (FirstPersonPlayer.EYE_HEIGHT) where the
##     crew body stands, whatever the player's real height: the view is re-centred on start and
##     with A / X
##   - left stick walks where you look (head-relative), right stick snap-turns 30 degrees
##   - a frame readout (fps, frame ms, preset) floats over the left wrist
## No headset or runtime: an on-screen message says so and the flat plot carries on as usual.
## --vr-sim: no headset needed; the rig's own cameras with a stereo-sim mirror (StereoSim), the
## left wrist raised into view, so its view and wrist readout can be checked and captured.

signal status_changed(text: String)

static var requested := false # set by the main menu button before it opens the plot

const SNAP_DEG := 30.0
const SNAP_DEAD := 0.6     # stick past this snaps once; back under SNAP_REARM before the next
const SNAP_REARM := 0.3
const MOVE_DEAD := 0.15
const WALK := 2.6          # m/s: an unhurried walk (comfortable in a headset)
const GRAVITY := 22.0

var player: FirstPersonPlayer
var origin: XROrigin3D
var camera: XRCamera3D
var left: XRController3D
var right: XRController3D
var wrist: Label3D
var active := false        # in a headset (or --vr-sim)
var sim := false
var status := ""
var _xr: XRInterface
var _snapped := false
var _ms_avg := 0.0
var _readout_t := 0.0
var _last_us := 0
var _enter_btn: Button
var _msg: Label


func _init(p: FirstPersonPlayer) -> void:
	player = p
	name = "VrRig"


func _ready() -> void:
	origin = XROrigin3D.new()
	origin.name = "XROrigin"
	origin.position = Vector3(0, FirstPersonPlayer.EYE_HEIGHT, 0) # the headset is re-centred to here
	player.add_child(origin)
	camera = XRCamera3D.new()
	camera.near = 0.05
	camera.cull_mask = player.camera.cull_mask # not the crew body's own layer: you're inside its head
	origin.add_child(camera)
	left = XRController3D.new()
	left.name = "LeftHand"
	left.tracker = &"left_hand"
	origin.add_child(left)
	right = XRController3D.new()
	right.name = "RightHand"
	right.tracker = &"right_hand"
	origin.add_child(right)
	right.button_pressed.connect(_on_button)
	left.button_pressed.connect(_on_button)
	_wrist_readout()
	_hand_markers()
	var ui := CanvasLayer.new()
	ui.layer = 60
	add_child(ui)
	_msg = Label.new()
	_msg.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_msg.position = Vector2(-360, 64)
	_msg.size = Vector2(720, 60)
	_msg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_msg.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_msg.add_theme_font_size_override("font_size", 20)
	_msg.add_theme_constant_override("outline_size", 8)
	_msg.add_theme_color_override("font_outline_color", Color.BLACK)
	ui.add_child(_msg)
	if OS.get_cmdline_user_args().has("--vr-sim"):
		_start_sim()
	elif OS.has_feature("web"):
		_start_webxr(ui)
	else:
		_start_openxr()


# --- starting XR ---------------------------------------------------------------------

func _start_openxr() -> void:
	_xr = XRServer.find_interface("OpenXR")
	if _xr == null or not _xr.is_initialized():
		_fail("No VR headset or OpenXR runtime found, so you're in the normal flat plot. Connect a headset, start its runtime (SteamVR, Oculus/Meta Link, WMR), then pick \"Look-dev: night plot (VR)\" again.")
		return
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED) # the headset paces frames
	_go_live()


func _start_webxr(ui: CanvasLayer) -> void:
	_xr = XRServer.find_interface("WebXR")
	if _xr == null:
		_fail("This browser has no WebXR, so you're in the normal flat plot. Open the page in a VR headset's browser (or a WebXR browser with a headset attached).")
		return
	_xr.session_supported.connect(func(mode: String, ok: bool):
		if mode != "immersive-vr":
			return
		if not ok:
			_fail("No VR headset found by the browser, so you're in the normal flat plot.")
			return
		_enter_btn = Button.new()
		_enter_btn.text = "Enter VR"
		_enter_btn.add_theme_font_size_override("font_size", 28)
		_enter_btn.set_anchors_preset(Control.PRESET_CENTER)
		_enter_btn.position = Vector2(-90, -30)
		_enter_btn.size = Vector2(180, 60)
		_enter_btn.pressed.connect(_enter_webxr)
		ui.add_child(_enter_btn)
		_say("Press Enter VR, then put the headset on."))
	_xr.session_started.connect(func():
		if _enter_btn:
			_enter_btn.queue_free()
		_go_live())
	_xr.session_ended.connect(func():
		_stop("VR session ended: back in the flat plot."))
	_xr.session_failed.connect(func(msg: String):
		_fail("Couldn't start VR (%s), so you're in the normal flat plot." % msg))
	_xr.is_session_supported("immersive-vr")


func _enter_webxr() -> void:
	_xr.session_mode = "immersive-vr"
	_xr.requested_reference_space_types = "local-floor, local"
	_xr.required_features = "local-floor"
	_xr.optional_features = "local-floor"
	if not _xr.initialize():
		_fail("Couldn't start VR, so you're in the normal flat plot.")


func _start_sim() -> void:
	sim = true
	camera.make_current()
	# A comfortable resting pose for the left wrist: raised in front, turned toward the eyes.
	left.position = Vector3(-0.1, -0.13, -0.3)
	left.rotation = Vector3(deg_to_rad(50), deg_to_rad(20), deg_to_rad(10))
	right.position = Vector3(0.2, -0.38, -0.3)
	_go_live()
	_say("VR sim (no headset): stereo mirror view, wrist readout raised into view.")


func _go_live() -> void:
	active = true
	if not sim:
		get_viewport().use_xr = true
		XRServer.center_on_hmd(XRServer.RESET_BUT_KEEP_TILT, false) # head = origin: crew eye height
	camera.make_current()
	player.controls_enabled = false # the sticks drive the crew member now
	player.velocity = Vector3.ZERO
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	status = "VR: %s" % ("stereo sim" if sim else _xr.get_name())
	status_changed.emit(status)
	print("[VR] started (%s)" % status)


func _fail(text: String) -> void:
	status = "no headset"
	_say(text, 12.0)
	print("[VR] " + text)
	status_changed.emit(status)


func _stop(text: String) -> void:
	active = false
	get_viewport().use_xr = false
	player.controls_enabled = true
	player.camera.make_current()
	_fail(text)


func _say(text: String, secs := 6.0) -> void:
	_msg.text = text
	get_tree().create_timer(secs).timeout.connect(func(): if _msg.text == text: _msg.text = "")


func _on_button(b: String) -> void:
	if b == "ax_button":
		recenter()


## The headset back to the crew body's eye height, facing the way the crew body faces.
func recenter() -> void:
	if active and not sim:
		XRServer.center_on_hmd(XRServer.RESET_BUT_KEEP_TILT, false)


# --- moving ------------------------------------------------------------------------

func _stick(c: XRController3D) -> Vector2:
	var v := c.get_vector2("primary") # OpenXR default action map
	if v == Vector2.ZERO:
		v = c.get_vector2("thumbstick") # WebXR
	return v


func _physics_process(delta: float) -> void:
	if not active:
		return
	var mv := _stick(left)
	var turn := _stick(right).x
	if sim: # keyboard stands in for the sticks: WASD walk, left/right arrows snap-turn
		mv += Input.get_vector("move_left", "move_right", "move_back", "move_forward")
		turn += Input.get_axis("ui_left", "ui_right")
	# Snap turn: once per push, about the head so the view doesn't swing round the room.
	if absf(turn) > SNAP_DEAD and not _snapped:
		_snapped = true
		snap_turn(-signf(turn) * deg_to_rad(SNAP_DEG))
	elif absf(turn) < SNAP_REARM:
		_snapped = false
	# Head-relative walk: stick forward goes where the headset looks (flattened).
	var want := Vector3.ZERO
	if mv.length() > MOVE_DEAD:
		var b := camera.global_transform.basis
		var fwd := Vector3(-b.z.x, 0, -b.z.z).normalized()
		var rgt := Vector3(b.x.x, 0, b.x.z).normalized()
		want = (fwd * mv.y + rgt * mv.x).limit_length(1.0) * WALK
	player.velocity.x = want.x
	player.velocity.z = want.z
	player.velocity.y = 0.0 if player.is_on_floor() else player.velocity.y - GRAVITY * delta
	player.move_and_slide()


func snap_turn(angle: float) -> void:
	var head := camera.global_position
	player.rotate_y(angle)
	var drift := camera.global_position - head # keep the head where it was
	drift.y = 0.0
	player.global_position -= drift


# --- the wrist readout ------------------------------------------------------------------

func _wrist_readout() -> void:
	wrist = Label3D.new()
	wrist.name = "WristReadout"
	wrist.pixel_size = 0.00028 # ~1.1 cm lines: readable at a raised wrist
	wrist.font_size = 40
	wrist.outline_size = 10
	wrist.modulate = Color("#e8f0ff")
	wrist.no_depth_test = true
	wrist.render_priority = 10
	wrist.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	# Just above the back of the left wrist, facing up toward the eyes when you look at it.
	wrist.position = Vector3(-0.03, 0.07, 0.03)
	wrist.rotation = Vector3(deg_to_rad(-70), 0, 0)
	wrist.text = "-- fps"
	left.add_child(wrist)


## Small dark blocks where the hands are, so you can see your controllers in the plot.
func _hand_markers() -> void:
	var m := StandardMaterial3D.new()
	m.albedo_color = NightPalette.shade(NightPalette.CLOTH, 0.82)
	for c in [left, right]:
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.07, 0.11, 0.09)
		bm.material = m
		mi.mesh = bm
		mi.position = Vector3(0, -0.02, 0.05)
		mi.rotation.x = deg_to_rad(-40)
		c.add_child(mi)


func _process(delta: float) -> void:
	var now := Time.get_ticks_usec() # real time: Godot caps `delta` on slow frames
	var ms := delta * 1000.0 if _last_us == 0 else (now - _last_us) / 1000.0
	_last_us = now
	_ms_avg = ms if _ms_avg == 0.0 else lerpf(_ms_avg, ms, 0.1)
	_readout_t -= delta
	if _readout_t <= 0.0 and wrist:
		_readout_t = 0.25
		var fps := Engine.get_frames_per_second()
		var budget := 11.1 # 90 Hz
		wrist.text = "%d fps\n%.1f ms  (%s)\n%s preset" % [fps, _ms_avg, "OK" if _ms_avg <= budget else "over 11.1", NightRender.PRESET_NAMES.get(NightRender.preset, NightRender.preset)]
		wrist.modulate = Color("#e8f0ff") if _ms_avg <= 13.9 else Color("#ffb070")
