extends Node3D
## Look-dev night plot (solo, blockout shapes only): one open grave sized to the crew body
## (1.9 m long, 1.45 m deep: shoulder-deep on the 1.8 m crew), its dirt pile with a shovel stuck
## in it, four headstones, a lantern on a post, an 11 m stretch of churchyard wall, and the
## wagon at the plot edge about 4 m of open ground from the grave's foot.
## The crew is the FirstPersonPlayer (WASD, Shift, Space, mouse look). Jump while facing the
## grave side to pull yourself out. Esc frees the mouse, Backspace returns to the main menu.
## Reach it from the main menu ("Look-dev: night plot") or with --lookdev.
## With --boot-check it checks itself and quits: "LOOKDEV CHECK PASS" (exit 0) or FAIL (exit 1).

# Layout (metres). Ground top is y = 0; the grave is centred on the origin, long along Z,
# headstone at the north (-Z) end, the wagon to the south.
const GRAVE_LEN := 1.9
const GRAVE_WIDTH := 0.9
const GRAVE_DEPTH := 1.45
const WAGON_GAP := 4.0  # open ground from the grave's foot to the wagon's near side
const WAGON_SIZE := Vector3(1.6, 1.0, 3.4) # x across, bed height, z along
const WALL_LEN := 11.0
const WALL_Z := -4.2
const PLOT_HALF := 15.0
const GROUND_THICK := 3.0

var player: FirstPersonPlayer


func wagon_centre() -> Vector3:
	return Vector3(0.4, 0, GRAVE_LEN * 0.5 + WAGON_GAP + WAGON_SIZE.z * 0.5)


func spawn_point() -> Vector3:
	return Vector3(-3.2, 0, 3.0)


func _ready() -> void:
	_env()
	_build()
	player = FirstPersonPlayer.new()
	player.name = "Player"
	add_child(player)
	player.global_position = spawn_point()
	player.set_look(deg_to_rad(-38.0), deg_to_rad(-12.0)) # looking at the grave and its lantern
	player.lantern.visible = false # the post lantern is the only warm light in the look-dev plot
	_crew_body()
	_ots_setup()
	if OS.get_cmdline_user_args().has("--lookdev-ots"):
		set_ots(true)
	var hud := PlayerHud.new()
	hud.player = player
	add_child(hud)
	var tag := Label.new()
	tag.text = "Look-dev: night plot  ·  V: over-the-shoulder / first person  ·  F2: greyscale value check  ·  jump at the grave side to climb out  ·  Backspace: main menu"
	tag.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	tag.position = Vector2(16, -36)
	tag.modulate = Color(1, 1, 1, 0.55)
	hud.add_child(tag)
	_grey_view()
	if OS.get_cmdline_user_args().has("--boot-check"):
		_boot_check.call_deferred()
	elif DisplayServer.get_name() != "headless":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_V:
		set_ots(not is_ots())
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F2:
		set_greyscale(not is_greyscale())
	elif event is InputEventKey and event.pressed and event.keycode == KEY_BACKSPACE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		get_tree().change_scene_to_file("res://scenes/main.tscn")
	elif event is InputEventMouseButton and event.pressed and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		get_viewport().set_input_as_handled()


## Packaged-build smoke: the scene loaded, the crew stands on the ground, and dropping them into
## the grave lands them on its floor with head and shoulders above the rim.
func _boot_check() -> void:
	for i in 30:
		await get_tree().physics_frame
	var fails: Array[String] = []
	for n in ["Grave", "DirtPile", "Shovel", "Lantern", "Wall", "Wagon", "SwatchBoard"]:
		if not has_node(n):
			fails.append("missing " + n)
	var lights: Array[String] = []
	for l in find_children("*", "Light3D", true, false):
		if l.is_visible_in_tree():
			lights.append(l.name)
	lights.sort()
	if lights != ["LanternLight", "Moon"]:
		fails.append("lights should be just the moon and the lantern, got %s" % [lights])
	set_ots(true)
	await get_tree().process_frame
	if not _ots_cam.current or _ots_cam.global_position.distance_to(player.global_position) < 1.0:
		fails.append("over-the-shoulder camera didn't take over")
	set_ots(false)
	if not has_node("GreyView"):
		fails.append("no F2 greyscale view")
	if not player.is_on_floor() or absf(player.global_position.y) > 0.05:
		fails.append("crew not standing on the ground (y=%.2f)" % player.global_position.y)
	player.global_position = Vector3(0, 0.2, 0.3)
	for i in 60:
		await get_tree().physics_frame
	var floor_y := player.global_position.y
	if not player.is_on_floor() or absf(floor_y + GRAVE_DEPTH) > 0.05:
		fails.append("crew didn't land on the grave floor (y=%.2f)" % floor_y)
	var head_above := floor_y + FirstPersonPlayer.HEIGHT
	print("LOOKDEV CHECK %s scene=night_plot grave=%.2fx%.2f m deep=%.2f m crew_floor_y=%.2f head_above_rim=%.2f m wagon_gap=%.1f m%s" % [
		"PASS" if fails.is_empty() else "FAIL", GRAVE_LEN, GRAVE_WIDTH, GRAVE_DEPTH, floor_y, head_above, WAGON_GAP,
		"" if fails.is_empty() else " problems=" + ", ".join(fails)])
	get_tree().quit(0 if fails.is_empty() else 1)


