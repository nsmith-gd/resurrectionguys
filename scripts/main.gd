extends Node3D
## Main scene: greybox churchyard + a bare connect menu.
##
## Command-line (after `--`):
##   --host            host immediately
##   --join=ADDR       join ADDR (ip or ip:port) immediately
##   --smoke           headless self-test: exit 0 once a peer is connected,
##                     exit 1 after a timeout. Used by tools/check.sh.
##   --yard            jump straight into the solo physics test yard
##   --screenshot=PATH save a PNG of the window after ~1.5s and quit (captures).

var _menu: Control
var _status: Label
var _addr: LineEdit
var _smoke := false


func _ready() -> void:
	_build_world()
	_build_menu()
	Net.session_started.connect(_on_session_started)
	Net.session_ended.connect(_on_session_ended)
	Net.player_joined.connect(_on_player_joined)
	_handle_cmdline()


func _build_world() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.03, 0.04, 0.07)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.25, 0.28, 0.4)
	e.ambient_light_energy = 0.6
	env.environment = e
	add_child(env)

	var moon := DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-55, 30, 0)
	moon.light_color = Color(0.7, 0.75, 1.0)
	moon.light_energy = 0.5
	add_child(moon)

	# Ground: 40x40 m churchyard placeholder.
	var ground := StaticBody3D.new()
	ground.name = "Ground"
	var mesh := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(40, 40)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.18, 0.22, 0.12)
	plane.material = mat
	mesh.mesh = plane
	ground.add_child(mesh)
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(40, 0.2, 40)
	col.shape = box
	col.position.y = -0.1
	ground.add_child(col)
	add_child(ground)

	var cam := Camera3D.new()
	cam.name = "OverviewCamera"
	cam.position = Vector3(0, 18, 18)
	cam.rotation_degrees = Vector3(-45, 0, 0)
	add_child(cam)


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

	var host_btn := Button.new()
	host_btn.text = "Host (port %d)" % Net.DEFAULT_PORT
	host_btn.pressed.connect(func(): _report(Net.host()))
	_menu.add_child(host_btn)

	_addr = LineEdit.new()
	_addr.placeholder_text = "Host address, e.g. 192.168.1.20"
	_addr.text = "127.0.0.1"
	_menu.add_child(_addr)

	var join_btn := Button.new()
	join_btn.text = "Join"
	join_btn.pressed.connect(func(): _report(Net.join(_addr.text)))
	_menu.add_child(join_btn)

	var yard_btn := Button.new()
	yard_btn.text = "Physics test yard (solo)"
	yard_btn.pressed.connect(_open_test_yard)
	_menu.add_child(yard_btn)

	_status = Label.new()
	_status.text = "Not connected."
	layer.add_child(_status)
	_status.position = Vector2(24, 680)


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
	for a in args:
		if a == "--host":
			_report(Net.host())
		elif a.begins_with("--join="):
			_report(Net.join(a.trim_prefix("--join=")))
		elif a == "--yard":
			_open_test_yard.call_deferred()
		elif a.begins_with("--screenshot="):
			_screenshot_later(a.trim_prefix("--screenshot="))
	if _smoke:
		get_tree().create_timer(10.0).timeout.connect(func():
			print("SMOKE FAIL: no peer connected within 10s")
			get_tree().quit(1))


func _on_session_started(is_host: bool) -> void:
	_menu.visible = false
	_status.text = "Hosting. Waiting for a mate..." if is_host else "Joined the churchyard."
	if _smoke and not is_host:
		# Stay connected long enough for the host to see us too.
		get_tree().create_timer(2.0).timeout.connect(_smoke_pass)


func _on_player_joined(_id: int) -> void:
	if Net.is_host():
		_status.text = "Crew: %d" % (multiplayer.get_peers().size() + 1)
		if _smoke:
			# Give the client a moment to see the connection too.
			get_tree().create_timer(1.0).timeout.connect(_smoke_pass)


func _on_session_ended(reason: String) -> void:
	_menu.visible = true
	_status.text = reason


func _smoke_pass() -> void:
	print("SMOKE PASS (%s)" % ("host" if Net.is_host() else "client"))
	get_tree().quit(0)


func _screenshot_later(path: String) -> void:
	await get_tree().create_timer(1.5).timeout
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(path)
	print("[Main] screenshot saved: %s" % path)
	get_tree().quit(0)
