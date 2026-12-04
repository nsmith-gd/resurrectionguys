extends Node3D
## Main scene: greybox churchyard, connect menu, networked players.
##
## Command-line (after `--`):
##   --host            host immediately
##   --join=ADDR       join ADDR (ip or ip:port) immediately
##   --yard            jump straight into the solo physics test yard
##   --lookdev         open the solo look-dev night plot (with --boot-check: check it loads, then quit)
##   --lookdev-ots     the same, starting in the over-the-shoulder camera (V switches)
##   --gym-perf        open the night-plot performance gym (VR budget readout, stereo sim, toggles)
##                     (+ --perf-report=DIR: measure in stereo sim, save a table + screenshots, quit)
##   --view=plot       captures: hold a high three-quarter camera over the test plot
##   --map=plot|churchyard  where Host / Play solo put the crew (default: plot; --bot/--smoke default to churchyard)
##   --bot             drive your own player automatically (walk to a grave, dig)
##   --boot-check      packaged-build smoke test: host solo on the plot, check the crew member
##                     spawned on it, print BOOT CHECK PASS/FAIL, exit 0/1 (used by CI)
##   --smoke           headless self-test (see _smoke_check). Exit 0 on pass, 1 on fail.
##   --screenshot=PATH save a PNG of the window after a delay and quit (captures).
##   --shot-delay=SEC  delay before the screenshot (default 1.5)
##   --capture-code=XXXXXX  captures only: show the online join-code panel with this code
##                     (Steam can't run on the capture machine)
##   --net=udp         dev/CI: Host/Join use the online transport over localhost UDP
##   +connect_lobby ID Steam passes this when you accept an invite with the game closed
##   --net-test        start Net Test straight away (same as the menu button)
##   --port=N          host on port N instead of the default
##   --wander          drive your own player round in circles (Net Test's stand-in mate)
##   --quit-when-alone quit once the last client leaves, or if nobody joins in 30 s
##                     (Net Test's background host, so it never outlives its window)

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
const TestPlot := preload("res://scripts/world/test_plot.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const Watchman := preload("res://scripts/game/watchman.gd")
## The night watch (L0): one watchman walking the cross path and back, between the gate and
## the church, so any trip north has to slip past his lantern. (x, z) waypoints, looped.
const WATCH_ROUTE: Array[Vector2] = [Vector2(-30, 20), Vector2(30, 20), Vector2(30, 32), Vector2(-30, 32)]
enum MapId { PLOT, CHURCHYARD }
const MAP_NAMES := ["Test plot (6 graves)", "Churchyard (20 graves, dig)"]
const BOT_GRAVES := [0, 1]
const NET_TEST_PORT := 24690 # Net Test's background host (kept off the normal port)
# First person (director call: keeps the door open for VR). The spring arm stays at zero
# length; raise CAM_DISTANCE / CAM_SHOULDER to get a third-person camera back for tests.
const CAM_DISTANCE := 0.0       # metres behind your eyes
const CAM_SHOULDER := 0.0       # ... and this far to the right
const CAM_PITCH := Vector2(-PI / 2.0 + 0.01, PI / 2.0 - 0.01) # look down / up limits
const COLORS := [Color(0.75, 0.3, 0.25), Color(0.3, 0.5, 0.8), Color(0.4, 0.7, 0.35),
		Color(0.8, 0.7, 0.3), Color(0.6, 0.4, 0.75), Color(0.85, 0.55, 0.3)]

var _menu: Control
var _map: int = MapId.PLOT # host: where the crew spawns (sent with every spawn)
var _map_pick: OptionButton
var _view_cam: Camera3D # capture-only fixed camera (--view=...)
var _status: Label
var _addr: LineEdit
var _code_in: LineEdit
var _code_panel: PanelContainer
var _code_label: Label
var _copy_btn: Button
var _invite_btn: Button
var _players: Node3D
var _spawner: MultiplayerSpawner
var _yard: Node3D
var _overview: Camera3D
var _follow: Camera3D # local first-person camera, on the end of _arm
var _arm: SpringArm3D # pulls the camera in when a grave, wall or mate is behind you
var _pause: Control
var _hud: Label
var _goal: Label # first night: the one thing to do next (top centre)
var _banked_label: Label
var _banked_seen := 0
var _banked_flash := 0.0
var _boss_marker: Node3D
var _pry_box: VBoxContainer # "Hold E to pry" prompt + progress bar
var _pry_bar: ProgressBar
var _pry_label: Label
var _eye_prev := Vector3.INF
var _eye_cur := Vector3.INF
var _slots := {}  # peer id -> slot index (host only)

var _smoke := false
var _smoke_after := 10.0 # seconds in the session before the smoke check
var _smoke_linger := -1.0 # seconds to stay up after passing (others still checking); default host 3, client 0.5
var _smoke_players := 2 # players every peer must see
var _bot := false
var _wander := false
var _port: int = Net.DEFAULT_PORT
var _net_test_pid := 0
var _net_test_joining := false
var _shot_delay := 1.5
# Latency probes
var _ping_ms: Array[float] = []
var _input_t0 := -1
var _input_latency_ms := -1.0
var _spawn_pos := Vector3.INF


func _ready() -> void:
	# Run our physics tick after the players simulate, so the camera reads this tick.
	process_physics_priority = 100
	_setup_input()
	_build_world()
	_build_menu()
	Net.session_started.connect(_on_session_started)
	Net.session_ended.connect(_on_session_ended)
	Net.player_joined.connect(_on_player_joined)
	Net.player_left.connect(_on_player_left)
	_handle_cmdline()


# --- setup -------------------------------------------------------------------

func _setup_input() -> void:
	var binds := {
		"move_forward": [KEY_W, KEY_UP], "move_back": [KEY_S, KEY_DOWN],
		"move_left": [KEY_A, KEY_LEFT], "move_right": [KEY_D, KEY_RIGHT],
		"dig": [], # left mouse (Space is jump)
	}
	for action in binds:
		if InputMap.has_action(action):
			continue
		InputMap.add_action(action)
		for k in binds[action]:
			var ev := InputEventKey.new()
			ev.physical_keycode = k
			InputMap.action_add_event(action, ev)
	var mb := InputEventMouseButton.new()
	mb.button_index = MOUSE_BUTTON_LEFT
	InputMap.action_add_event("dig", mb)


func _build_world() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	# Night sky: deep navy overhead, a dim violet band at the horizon for silhouettes.
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.02, 0.025, 0.08)
	sky_mat.sky_horizon_color = Color(0.13, 0.12, 0.26)
	sky_mat.ground_horizon_color = Color(0.08, 0.08, 0.16)
	sky_mat.ground_bottom_color = Color(0.02, 0.02, 0.04)
	sky_mat.sun_angle_max = 0.0
	var sky := Sky.new()
	sky.sky_material = sky_mat
	e.background_mode = Environment.BG_SKY
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.30, 0.32, 0.52)
	e.ambient_light_energy = 0.55
	e.fog_enabled = true
	e.fog_light_color = Color(0.07, 0.08, 0.16)
	e.fog_density = 0.011
	e.fog_sky_affect = 0.25
	env.environment = e
	add_child(env)

	var moon := DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-55, 30, 0)
	moon.light_color = Color(0.7, 0.75, 1.0)
	moon.light_energy = 0.55
	moon.shadow_enabled = true
	moon.directional_shadow_max_distance = 80.0
	moon.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY
	add_child(moon)

	ChurchyardMap.build(self) # ground, walls, gate, paths, church, wagon, lanterns
	TestPlot.build(self) # far from the churchyard; the host picks which one the crew spawns on

	_yard = Churchyard.new()
	_yard.name = "Churchyard"
	add_child(_yard)
	_boss_marker = _make_boss_marker(_yard.grave_position(Churchyard.BOSS_GRAVE))
	add_child(_boss_marker)

	var watch := Node3D.new()
	watch.name = "Watch"
	add_child(watch)
	var w := Watchman.new()
	w.name = "Watchman_0" # same path on every peer: the host streams his patrol to it
	w.waypoints = WATCH_ROUTE
	watch.add_child(w)

	_players = Node3D.new()
	_players.name = "Players"
	add_child(_players)
	_spawner = MultiplayerSpawner.new()
	_spawner.name = "PlayerSpawner"
	add_child(_spawner)
	_spawner.spawn_path = _spawner.get_path_to(_players)
	_spawner.spawn_function = _spawn_player

	_overview = Camera3D.new()
	_overview.name = "OverviewCamera"
	_overview.position = Vector3(0, 100, 128)
	_overview.rotation_degrees = Vector3(-42, 0, 0)
	add_child(_overview)
	_overview.make_current()
	# Follow camera on a spring arm (zero length = first person). With a length it sweeps a
	# small sphere, so it slides in front of graves and walls instead of poking through.
	_arm = SpringArm3D.new()
	_arm.name = "CameraArm"
	_arm.spring_length = CAM_DISTANCE
	_arm.margin = 0.15
	var probe := SphereShape3D.new()
	probe.radius = 0.25
	_arm.shape = probe
	_arm.rotation_order = EULER_ORDER_YXZ
	add_child(_arm)
	_follow = Camera3D.new()
	_follow.name = "FollowCamera"
	_follow.fov = 70
	_follow.near = 0.05
	_arm.add_child(_follow)