## Lighting (#57): one cool moon, a blue-black sky and ambient, and the one warm lantern pool
## (added in _build). Nothing else lights the plot: the crew's hand lantern is off here.
const MOON_ENERGY := 0.75
const AMBIENT := Color("#1d2852")   # blue-black fill: shadows stay readable on a dark screen
const AMBIENT_ENERGY := 0.9
const LANTERN_ENERGY := 4.0
const LANTERN_RANGE := 3.0          # from 1.6 m up: a pool about 4.8 m across on the ground
const LANTERN_ATTENUATION := 0.45   # flat-ish pool with a clear edge, not a long fade

func _env() -> void:
	var we := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = NightPalette.VOID
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = AMBIENT
	e.ambient_light_energy = AMBIENT_ENERGY
	e.fog_enabled = true
	e.fog_light_color = NightPalette.VOID
	e.fog_density = 0.035
	we.environment = e
	add_child(we)
	var moon := DirectionalLight3D.new()
	moon.name = "Moon"
	moon.rotation_degrees = Vector3(-50, 35, 0)
	moon.light_color = NightPalette.MOON
	moon.light_energy = MOON_ENERGY
	moon.shadow_enabled = true
	add_child(moon)


func _box(parent: Node3D, center: Vector3, size: Vector3, mat: StandardMaterial3D, solid := true, rot := Vector3.ZERO) -> Node3D:
	var n: Node3D = StaticBody3D.new() if solid else Node3D.new()
	n.position = center
	n.rotation = rot
	if solid:
		var col := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = size
		col.shape = shape
		n.add_child(col)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	n.add_child(mi)
	parent.add_child(n)
	return n


func _group(n: String) -> Node3D:
	var g := Node3D.new()
	g.name = n
	add_child(g)
	return g