func _build_menu() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	_menu = VBoxContainer.new()
	_menu.position = Vector2(24, 24)
	_menu.custom_minimum_size = Vector2(320, 0)
	layer.add_child(_menu)

	var title := Label.new()
	title.text = "RESURRECTION GUYS"
	_menu.add_child(title)

	# Version + git sha in the top-right corner (matches the build zip's name).
	var ver := Label.new()
	ver.name = "VersionLabel"
	ver.text = BuildInfo.text()
	ver.modulate = Color(1, 1, 1, 0.6)
	ver.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT, Control.PRESET_MODE_MINSIZE, 12)
	ver.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	ver.grow_vertical = Control.GROW_DIRECTION_END
	layer.add_child(ver)

	# Solo (the first night) leads the menu. The browser build (Ballast's Play) can't open network
	# sockets, so there it's the only mode.
	var solo_top := Button.new()
	solo_top.name = "PlaySoloButton"
	solo_top.text = "Play solo (first night)"
	solo_top.custom_minimum_size = Vector2(0, 36)
	solo_top.pressed.connect(_play_solo)
	_menu.add_child(solo_top)
	if OS.has_feature("web"):
		var web_note := Label.new()
		web_note.text = "Browser build: solo only. Co-op needs the Windows download."
		web_note.modulate = Color(1, 1, 1, 0.6)
		_menu.add_child(web_note)

	# Online play (Steam relay: works across home networks, no port forwarding).
	var host_btn := Button.new()
	host_btn.text = "Host"
	host_btn.custom_minimum_size = Vector2(0, 36)
	host_btn.pressed.connect(func(): Net.host_online())
	_menu.add_child(host_btn)

	var code_row := HBoxContainer.new()
	_code_in = LineEdit.new()
	_code_in.placeholder_text = "Join code, e.g. K7QF3M"
	_code_in.max_length = 8
	_code_in.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_code_in.text_changed.connect(func(t: String):
		var up := t.to_upper()
		if up != t:
			var c := _code_in.caret_column
			_code_in.text = up
			_code_in.caret_column = c)
	_code_in.text_submitted.connect(func(t: String): Net.join_code_text(t))
	code_row.add_child(_code_in)
	var code_btn := Button.new()
	code_btn.text = "Join by Code"
	code_btn.pressed.connect(func(): Net.join_code_text(_code_in.text))
	code_row.add_child(code_btn)
	_menu.add_child(code_row)

	var quit_btn := Button.new()
	quit_btn.text = "Quit"
	quit_btn.pressed.connect(func(): get_tree().quit())
	_menu.add_child(quit_btn)

	_map_pick = OptionButton.new()
	for i in MAP_NAMES.size():
		_map_pick.add_item("Map: " + MAP_NAMES[i], i)
	_map_pick.select(_map)
	_map_pick.item_selected.connect(func(i: int): _map = i)
	_menu.add_child(_map_pick)

	# Direct connect by IP (LAN / port-forwarded) and solo tools, folded away.
	var more := Button.new()
	more.text = "Direct connect (LAN) and tools  \u25b8"
	more.flat = true
	more.alignment = HORIZONTAL_ALIGNMENT_LEFT
	_menu.add_child(more)
	var lan := VBoxContainer.new()
	lan.visible = false
	_menu.add_child(lan)
	more.pressed.connect(func():
		lan.visible = not lan.visible
		more.text = "Direct connect (LAN) and tools  " + ("\u25be" if lan.visible else "\u25b8"))

	var lan_host := Button.new()
	lan_host.text = "Host direct (port %d)" % Net.DEFAULT_PORT
	lan_host.pressed.connect(func(): _report(Net.host()))
	lan.add_child(lan_host)

	_addr = LineEdit.new()
	_addr.placeholder_text = "Host address, e.g. 192.168.1.20"
	_addr.text = "127.0.0.1"
	lan.add_child(_addr)

	var join_btn := Button.new()
	join_btn.text = "Join direct"
	join_btn.pressed.connect(func(): _report(Net.join(_addr.text)))
	lan.add_child(join_btn)

	var solo_btn := Button.new()
	solo_btn.text = "Play solo (offline)"
	solo_btn.pressed.connect(_play_solo)
	lan.add_child(solo_btn)

	var nt_btn := Button.new()
	nt_btn.text = "Net Test (lag sim + overlay, F3 / F4)"
	nt_btn.pressed.connect(start_net_test)
	lan.add_child(nt_btn)

	var lookdev_btn := Button.new()
	lookdev_btn.text = "Look-dev: night plot"
	lookdev_btn.pressed.connect(_open_lookdev)
	_menu.add_child(lookdev_btn)
	var lookdev_vr_btn := Button.new() # (#105)
	lookdev_vr_btn.text = "Look-dev: night plot (VR)"
	lookdev_vr_btn.pressed.connect(_open_lookdev_vr)
	_menu.add_child(lookdev_vr_btn)

	var perf_btn := Button.new()
	perf_btn.text = "Gym: night plot performance"
	perf_btn.pressed.connect(_open_perf_gym)
	_menu.add_child(perf_btn)

	var yard_btn := Button.new()
	yard_btn.text = "Physics test yard (solo)"
	yard_btn.pressed.connect(_open_test_yard)
	lan.add_child(yard_btn)

	var help := Label.new()
	help.text = "Click to lock the mouse  ·  WASD walk  ·  Shift jog  ·  Space jump\nhold left mouse at a grave to dig  ·  hold E at the coffin to pry the lid\nstay out of the watchman\'s lantern  ·  Esc: pause menu (leave session, quit)"
	_menu.add_child(help)

	_status = Label.new()
	_status.text = "Not connected." if Net.steam_ready() else "Not connected. " + Net.steam_error
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_status.custom_minimum_size = Vector2(520, 0)
	layer.add_child(_status)
	_status.position = Vector2(24, 640)
	Net.status_changed.connect(func(t: String): _status.text = t)
	_build_code_panel(layer)

	var dot := ColorRect.new()
	dot.color = Color(0.9, 0.88, 0.82, 0.8)
	dot.size = Vector2(4, 4)
	dot.set_anchors_preset(Control.PRESET_CENTER)
	dot.position -= Vector2(2, 2)
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(dot)
	_hud = Label.new()
	_hud.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_hud.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_hud.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_hud.position -= Vector2(12, 8)
	_hud.modulate = Color(1, 1, 1, 0.6)
	_hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_hud)

	_pry_box = VBoxContainer.new()
	_pry_box.set_anchors_preset(Control.PRESET_CENTER)
	_pry_box.custom_minimum_size = Vector2(220, 0)
	_pry_box.position = Vector2(-110, 40)
	_pry_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pry_box.visible = false
	layer.add_child(_pry_box)
	_pry_label = Label.new()
	_pry_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_pry_box.add_child(_pry_label)
	_pry_bar = ProgressBar.new()
	_pry_bar.max_value = 1.0
	_pry_bar.show_percentage = false
	_pry_bar.custom_minimum_size = Vector2(220, 10)
	_pry_box.add_child(_pry_bar)
	_goal = Label.new()
	_goal.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_goal.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_goal.position.y = 24
	_goal.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_goal.add_theme_font_size_override("font_size", 22)
	_goal.add_theme_color_override("font_outline_color", Color(0, 0, 0))
	_goal.add_theme_constant_override("outline_size", 6)
	_goal.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_goal)
	_banked_label = Label.new()
	_banked_label.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_banked_label.position = Vector2(24, 24)
	_banked_label.add_theme_font_size_override("font_size", 20)
	_banked_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_banked_label.visible = false
	layer.add_child(_banked_label)
	_build_pause(layer)


## Esc in a session: Resume / Leave Session / Quit. The game keeps running underneath
## (it's online), you just stop sending input while the mouse is free.
func _build_pause(layer: CanvasLayer) -> void:
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.custom_minimum_size = Vector2(280, 0)
	panel.position = Vector2(-140, -90)
	panel.visible = false
	layer.add_child(panel)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	panel.add_child(box)
	var title := Label.new()
	title.text = "Paused"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(title)
	for item in [["Resume", _resume], ["Leave Session", _leave_session], ["Quit", func(): get_tree().quit()]]:
		var b := Button.new()
		b.text = item[0]
		b.custom_minimum_size = Vector2(0, 36)
		b.pressed.connect(item[1])
		box.add_child(b)
	_pause = panel


## Top-centre in an online session: the join code, Copy, and Invite (Steam overlay).
## Press Esc to free the mouse, then click.
func _build_code_panel(layer: CanvasLayer) -> void:
	_code_panel = PanelContainer.new()
	_code_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP, Control.PRESET_MODE_MINSIZE, 10)
	_code_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_code_panel.visible = false
	layer.add_child(_code_panel)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	_code_panel.add_child(row)
	_code_label = Label.new()
	_code_label.add_theme_font_size_override("font_size", 22)
	row.add_child(_code_label)
	_copy_btn = Button.new()
	_copy_btn.text = "Copy"
	_copy_btn.focus_mode = Control.FOCUS_NONE
	_copy_btn.pressed.connect(func():
		DisplayServer.clipboard_set(Net.join_code)
		_copy_btn.text = "Copied!"
		get_tree().create_timer(1.5).timeout.connect(func(): _copy_btn.text = "Copy"))
	row.add_child(_copy_btn)
	_invite_btn = Button.new()
	_invite_btn.text = "Invite (Steam)"
	_invite_btn.focus_mode = Control.FOCUS_NONE
	_invite_btn.pressed.connect(func(): Net.open_invite_dialog())
	row.add_child(_invite_btn)
	Net.join_code_changed.connect(func(_c: String): _refresh_code_panel())