func _build() -> void:
	# Every surface is one of the 8 night-palette colours with its own surface cue (NightPalette).
	var P := NightPalette
	var grass := P.material("turf", "turf", P.TURF)
	var dirt := P.material("dirt", "dirt", P.DIRT)
	var dark := P.material("pit", "dirt", P.shade(P.DIRT, 0.6))     # grave floor: dirt in shadow
	var stone := P.material("stone", "stone", P.STONE)
	var wallm := P.material("wall", "stone", P.shade(P.STONE, 0.72)) # old wall: weathered headstone stone
	var wood := P.material("wood", "wood", P.WOOD)
	var iron := P.flat("iron", P.VOID)                               # bare iron reads as the night void

	# Ground: four slabs around the grave's hole, so the grave is a real pit you can stand in.
	var gx := GRAVE_WIDTH * 0.5
	var gz := GRAVE_LEN * 0.5
	var ground := _group("Ground")
	var h := GROUND_THICK
	_box(ground, Vector3(0, -h * 0.5, (-PLOT_HALF - gz) * 0.5), Vector3(PLOT_HALF * 2, h, PLOT_HALF - gz), grass)
	_box(ground, Vector3(0, -h * 0.5, (PLOT_HALF + gz) * 0.5), Vector3(PLOT_HALF * 2, h, PLOT_HALF - gz), grass)
	_box(ground, Vector3((-PLOT_HALF - gx) * 0.5, -h * 0.5, 0), Vector3(PLOT_HALF - gx, h, GRAVE_LEN), grass)
	_box(ground, Vector3((PLOT_HALF + gx) * 0.5, -h * 0.5, 0), Vector3(PLOT_HALF - gx, h, GRAVE_LEN), grass)

	# The open grave: floor at -GRAVE_DEPTH; the slab sides are its walls (darker inner liner).
	var grave := _group("Grave")
	_box(grave, Vector3(0, -GRAVE_DEPTH - (h - GRAVE_DEPTH) * 0.5, 0), Vector3(GRAVE_WIDTH, h - GRAVE_DEPTH, GRAVE_LEN), dark)
	for side in [-1, 1]:
		_box(grave, Vector3(side * (gx + 0.005), -GRAVE_DEPTH * 0.5, 0), Vector3(0.01, GRAVE_DEPTH, GRAVE_LEN), dirt, false)
		_box(grave, Vector3(0, -GRAVE_DEPTH * 0.5, side * (gz + 0.005)), Vector3(GRAVE_WIDTH, GRAVE_DEPTH, 0.01), dirt, false)

	# Dirt pile beside the grave (east), stepped so it reads as a heap; the shovel stuck in it.
	var pile := _group("DirtPile")
	_box(pile, Vector3(gx + 0.95, 0.22, 0), Vector3(1.2, 0.44, 2.0), dirt)
	_box(pile, Vector3(gx + 0.95, 0.55, 0.05), Vector3(0.8, 0.3, 1.3), dirt)
	_box(pile, Vector3(gx + 0.95, 0.78, 0.1), Vector3(0.45, 0.2, 0.7), dirt)
	var shovel := _group("Shovel")
	shovel.position = Vector3(gx + 1.0, 0.75, 0.25)
	shovel.rotation = Vector3(deg_to_rad(12), 0, deg_to_rad(-18))
	_box(shovel, Vector3(0, 0.55, 0), Vector3(0.04, 1.1, 0.04), wood, false)       # shaft
	_box(shovel, Vector3(0, 1.12, 0), Vector3(0.16, 0.04, 0.04), wood, false)      # D-grip
	_box(shovel, Vector3(0, -0.12, 0), Vector3(0.22, 0.28, 0.02), iron, false)     # blade, half buried

	# Four headstones: the open grave's own, and three on filled graves along the plot.
	var stones := _group("Headstones")
	_box(stones, Vector3(0, 0.5, -gz - 0.15), Vector3(0.7, 1.0, 0.16), stone)
	var lean := [3.0, -4.0, 2.0]
	var spots := [Vector3(-2.2, 0, 0.0), Vector3(-4.4, 0, 0.2), Vector3(2.9, 0, -0.1)]
	for k in spots.size():
		var spot: Vector3 = spots[k]
		_box(stones, spot + Vector3(0, 0.42, -gz - 0.15), Vector3(0.6, 0.84, 0.15), stone, true, Vector3(0, 0, deg_to_rad(lean[k])))
		_box(stones, spot + Vector3(0, 0.08, 0), Vector3(0.8, 0.16, GRAVE_LEN), dirt) # filled grave mound

	# Lantern on a post at the grave's head corner.
	var lant := _group("Lantern")
	lant.position = Vector3(-gx - 0.45, 0, -gz + 0.2)
	_box(lant, Vector3(0, 0.9, 0), Vector3(0.08, 1.8, 0.08), wood)
	_box(lant, Vector3(0.18, 1.78, 0), Vector3(0.36, 0.05, 0.05), wood, false)
	_box(lant, Vector3(0.32, 1.6, 0), Vector3(0.16, 0.24, 0.16), NightPalette.flat("glass", NightPalette.LANTERN, 2.0), false)
	var light := OmniLight3D.new()
	light.position = Vector3(0.32, 1.6, 0)
	light.light_color = NightPalette.LANTERN
	light.name = "LanternLight"
	light.light_energy = LANTERN_ENERGY
	light.omni_range = LANTERN_RANGE
	light.omni_attenuation = LANTERN_ATTENUATION
	light.shadow_enabled = true
	lant.add_child(light)

	# An 11 m stretch of churchyard wall behind the graves (north), with a coping course.
	var wall := _group("Wall")
	_box(wall, Vector3(0, 0.7, WALL_Z), Vector3(WALL_LEN, 1.4, 0.45), wallm)
	_box(wall, Vector3(0, 1.45, WALL_Z), Vector3(WALL_LEN + 0.1, 0.1, 0.6), stone, false)

	# The wagon at the plot edge: bed, side boards, four wheels, shafts.
	var wagon := _group("Wagon")
	wagon.position = wagon_centre()
	var wsz := WAGON_SIZE
	_box(wagon, Vector3(0, 0.55, 0), Vector3(wsz.x - 0.2, 0.7, wsz.z - 0.4), wood)                    # body under the bed
	_box(wagon, Vector3(0, wsz.y, 0), Vector3(wsz.x, 0.12, wsz.z), wood, false)                      # bed
	for sx in [-1, 1]:
		_box(wagon, Vector3(sx * (wsz.x * 0.5 - 0.04), wsz.y + 0.25, 0), Vector3(0.08, 0.45, wsz.z), wood, false)
		for sz in [-1, 1]:
			var wh := MeshInstance3D.new()
			var cy := CylinderMesh.new()
			cy.top_radius = 0.55
			cy.bottom_radius = 0.55
			cy.height = 0.08
			cy.material = iron
			wh.mesh = cy
			wh.rotation.z = PI * 0.5
			wh.position = Vector3(sx * (wsz.x * 0.5 + 0.06), 0.55, sz * 1.1)
			wagon.add_child(wh)
	for sx in [-0.45, 0.45]:
		_box(wagon, Vector3(sx, 0.4, wsz.z * 0.5 + 1.2), Vector3(0.07, 0.07, 2.6), wood, false, Vector3(deg_to_rad(12), 0, 0))

	_swatch_board()