func _refresh_code_panel() -> void:
	var online := Net.in_session and Net.join_code != ""
	_code_panel.visible = online
	if online:
		_code_label.text = "Join code: %s    Crew %d/%d" % [Net.join_code, multiplayer.get_peers().size() + 1, Net.MAX_PLAYERS]


func _input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_ESCAPE:
		if _local_player() == null:
			return
		if _pause.visible:
			_resume()
		else:
			_pause.visible = true
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		get_viewport().set_input_as_handled()


func _resume() -> void:
	_pause.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _leave_session() -> void:
	_pause.visible = false
	Net.leave("You left the session." if not Net.is_host() else "You left. The session ended for everyone.")


## Solo is the first night: the churchyard, starting with the boss's grave.
func _play_solo() -> void:
	_map = MapId.CHURCHYARD
	_map_pick.select(_map)
	_report(Net.host(_port))


## The solo look-dev night plot (open grave, dirt pile, lantern, wall, wagon).
func _open_lookdev() -> void:
	get_tree().change_scene_to_file("res://scenes/lookdev_plot.tscn")


## The look-dev night plot in a VR headset (#105): OpenXR on desktop, WebXR in a browser.
## OpenXR has to be switched on when the game starts, so on desktop (unless it already is) this
## restarts the game with --xr-mode on, straight into the plot in VR. Without a headset or
## runtime the plot says so and stays flat (VrRig).
func _open_lookdev_vr() -> void:
	var xr := XRServer.find_interface("OpenXR")
	if OS.has_feature("web") or (xr and xr.is_initialized()):
		VrRig.requested = true
		_open_lookdev()
		return
	var args := PackedStringArray()
	if OS.has_feature("editor"):
		args.append_array(["--path", ProjectSettings.globalize_path("res://")])
	args.append_array(["--xr-mode", "on", "--", "--lookdev", "--vr"])
	var pid := OS.create_process(OS.get_executable_path(), args)
	if pid <= 0:
		VrRig.requested = true # couldn't restart: open it here; it will say there's no headset
		_open_lookdev()
		return
	print("[VR] restarted with OpenXR on (pid %d)" % pid)
	get_tree().quit()


## The night-plot performance gym (#102): the look-dev plot with the VR budget readout.
func _open_perf_gym() -> void:
	get_tree().change_scene_to_file("res://scenes/perf_gym.tscn")


func _open_test_yard() -> void:
	get_tree().change_scene_to_file("res://scenes/test_yard.tscn")


func _report(err: Error) -> void:
	if err != OK:
		_status.text = "Network error: %s" % error_string(err)


func _handle_cmdline() -> void:
	var args := OS.get_cmdline_user_args()
	for a in args:
		if a == "--smoke":
			_smoke = true
		elif a == "--bot":
			_bot = true
		elif a.begins_with("--smoke-after="):
			_smoke_after = float(a.get_slice("=", 1))
		elif a.begins_with("--smoke-linger="):
			_smoke_linger = float(a.get_slice("=", 1))
		elif a.begins_with("--smoke-players="):
			_smoke_players = int(a.get_slice("=", 1))
		elif a.begins_with("--shot-delay="):
			_shot_delay = float(a.trim_prefix("--shot-delay="))
		elif a == "--wander":
			_wander = true
		elif a.begins_with("--port="):
			_port = int(a.trim_prefix("--port="))
		elif a == "--quit-when-alone":
			_quit_when_alone()
	if _smoke or _bot: # the bots dig, so they need the churchyard
		_map = MapId.CHURCHYARD
	# Real play gets the scripted first night (the boss's grave first); the bots dig other graves.
	_yard.first_night = not (_smoke or _bot)
	for a in args:
		if a == "--map=plot":
			_map = MapId.PLOT
		elif a == "--map=churchyard":
			_map = MapId.CHURCHYARD
	_map_pick.select(_map)
	for a in args:
		if a.begins_with("--capture-code="):
			var code := a.get_slice("=", 1)
			Net.session_started.connect(func(_h): Net.join_code = code; _refresh_code_panel.call_deferred(), CONNECT_DEFERRED)
	if args.has("--gym-perf"):
		_open_perf_gym.call_deferred()
		return
	if args.has("--lookdev") or args.has("--lookdev-ots"): # the look-dev plot runs its own --boot-check
		_open_lookdev.call_deferred()
		return
	if args.has("--boot-check"):
		_boot_check.call_deferred()
	for a in args:
		if a == "--host":
			_report(Net.host(_port))
		elif a == "--net-test":
			start_net_test.call_deferred()
		elif a.begins_with("--join="):
			_report(Net.join(a.trim_prefix("--join=")))
		elif a == "--yard":
			_open_test_yard.call_deferred()
		elif a.begins_with("--screenshot="):
			_screenshot_later(a.trim_prefix("--screenshot="))
		elif a == "--view=plot":
			_view_cam = Camera3D.new()
			_view_cam.fov = 50
			add_child(_view_cam)
			_view_cam.look_at_from_position(TestPlot.ORIGIN + Vector3(17, 15, 24), TestPlot.ORIGIN + Vector3(0, 0, -2))
	if _smoke:
		get_tree().create_timer(_smoke_after + maxf(_smoke_linger, 3.0) + 12.0).timeout.connect(func(): _smoke_fail("timed out"))


# --- players -----------------------------------------------------------------

func _spawn_player(data: Variant) -> Node:
	var id: int = data[0]
	var slot: int = data[1]
	var map: int = data[2] if data.size() > 2 else MapId.CHURCHYARD
	var p := Player.new()
	p.setup(id, COLORS[slot % COLORS.size()], "Player %d" % (slot + 1))
	if data.size() > 3:
		p.position = data[3]
	elif map == MapId.PLOT:
		p.position = TestPlot.spawn_point(slot)
	else:
		p.position = ChurchyardMap.SPAWN + Vector3(-2.5 + slot * 1.0, 0.0, 0.0)
	p.set_meta("spawn_pos", p.position)
	if id == multiplayer.get_unique_id():
		p.tree_entered.connect(_on_local_player_spawned.bind(p), CONNECT_ONE_SHOT | CONNECT_DEFERRED)
	return p


func _host_spawn(id: int) -> void:
	var used := _slots.values()
	var slot := 0
	while slot in used:
		slot += 1
	_slots[id] = slot
	_spawner.spawn([id, slot, _map, _free_spawn_point(slot)])


## Host: where a (possibly late) joiner appears: the first spawn point nobody is standing
## on, starting from their own slot's point. Everyone already in keeps their real place
## (the spawner replays them to the joiner with their current synced position).
func _free_spawn_point(slot: int) -> Vector3:
	var points: Array[Vector3] = []
	if _map == MapId.PLOT:
		for i in TestPlot.SPAWNS.size():
			points.append(TestPlot.spawn_point(slot + i))
	else:
		for i in Net.MAX_PLAYERS:
			points.append(ChurchyardMap.SPAWN + Vector3(-2.5 + ((slot + i) % Net.MAX_PLAYERS) * 1.0, 0.0, 0.0))
	for pt in points:
		var taken := false
		for p in _players.get_children():
			if Vector2(p.position.x - pt.x, p.position.z - pt.z).length() < 0.9:
				taken = true
				break
		if not taken:
			return pt
	return points[0] + Vector3(randf_range(-1, 1), 0.5, randf_range(-1, 1))


func _on_local_player_spawned(p: Node3D) -> void:
	if _bot:
		p.bot_input = _bot_drive
	elif _wander:
		p.bot_input = _wander_drive
	_spawn_pos = p.position
	# First night in the churchyard: arrive looking at the boss's marked grave.
	if _yard.first_night and _yard.banked_count() == 0 and absf(p.position.x) < 100.0 and absf(p.position.z) < 75.0:
		var d: Vector3 = _yard.grave_position(Churchyard.BOSS_GRAVE) - p.position
		p.look_yaw = atan2(-d.x, -d.z)
		p.look_pitch = -0.12


func _local_player() -> Node3D:
	return _players.get_node_or_null("Player_%d" % multiplayer.get_unique_id())


func _physics_process(_delta: float) -> void:
	var me := _local_player()
	if me:
		_eye_prev = _eye_cur if _eye_cur != Vector3.INF else me.eye_position()
		_eye_cur = me.eye_position()
	else:
		_eye_prev = Vector3.INF
		_eye_cur = Vector3.INF