## Material swatch board at the plot's west edge, along the wall: the four material cubes
## (dirt, stone, wood, cloth) twice, one set out in the moonlight and one set in the lantern's
## pool, on a dirt plinth. Labels name each half.
const BOARD_Z := -2.4
const BOARD_LANTERN_X := -1.0 # centre of the set in the lantern pool
const BOARD_MOON_X := -8.0    # centre of the set out in the moonlight

func _swatch_board() -> void:
	var P := NightPalette
	var board := _group("SwatchBoard")
	var kinds := [["dirt", P.DIRT], ["stone", P.STONE], ["wood", P.WOOD], ["cloth", P.CLOTH]]
	for half in [["UNDER MOONLIGHT", BOARD_MOON_X], ["UNDER THE LANTERN", BOARD_LANTERN_X]]:
		var cx: float = half[1]
		_box(board, Vector3(cx, 0.06, BOARD_Z), Vector3(3.0, 0.12, 0.8), P.material("dirt", "dirt", P.DIRT))
		for k in kinds.size():
			var x := cx + (k - 1.5) * 0.7
			_box(board, Vector3(x, 0.12 + 0.25, BOARD_Z), Vector3(0.5, 0.5, 0.5), P.material(kinds[k][0], kinds[k][0], kinds[k][1]))
			_board_label(board, Vector3(x, 0.03, BOARD_Z + 0.55), String(kinds[k][0]).to_upper(), 0.004)
		_board_label(board, Vector3(cx, 1.2, BOARD_Z - 0.5), half[0], 0.005)


func _board_label(parent: Node3D, at: Vector3, text: String, px: float) -> void:
	var l := Label3D.new()
	l.text = text
	l.pixel_size = px
	l.font_size = 48
	l.position = at
	l.modulate = Color(NightPalette.CLOTH, 0.5)
	l.outline_size = 0
	if at.y < 0.1:
		l.rotation_degrees = Vector3(-90, 0, 0) # lies on the ground in front of its cube
	else:
		l.billboard = BaseMaterial3D.BILLBOARD_FIXED_Y
	parent.add_child(l)


## F2 value check: a full-screen layer that shows the frame in greyscale (perceived lightness),
## so values can be judged by eye. Off at start.
var _grey: CanvasLayer

func _grey_view() -> void:
	_grey = CanvasLayer.new()
	_grey.name = "GreyView"
	_grey.layer = 5 # over the 3D view, under the HUD text
	var r := ColorRect.new()
	r.set_anchors_preset(Control.PRESET_FULL_RECT)
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sh := Shader.new()
	sh.code = """shader_type canvas_item;
uniform sampler2D screen_tex : hint_screen_texture, filter_nearest;
void fragment() {
	vec3 c = texture(screen_tex, SCREEN_UV).rgb;
	vec3 lin = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
	float y = dot(lin, vec3(0.2126, 0.7152, 0.0722));
	float s = y <= 0.0031308 ? y * 12.92 : 1.055 * pow(y, 1.0 / 2.4) - 0.055;
	COLOR = vec4(vec3(s), 1.0);
}"""
	var m := ShaderMaterial.new()
	m.shader = sh
	r.material = m
	_grey.add_child(r)
	_grey.visible = false
	add_child(_grey)