func _process(_delta: float) -> void:
	if _view_cam:
		_view_cam.make_current()
		return
	var me := _local_player()
	_hud.text = ""
	_pry_box.visible = false
	if me:
		# Eyes (or the arm's pivot), smoothed between physics ticks; look straight
		# from input so turning never waits on the network.
		var head: Vector3 = me.smoothed_position() + Vector3(0, me.eye_height() + (0.15 if CAM_DISTANCE > 0.0 else 0.0), 0)
		var right := Vector3(cos(me.look_yaw), 0, -sin(me.look_yaw))
		_arm.add_excluded_object(me.get_rid())
		_arm.global_position = head + right * CAM_SHOULDER
		_arm.rotation = Vector3(clampf(me.look_pitch, CAM_PITCH.x, CAM_PITCH.y), me.look_yaw, 0)
		if not _follow.current:
			_follow.make_current()
		if _pause.visible and me.mouse_captured(): # clicked back into the game
			_pause.visible = false
		_hud.text = "%.1f m/s  %s" % [me.speed, "grounded" if me.grounded else "airborne"]
		# Standing at an exposed, unopened coffin: prompt + pry progress (host-owned).
		var coffin: int = _yard.coffin_near(me.global_position, Player.DIG_REACH)
		var grave: int = _yard.grave_near(me.global_position, Player.DIG_REACH)
		_pry_box.visible = coffin >= 0 or grave >= 0
		if coffin >= 0:
			_pry_bar.value = _yard.pry[coffin]
			_pry_label.text = "Prying the lid..." if me.prying else "Coffin exposed. Hold E to pry the lid"
		elif grave >= 0 and not _yard.may_dig(grave):
			_pry_bar.value = 0.0
			_pry_label.text = "Not this one: the boss wants the marked grave first"
		elif grave >= 0:
			# Same prompt + bar, for the dig (host-owned depth, ~40 s solo).
			_pry_bar.value = _yard.depths[grave]
			_pry_label.text = "Digging..." if me.digging else "Hold left mouse to dig"
		_update_first_night(me, _delta)
		_update_man_down(me)
		if not me.mouse_captured() and not _pause.visible:
			_hud.text += "\nClick to look around: WASD walk, Shift jog, Space jump, hold left mouse to dig, Esc pause"
		# Input -> replicated-state latency probe (client): first time our own body
		# moves after we started sending movement.
		if _input_latency_ms < 0 and _input_t0 >= 0 and _spawn_pos != Vector3.INF \
				and me.position.distance_to(_spawn_pos) > 0.01:
			_input_latency_ms = (Time.get_ticks_usec() - _input_t0) / 1000.0
	elif not _overview.current:
		_overview.make_current()
	if not me:
		_goal.text = ""
		_banked_label.visible = false


## Man down: the downed player is told to wait for a drag; everyone else is told who's
## down and where, and walked through dragging them to the wagon.
func _update_man_down(me: Node3D) -> void:
	var crew := get_tree().get_nodes_in_group("crew")
	var flat := func(a: Vector3, b: Vector3) -> int: return roundi(Vector2(a.x - b.x, a.z - b.z).length())
	if me.downed:
		_pry_box.visible = false
		if crew.size() > 1:
			_goal.text = "%s\nYou're down. A mate has to drag you to the wagon (%d m)." \
				% [me.down_reason, flat.call(me.ragdoll_torso(), ChurchyardMap.WAGON)]
		else:
			_goal.text = "%s\nYou're down. With nobody to drag you back, you'll come round at the wagon." % me.down_reason
		return
	var mate: Node3D = null
	var best := INF
	for p in crew:
		if p != me and p.downed:
			var d: float = me.global_position.distance_to(p.ragdoll_torso())
			if d < best:
				best = d
				mate = p
	if mate == null:
		return
	var who: String = mate.display_name()
	var torso: Vector3 = mate.ragdoll_torso()
	if me.dragging and best < 3.0:
		_goal.text = "Keep holding E: carry %s to the wagon by the gate (%d m)" % [who, flat.call(torso, ChurchyardMap.WAGON)]
	elif best <= Churchyard.DRAG_REACH:
		_goal.text = "%s is down! Hold E to grab them" % who
	else:
		_goal.text = "%s is down! Get to them (%d m) and carry them to the wagon" % [who, flat.call(torso, me.global_position)]


## First night prompts, worked out from replicated state (so they're right for every player):
## walk to the boss's grave -> dig -> pry the lid -> grab the body -> carry it to the wagon.
func _update_first_night(me: Node3D, delta: float) -> void:
	var on_yard := absf(me.global_position.x) < 100.0 and absf(me.global_position.z) < 75.0 # inside the churchyard walls
	var banked: int = _yard.banked_count()
	_banked_label.visible = on_yard
	_banked_label.text = "Bodies banked: %d\nTrinkets: %d" % [banked, _yard.loot_total]
	if banked > _banked_seen:
		_banked_flash = 6.0
	_banked_seen = banked
	_banked_flash = maxf(0.0, _banked_flash - delta)
	_boss_marker.visible = on_yard and banked == 0
	if not on_yard:
		_goal.text = ""
		return
	var boss := Churchyard.BOSS_GRAVE
	var bpos: Vector3 = _yard.grave_position(boss)
	var wagon := ChurchyardMap.WAGON
	var flat := func(a: Vector3, b: Vector3) -> float: return Vector2(a.x - b.x, a.z - b.z).length()
	if _banked_flash > 0.0:
		_goal.text = "Body banked at the wagon! The boss is pleased.\nDig another grave, or haul what you have before dawn."
	elif banked > 0:
		_goal.text = ""
	elif me.dragging:
		var held: int = _yard.body_near(me.global_position, 3.0)
		var bp: Vector3 = _yard.body_position(held) if held >= 0 else me.global_position
		_goal.text = "Keep holding E and carry it to the wagon by the gate (%d m)" % roundi(flat.call(bp, wagon))
	elif _yard.bodies.size() > 0:
		var near: int = _yard.body_near(me.global_position)
		var any: int = near if near >= 0 else int(_yard.bodies.keys()[0])
		if near >= 0:
			_goal.text = "Hold E to grab the body"
		else:
			_goal.text = "Lid's off. Walk up to the body (%d m) and hold E to grab it" % roundi(flat.call(_yard.body_position(any), me.global_position))
	elif _yard.depths[boss] >= 1.0:
		_goal.text = "Coffin exposed. Stand at it and hold E to pry the lid"
	elif flat.call(me.global_position, bpos) <= Player.DIG_REACH:
		_goal.text = "The boss's grave. Hold left mouse to dig down to the coffin"
	else:
		_goal.text = "The boss wants the marked grave dug tonight. Walk to it (%d m)" % roundi(flat.call(me.global_position, bpos))


## A tall lantern-lit post and a floating sign over the boss's grave, until the first body is banked.
func _make_boss_marker(at: Vector3) -> Node3D:
	var m := Node3D.new()
	m.name = "BossMarker"
	m.position = at + Vector3(0.9, 0, -1.3)
	var post := MeshInstance3D.new()
	var pm := BoxMesh.new()
	pm.size = Vector3(0.12, 2.6, 0.12)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.35, 0.27, 0.18)
	pm.material = mat
	post.mesh = pm
	post.position.y = 1.3
	m.add_child(post)
	var light := OmniLight3D.new()
	light.position.y = 2.7
	light.light_color = Color(1.0, 0.72, 0.4)
	light.light_energy = 2.2
	light.omni_range = 7.0
	m.add_child(light)
	var sign := Label3D.new()
	sign.text = "THE BOSS'S GRAVE"
	sign.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sign.no_depth_test = true
	sign.fixed_size = true
	sign.pixel_size = 0.0012
	sign.font_size = 28
	sign.outline_size = 8
	sign.modulate = Color(1.0, 0.85, 0.55)
	sign.position.y = 3.2
	m.add_child(sign)
	m.visible = false
	return m


func _bot_drive(p: Node3D) -> Array:
	# Host digs grave 0, client digs grave 1 (the two nearest the gate).
	var target := BOT_GRAVES[0] if multiplayer.is_server() else BOT_GRAVES[1]
	var gp: Vector3 = _yard.grave_position(target) + Vector3(0, 0, 1.2)
	var to := Vector3(gp.x - p.position.x, 0, gp.z - p.position.z)
	var move := Vector2.ZERO
	var dig := false
	if to.length() > 0.4:
		move = Vector2(to.x, to.z).normalized()
	else:
		dig = true
	if _input_t0 < 0 and move != Vector2.ZERO:
		_input_t0 = Time.get_ticks_usec()
	return [move, dig]


## Net Test's stand-in mate: walk circles round the spawn, jog now and then, hop.
func _wander_drive(p: Node3D) -> Dictionary:
	var t := Time.get_ticks_msec() / 1000.0
	var centre := _spawn_pos + Vector3(0, 0, -5.0)
	var off := Vector3(p.position.x - centre.x, 0, p.position.z - centre.z)
	var r := off.length()
	var tangent := Vector3(-off.z, 0, off.x).normalized() if r > 0.01 else Vector3.RIGHT
	var dir := (tangent + off.normalized() * clampf((4.0 - r) * 0.5, -1.0, 1.0)).normalized()
	return {"yaw": 0.0, "mx": dir.x, "mz": -dir.z, "sprint": fmod(t, 6.0) > 4.0,
		"jumps": int(t / 3.0), "dig": false, "use": false}


# --- Net Test ------------------------------------------------------------------------

## Net Test: a hidden host runs in the background (its crewman wanders in circles as a
## stand-in mate) and this window joins it as a client through the lag simulator, so you
## see what a client sees: the smoothed crewmen, the ghosts, the corrections. A real mate
## can join the same session at this machine's address, port NET_TEST_PORT.
func start_net_test() -> void:
	if _net_test_joining:
		return
	_net_test_joining = true
	_stop_net_test_host()
	_menu.visible = false
	_status.text = "Net Test: starting the background host..."
	var args := PackedStringArray()
	if not OS.has_feature("template"): # running from the editor binary: point it at the project
		args.append_array(["--path", ProjectSettings.globalize_path("res://")])
	args.append_array(["--headless", "--quiet", "--", "--host", "--wander", "--port=%d" % NET_TEST_PORT,
		"--map=%s" % ("plot" if _map == MapId.PLOT else "churchyard"), "--quit-when-alone"])
	_net_test_pid = OS.create_process(OS.get_executable_path(), args)
	if _net_test_pid <= 0:
		_net_test_failed("could not start the background host")
		return
	Net.lag_enabled = true
	for attempt in 12:
		await get_tree().create_timer(0.75).timeout
		Net.join("127.0.0.1:%d" % NET_TEST_PORT)
		var t := 0.0
		while t < 2.0 and not Net.in_session and multiplayer.multiplayer_peer.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTING:
			await get_tree().process_frame
			t += get_process_delta_time()
		if Net.in_session:
			_net_test_joining = false
			_status.text = "Net Test: joined the background host. F4 = network panel, F3 = overlay."
			Net.overlay.show_tuning(true)
			Net.overlay.set_ghosts(true)
			return
	_net_test_failed("the background host never answered")


func _net_test_failed(why: String) -> void:
	_net_test_joining = false
	Net.lag_enabled = false
	_stop_net_test_host()
	_menu.visible = true
	_status.text = "Net Test failed: %s." % why


func _stop_net_test_host() -> void:
	if _net_test_pid > 0 and OS.is_process_running(_net_test_pid):
		OS.kill(_net_test_pid)
	_net_test_pid = 0


func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_PREDELETE:
		_stop_net_test_host()


func _quit_when_alone() -> void:
	var had_client := false
	var waited := 0.0
	while true:
		await get_tree().create_timer(0.5).timeout
		waited += 0.5
		var n := multiplayer.get_peers().size() if Net.in_session else 0
		had_client = had_client or n > 0
		if (had_client and n == 0) or (not had_client and waited > 30.0):
			print("[Main] no clients left, background host quitting")
			get_tree().quit(0)
			return