func set_greyscale(on: bool) -> void:
	_grey.visible = on


func is_greyscale() -> bool:
	return _grey.visible


## Placeholder crew body (#58): a 1.8 m figure in shroud linen, a capsule with a head block and a
## nose that points where the crew faces. Drawn on layer 2 like the player's own body, so the
## first-person camera doesn't see it; the over-the-shoulder camera does.
const BODY_LAYER := 2
var crew_body: Node3D

func _crew_body() -> void:
	player.body_mesh.visible = false # replaced by the figure below
	var cloth := NightPalette.material("cloth", "cloth", NightPalette.CLOTH)
	var dark := NightPalette.material("cloth_dark", "cloth", NightPalette.shade(NightPalette.CLOTH, 0.62))
	crew_body = Node3D.new()
	crew_body.name = "CrewBody"
	player.add_child(crew_body)
	var torso := CapsuleMesh.new() # feet to neck: 1.52 m
	torso.radius = 0.3
	torso.height = 1.52
	_body_part(torso, Vector3(0, 0.76, 0), cloth)
	var head := BoxMesh.new() # neck to crown: the figure tops out at 1.8 m
	head.size = Vector3(0.26, 0.28, 0.26)
	_body_part(head, Vector3(0, 1.66, 0), cloth)
	var nose := BoxMesh.new() # on the face, pointing the way the crew faces (-Z)
	nose.size = Vector3(0.08, 0.08, 0.16)
	_body_part(nose, Vector3(0, 1.64, -0.2), dark)
	var belt := CylinderMesh.new() # a darker band so the figure's height reads at a glance
	belt.top_radius = 0.31
	belt.bottom_radius = 0.31
	belt.height = 0.08
	_body_part(belt, Vector3(0, 0.95, 0), dark)


func _body_part(mesh: Mesh, at: Vector3, mat: Material) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = at
	mi.layers = BODY_LAYER
	crew_body.add_child(mi)


## Over-the-shoulder camera (#58), toggled with V: 2.5 m behind and 0.6 m right of the head,
## following the mouse look. It sphere-casts from the head to the shoulder point and then
## back, so it slides in rather than clipping into grave walls, the wall or the wagon.
const OTS_BACK := 2.5
const OTS_RIGHT := 0.6
const OTS_UP := 0.15
const OTS_RADIUS := 0.2
var _ots_cam: Camera3D
var _ots_shape: SphereShape3D

func _ots_setup() -> void:
	_ots_cam = Camera3D.new()
	_ots_cam.name = "OtsCamera"
	_ots_cam.fov = 70
	_ots_cam.near = 0.05
	add_child(_ots_cam)
	_ots_shape = SphereShape3D.new()
	_ots_shape.radius = OTS_RADIUS


func set_ots(on: bool) -> void:
	if on:
		_place_ots()
		_ots_cam.make_current()
	else:
		player.camera.make_current()


func is_ots() -> bool:
	return _ots_cam != null and _ots_cam.current


func _process(_delta: float) -> void:
	if is_ots():
		_place_ots()


func _place_ots() -> void:
	var b := Basis(Vector3.UP, player.rotation.y) * Basis(Vector3.RIGHT, player.head.rotation.x)
	var pivot: Vector3 = player.head.global_position
	var shoulder := _cast(pivot, pivot + b.x * OTS_RIGHT + Vector3.UP * OTS_UP)
	var cam_pos := _cast(shoulder, shoulder + b.z * OTS_BACK)
	_ots_cam.global_transform = Transform3D(b, cam_pos)


## Furthest point from `from` toward `to` the camera sphere can reach without touching the world.
func _cast(from: Vector3, to: Vector3) -> Vector3:
	var q := PhysicsShapeQueryParameters3D.new()
	q.shape = _ots_shape
	q.transform = Transform3D(Basis(), from)
	q.motion = to - from
	q.exclude = [player.get_rid()]
	var r := get_world_3d().direct_space_state.cast_motion(q)
	return from + (to - from) * r[0]