# --- session events ----------------------------------------------------------

func _on_session_started(is_host: bool) -> void:
	_menu.visible = false
	if is_host:
		_status.text = "Hosting. Waiting for a mate..."
		_slots.clear()
		_yard.reset()
		_host_spawn(1)
	else:
		_status.text = "Joined the host."
		_ping_loop()
	_refresh_code_panel()
	if _smoke:
		get_tree().create_timer(_smoke_after).timeout.connect(_smoke_check)


func _on_player_joined(id: int) -> void:
	if Net.is_host():
		_host_spawn(id)
		_status.text = "Crew: %d" % (multiplayer.get_peers().size() + 1)
	_refresh_code_panel()


func _on_player_left(id: int) -> void:
	if Net.is_host():
		_slots.erase(id)
		var p := _players.get_node_or_null("Player_%d" % id)
		if p:
			p.queue_free()
		_status.text = "Crew: %d" % (multiplayer.get_peers().size() + 1)
	_refresh_code_panel()


func _on_session_ended(reason: String) -> void:
	_pause.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	for p in _players.get_children():
		p.queue_free()
	if _net_test_joining:
		return # a Net Test join attempt that will be retried; keep the menu hidden
	if Net.lag_enabled: # leaving a Net Test session: stop its background host
		Net.lag_enabled = false
		_stop_net_test_host()
	_menu.visible = true
	_status.text = reason
	_refresh_code_panel()


# --- latency probe -------------------------------------------------------------

func _ping_loop() -> void:
	while Net.in_session and not Net.is_host():
		_ping.rpc_id(1, Time.get_ticks_usec())
		await get_tree().create_timer(0.5).timeout


@rpc("any_peer", "call_remote", "reliable")
func _ping(t: int) -> void:
	_pong.rpc_id(multiplayer.get_remote_sender_id(), t)


@rpc("authority", "call_remote", "reliable")
func _pong(t: int) -> void:
	_ping_ms.append((Time.get_ticks_usec() - t) / 1000.0)


# --- smoke test ----------------------------------------------------------------

func _smoke_check() -> void:
	var role := "host" if Net.is_host() else "client"
	var others := 0
	var all_moved := true
	for p in _players.get_children():
		if p.name != "Player_%d" % multiplayer.get_unique_id():
			others += 1
		var start: Vector3 = p.get_meta("spawn_pos", p.position)
		if Vector2(p.position.x, p.position.z).distance_to(Vector2(start.x, start.z)) < 1.0:
			all_moved = false
	var dug := 0
	for d in _yard.depths:
		if d > 0.01: # any digging at all (a grave takes ~40 s; this checks sync, not speed)
			dug += 1
	print("[Smoke:%s] players=%d others=%d all_moved=%s graves_dug=%d depths(%d,%d)=%.2f,%.2f"
			% [role, _players.get_child_count(), others, all_moved, dug, BOT_GRAVES[0], BOT_GRAVES[1],
			_yard.depths[BOT_GRAVES[0]], _yard.depths[BOT_GRAVES[1]]])
	if not Net.is_host():
		var avg := 0.0
		for x in _ping_ms:
			avg += x
		if _ping_ms.size() > 0:
			avg /= _ping_ms.size()
		print("[Smoke:client] rtt_avg_ms=%.1f samples=%d input_to_visible_ms=%.1f"
				% [avg, _ping_ms.size(), _input_latency_ms])
		if _input_latency_ms < 0 or _input_latency_ms > 100.0:
			_smoke_fail("input-to-visible latency %.1f ms" % _input_latency_ms)
			return
	if _players.get_child_count() < _smoke_players or not all_moved or dug < 2:
		_smoke_fail("state not in sync")
		return
	print("SMOKE PASS (%s)" % role)
	# Client leaves first; host lingers so the client's last frames arrive.
	var linger := _smoke_linger if _smoke_linger >= 0.0 else (3.0 if Net.is_host() else 0.5)
	get_tree().create_timer(linger).timeout.connect(func(): get_tree().quit(0))


func _boot_check() -> void:
	print("BOOT CHECK start %s" % BuildInfo.text())
	get_tree().create_timer(20.0).timeout.connect(func():
		print("BOOT CHECK FAIL: timed out")
		get_tree().quit(1))
	var err := Net.host()
	if err != OK:
		print("BOOT CHECK FAIL: could not host (%s)" % error_string(err))
		get_tree().quit(1)
		return
	await get_tree().create_timer(3.0).timeout
	var me := _players.get_node_or_null("Player_1") as Node3D
	if me == null:
		print("BOOT CHECK FAIL: no crew member spawned")
		get_tree().quit(1)
		return
	var off := me.global_position - TestPlot.ORIGIN if _map == MapId.PLOT else Vector3.ZERO
	if _map == MapId.PLOT and Vector2(off.x, off.z).length() > 40.0:
		print("BOOT CHECK FAIL: crew member is not on the plot (%s)" % me.global_position)
		get_tree().quit(1)
		return
	if me.global_position.y < -5.0:
		print("BOOT CHECK FAIL: crew member fell through the ground (%s)" % me.global_position)
		get_tree().quit(1)
		return
	print("BOOT CHECK PASS map=%s pos=%s version=%s" % [MAP_NAMES[_map], me.global_position.snapped(Vector3.ONE * 0.01), BuildInfo.text()])
	get_tree().quit(0)


func _smoke_fail(why: String) -> void:
	print("SMOKE FAIL: %s" % why)
	get_tree().quit(1)


func _screenshot_later(path: String) -> void:
	await get_tree().create_timer(_shot_delay).timeout
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(path)
	print("[Main] screenshot saved: %s" % path)
	if not _smoke:
		get_tree().quit(0)
