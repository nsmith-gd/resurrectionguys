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
	for a in OS.get_cmdline_user_args(): # --style=pixel|cues: which texture set to start with
		if a.begins_with("--style="):
			NightPalette.set_style(a.trim_prefix("--style="))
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
	_stills_setup()
	var hud := PlayerHud.new()
	hud.player = player
	add_child(hud)
	var tag := Label.new()
	tag.text = "Look-dev: night plot  ·  V: over-the-shoulder / first person  ·  1–4: camera stills  ·  F12: screenshot  ·  F2: greyscale value check  ·  F5: textures, pixel art / plain L0  ·  jump at the grave side to climb out  ·  Backspace: main menu"
	tag.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	tag.position = Vector2(16, -36)
	tag.modulate = Color(1, 1, 1, 0.55)
	hud.add_child(tag)
	_grey_view()
	if OS.get_cmdline_user_args().has("--views"):
		_auto_views.call_deferred()
	elif OS.get_cmdline_user_args().has("--stills"):
		_auto_stills.call_deferred()
	elif OS.get_cmdline_user_args().has("--boot-check"):
		_boot_check.call_deferred()
	elif DisplayServer.get_name() != "headless":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode >= KEY_1 and event.keycode <= KEY_4:
		snap_still(event.keycode - KEY_0)
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F12:
		save_screenshot()
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_V:
		set_ots(not is_ots())
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F2:
		set_greyscale(not is_greyscale())
	elif event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F5:
		NightPalette.set_style("cues" if NightPalette.style == "pixel" else "pixel")
		_say("Textures: %s" % ("painterly pixel art (#81)" if NightPalette.style == "pixel" else "plain L0 surface cues (#56)"))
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
const MOON_DIR := Vector3(0.55, 0.62, -0.75) # toward the moon: north-east, ~35 degrees up
const AMBIENT := Color("#1d2852")   # blue-black fill: shadows stay readable on a dark screen
const AMBIENT_ENERGY := 1.15         # (#86: a touch more fill now the moon backlights the stills)
const LANTERN_ENERGY := 4.0
const LANTERN_RANGE := 3.0          # from 1.6 m up: a pool about 4.8 m across on the ground
const LANTERN_ATTENUATION := 0.45   # flat-ish pool with a clear edge, not a long fade
const FLAME_EMISSION := 6.0
const FLICKER := 0.06               # the flame's energy wobbles this much (light, flame, haze); nothing moves

var _lantern_light: OmniLight3D
var _flame_mat: StandardMaterial3D
var _haze: MeshInstance3D
var _flicker_t := 0.0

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
	# (#86) The moon hangs behind the wall to the north-east, so its disc is in frame over the
	# wall and its shadows fall toward the viewer.
	moon.basis = Basis.looking_at(-MOON_DIR.normalized(), Vector3.UP)
	moon.light_color = NightPalette.MOON
	moon.light_energy = MOON_ENERGY
	moon.shadow_enabled = true
	add_child(moon)
	# Render pass (#86): sky with moon and stars, Filmic + glow, cold ground mist, soft shadows.
	NightRender.dress_environment(e, moon)
	NightRender.soften_moon(moon)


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
	# Glass (#86): see-through, glowing, with a bright flame inside; both bloom.
	var glass := NightPalette.flat("glass", NightPalette.LANTERN, 1.6)
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glass.albedo_color.a = 0.55
	_box(lant, Vector3(0.32, 1.6, 0), Vector3(0.16, 0.24, 0.16), glass, false)
	_box(lant, Vector3(0.32, 1.735, 0), Vector3(0.18, 0.03, 0.18), NightPalette.flat("iron", NightPalette.VOID), false) # cap
	_flame_mat = NightPalette.flat("flame", Color("#ffd27a"), FLAME_EMISSION)
	_box(lant, Vector3(0.32, 1.57, 0), Vector3(0.045, 0.09, 0.045), _flame_mat, false)
	var light := OmniLight3D.new()
	light.position = Vector3(0.32, 1.6, 0)
	light.light_color = NightPalette.LANTERN
	light.name = "LanternLight"
	light.light_energy = LANTERN_ENERGY
	light.omni_range = LANTERN_RANGE
	light.omni_attenuation = LANTERN_ATTENUATION
	light.shadow_enabled = true
	lant.add_child(light)
	_lantern_light = light
	_haze = NightRender.lantern_haze(light, 1.9)

	# An 11 m stretch of churchyard wall behind the graves (north), with a coping course and a
	# gate gap near its east end (#89): the path runs from the gap to the wagon.
	var wall := _group("Wall")
	var w0 := -WALL_LEN * 0.5
	var w1 := WALL_LEN * 0.5
	var g0 := LookdevBackdrop.GATE_X - LookdevBackdrop.GATE_HALF
	var g1 := LookdevBackdrop.GATE_X + LookdevBackdrop.GATE_HALF
	for seg in [[w0, g0], [g1, w1]]:
		var a: float = seg[0]
		var b: float = seg[1]
		_box(wall, Vector3((a + b) * 0.5, 0.7, WALL_Z), Vector3(b - a, 1.4, 0.45), wallm)
		_box(wall, Vector3((a + b) * 0.5, 1.45, WALL_Z), Vector3(b - a + 0.05, 0.1, 0.6), stone, false)
	for gx2 in [g0 - 0.2, g1 + 0.2]: # gate piers
		_box(wall, Vector3(gx2, 0.85, WALL_Z), Vector3(0.45, 1.7, 0.55), wallm)
		_box(wall, Vector3(gx2, 1.75, WALL_Z), Vector3(0.55, 0.1, 0.65), stone, false)
	LookdevBackdrop.build(self)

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
	_contact_shadows()


## Contact shadows (#86; stand-in for SSAO, which the Compatibility renderer lacks): soft dark
## strips where boxes meet the ground, up the wall's foot, and round the grave floor's edges.
func _contact_shadows() -> void:
	var cs := _group("ContactShadows")
	NightRender.pit_contact(cs, Vector3(0, -GRAVE_DEPTH, 0), GRAVE_WIDTH, GRAVE_LEN, 0.8)
	for gname in ["Headstones", "DirtPile", "Lantern", "Wall", "SwatchBoard", "Wagon"]:
		for n in get_node(gname).get_children():
			if not n is StaticBody3D:
				continue
			for mi in n.get_children():
				if not (mi is MeshInstance3D and mi.mesh is BoxMesh):
					continue
				var size: Vector3 = mi.mesh.size
				var bottom: float = n.global_position.y - size.y * 0.5
				if absf(bottom) > 0.08 and gname != "Wagon":
					continue
				var at: Vector3 = n.global_position
				at.y = 0.0
				if gname == "Wagon": # the body under the bed: a broad soft shadow under the whole cart
					NightRender.ground_contact(cs, at, size.x + 0.4, size.z + 0.6, n.global_rotation.y, 0.45)
					continue
				NightRender.ground_contact(cs, at, size.x, size.z, n.global_rotation.y)
				if gname == "Wall":
					for nz in [-1.0, 1.0]:
						NightRender.wall_foot(cs, at + Vector3(0, 0, nz * size.z * 0.5), size.x, Vector3(0, 0, nz))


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


## Placeholder crew body (#58, reshaped #87): a 1.8 m low-poly man built from primitives: boots,
## trousers, a dark cloth coat over a light shirt collar, arms with hands, a head under a flat
## cap with a short peak, and a sack slung on a rope over his left shoulder. Every part is a
## palette colour. Drawn on layer 2 like the player's own body, so the first-person camera
## doesn't see it; the over-the-shoulder camera does. Faces -Z (the crew's facing).
## No rig: legs and arms hang from hip and shoulder pivots and swing with the crew's speed
## (walk / sprint bob), and on the grave floor he stands braced, feet apart, leaning in.
const BODY_LAYER := 2
var crew_body: Node3D
var _rig := {} # pivot name -> Node3D
var _gait := 0.0 # stride phase (radians)
var _swing := 0.0 # smoothed swing amount 0..1.3
var _brace := 0.0 # smoothed 0..1: standing braced on the grave floor

func _crew_body() -> void:
	player.body_mesh.visible = false # replaced by the figure below
	var P := NightPalette
	var coat := _body_mat("coat", "cloth", P.shade(P.CLOTH, 0.4))       # dark cloth: the coat
	var trousers := _body_mat("trousers", "cloth", P.shade(P.CLOTH, 0.56))
	var shirt := _body_mat("shirt", "cloth", P.CLOTH)                   # collar and cuffs
	var cap := _body_mat("cap", "cloth", P.shade(P.CLOTH, 0.24))
	var skin := _body_mat("skin", "cloth", P.shade(P.CLOTH, 0.82))      # pale night skin
	var boot := _body_mat("boot", "wood", P.shade(P.WOOD, 0.32))        # worn black leather
	var sack := _body_mat("sack", "cloth", P.shade(P.WOOD, 0.95))        # hessian sack
	var rope := _body_mat("rope", "wood", P.shade(P.WOOD, 0.9))
	crew_body = Node3D.new()
	crew_body.name = "CrewBody"
	player.add_child(crew_body)
	var root := _pivot("Root", crew_body, Vector3.ZERO)       # whole figure: bob and crouch
	var hips := _pivot("Hips", root, Vector3(0, 0.92, 0))     # upper body leans from here

	# Legs: hip pivots; trouser leg, then the boot (toe forward) at the bottom.
	for side in [-1, 1]:
		var leg := _pivot("Leg%s" % ("L" if side < 0 else "R"), root, Vector3(side * 0.1, 0.92, 0))
		_part(leg, _cyl(0.085, 0.07, 0.8, 6), Vector3(0, -0.42, 0), trousers)
		_part(leg, _bbox(Vector3(0.13, 0.12, 0.27)), Vector3(0, -0.86, -0.04), boot)

	# Coat: skirt flaring to mid-thigh, chest, a shirt collar at the neck, coat buttons line.
	_part(hips, _cyl(0.24, 0.27, 0.32, 8), Vector3(0, -0.1, 0), coat, Vector3(1, 1, 0.74))
	_part(hips, _cyl(0.25, 0.23, 0.5, 8), Vector3(0, 0.32, 0), coat, Vector3(1, 1, 0.72))
	_part(hips, _cyl(0.17, 0.25, 0.08, 8), Vector3(0, 0.6, 0), coat, Vector3(1, 1, 0.75))      # shoulders
	_part(hips, _cyl(0.075, 0.1, 0.1, 6), Vector3(0, 0.64, 0), shirt)                          # collar
	_part(hips, _bbox(Vector3(0.05, 0.46, 0.02)), Vector3(0, 0.3, -0.185), shirt)                # shirt front
	# Head: neck, low-poly head, nose (the facing), flat cap with a short peak.
	var head := _pivot("Head", hips, Vector3(0, 0.7, 0))
	_part(head, _cyl(0.06, 0.06, 0.08, 6), Vector3(0, 0.02, 0), skin)
	_part(head, _sphere(0.115, 7, 4), Vector3(0, 0.15, 0), skin, Vector3(1, 1.1, 1))
	_part(head, _bbox(Vector3(0.04, 0.05, 0.05)), Vector3(0, 0.13, -0.12), skin)
	_part(head, _cyl(0.14, 0.125, 0.07, 8), Vector3(0, 0.235, 0.01), cap, Vector3(1, 1, 1.08)) # top 1.80
	_part(head, _bbox(Vector3(0.2, 0.02, 0.1)), Vector3(0, 0.21, -0.15), cap, Vector3.ONE, Vector3(deg_to_rad(-12), 0, 0))
	# Arms: shoulder pivots; sleeve, light cuff, hand.
	for side in [-1, 1]:
		var arm := _pivot("Arm%s" % ("L" if side < 0 else "R"), hips, Vector3(side * 0.255, 0.56, 0))
		_part(arm, _cyl(0.07, 0.055, 0.56, 6), Vector3(0, -0.28, 0), coat, Vector3.ONE, Vector3(0, 0, side * deg_to_rad(4)))
		_part(arm, _cyl(0.058, 0.058, 0.04, 6), Vector3(side * 0.02, -0.57, 0), shirt)
		_part(arm, _bbox(Vector3(0.07, 0.11, 0.09)), Vector3(side * 0.022, -0.65, 0), skin)
	# Sack over the left shoulder on a rope that crosses the chest to the right hip.
	_part(hips, _sphere(0.16, 7, 4), Vector3(-0.14, 0.34, 0.21), sack, Vector3(0.9, 1.3, 0.7), Vector3(deg_to_rad(8), 0, deg_to_rad(-18)))
	_part(hips, _cyl(0.05, 0.03, 0.12, 6), Vector3(-0.08, 0.56, 0.2), rope, Vector3.ONE, Vector3(0, 0, deg_to_rad(-25)))  # tied neck
	_part(hips, _bbox(Vector3(0.035, 0.7, 0.025)), Vector3(0.02, 0.3, -0.19), rope, Vector3.ONE, Vector3(0, 0, deg_to_rad(36)))
	_part(hips, _bbox(Vector3(0.035, 0.66, 0.025)), Vector3(0.02, 0.3, 0.2), rope, Vector3.ONE, Vector3(0, 0, deg_to_rad(36)))
	_part(hips, _cyl(0.29, 0.29, 0.05, 8), Vector3(0, 0.0, 0), rope, Vector3(1, 1, 0.78))       # belt


## Palette material with texture coordinates on the body (not the world), so the cloth cue
## doesn't swim as he walks.
func _body_mat(key: String, kind: String, base: Color) -> StandardMaterial3D:
	return NightPalette.material("body_" + key, kind, base, false)


func _pivot(n: String, parent: Node3D, at: Vector3) -> Node3D:
	var p := Node3D.new()
	p.name = n
	p.position = at
	parent.add_child(p)
	_rig[n] = p
	return p


func _cyl(top: float, bottom: float, h: float, seg: int) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = top
	c.bottom_radius = bottom
	c.height = h
	c.radial_segments = seg
	c.rings = 1
	return c


func _sphere(r: float, seg: int, rings: int) -> SphereMesh:
	var sm := SphereMesh.new()
	sm.radius = r
	sm.height = r * 2.0
	sm.radial_segments = seg
	sm.rings = rings
	return sm


func _bbox(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b


func _part(parent: Node3D, mesh: Mesh, at: Vector3, mat: Material, scl := Vector3.ONE, rot := Vector3.ZERO) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = at
	mi.rotation = rot
	mi.scale = scl
	mi.layers = BODY_LAYER
	parent.add_child(mi)


## Each frame: stride with the crew's ground speed (bigger, faster, leaning in when sprinting),
## a bob on each step, and a braced stance when standing on the grave floor.
func _animate_body(delta: float) -> void:
	if crew_body == null:
		return
	var v := Vector3(player.velocity.x, 0, player.velocity.z)
	var speed := v.length() if player.is_on_floor() else 0.0
	var sprint := speed > player.walk_speed + 0.4
	var want := clampf(speed / player.walk_speed, 0.0, 1.0) * (1.3 if sprint else 1.0)
	_swing = lerpf(_swing, want, minf(1.0, delta * 10.0))
	_gait = fmod(_gait + delta * speed * (2.6 if sprint else 2.9), TAU)
	var in_grave: bool = player.is_on_floor() and player.global_position.y < -GRAVE_DEPTH * 0.6
	_brace = lerpf(_brace, 1.0 if (in_grave and speed < 0.5) else 0.0, minf(1.0, delta * 6.0))
	var s := sin(_gait)
	var leg := s * 0.55 * _swing
	_rig["LegL"].rotation = Vector3(leg, 0, -0.1 * _brace)
	_rig["LegR"].rotation = Vector3(-leg, 0, 0.1 * _brace)
	_rig["ArmL"].rotation = Vector3(-s * 0.5 * _swing - 0.6 * _brace, 0, -0.06 - 0.12 * _brace)
	_rig["ArmR"].rotation = Vector3(s * 0.5 * _swing - 0.6 * _brace, 0, 0.06 + 0.12 * _brace)
	var lean := 0.05 * _swing + (0.12 if sprint else 0.0) + 0.16 * _brace
	_rig["Hips"].rotation = Vector3(-lean, s * 0.06 * _swing, 0)
	_rig["Head"].rotation = Vector3(lean * 0.6, 0, 0) # eyes stay up
	_rig["Root"].position.y = absf(cos(_gait)) * 0.045 * _swing - 0.03 * _brace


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


func _process(delta: float) -> void:
	_animate_body(delta)
	_flicker(delta)
	if is_ots():
		_place_ots()


## Lantern flicker (#86): energy only, never position. Layered slow and quick wobbles.
func _flicker(delta: float) -> void:
	if _lantern_light == null:
		return
	_flicker_t += delta
	var t := _flicker_t
	var w := 0.5 * sin(t * 7.1) + 0.3 * sin(t * 12.7 + 1.3) + 0.2 * sin(t * 23.3 + 0.4)
	var k := 1.0 + FLICKER * w
	_lantern_light.light_energy = LANTERN_ENERGY * k
	_flame_mat.emission_energy_multiplier = FLAME_EMISSION * (1.0 + FLICKER * 2.0 * w)
	(_haze.mesh.material as StandardMaterial3D).albedo_color.a = 0.3 * k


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


## Camera stills (#59): keys 1–4 snap the gameplay camera to four fixed look-dev presets, placing
## the crew body where the shot needs it. V (or moving off with WASD) goes back to playing.
##   1 wide over the plot · 2 over the shoulder, standing in the grave
##   3 lantern close-up: the warm pool fading into moonlight · 4 the wagon with the body beside it
## F12 saves what's on screen (without the HUD text) to the user folder's screenshots/.
## --stills [--stills-dir=PATH] takes all four in colour and greyscale, saves them, and quits.
const STILLS := [
	{"name": "wide", "feet": Vector3(-1.2, 0, 1.3), "yaw": -35.0, "pitch": 0.0,
		"cam": Vector3(-6.0, 4.2, 11.5), "at": Vector3(0.0, 0.0, 1.0), "fov": 60.0},
	{"name": "grave-over-the-shoulder", "feet": Vector3(0, -1.45, 0.2), "yaw": 0.0, "pitch": -22.0, "ots": true},
	{"name": "lantern", "feet": Vector3(4.0, 0, 6.0), "yaw": 0.0, "pitch": 0.0,
		"cam": Vector3(-2.9, 1.25, 2.2), "at": Vector3(-0.6, 0.45, -0.7), "fov": 55.0},
	{"name": "wagon", "feet": Vector3(2.0, 0, 6.4), "yaw": -120.0, "pitch": 0.0,
		"cam": Vector3(5.2, 2.0, 9.4), "at": Vector3(0.7, 0.8, 6.3), "fov": 55.0},
]
var _still_cam: Camera3D
var _toast: Label

func _stills_setup() -> void:
	_still_cam = Camera3D.new()
	_still_cam.name = "StillCamera"
	_still_cam.near = 0.05
	add_child(_still_cam)
	_toast = Label.new()
	_toast.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_toast.position = Vector2(16, 16)
	_toast.add_theme_font_size_override("font_size", 18)
	_toast.add_theme_constant_override("outline_size", 6)
	_toast.add_theme_color_override("font_outline_color", Color.BLACK)
	for c in get_children():
		if c is PlayerHud:
			c.add_child(_toast)


## Snap to still `n` (1–4).
func snap_still(n: int) -> void:
	var st: Dictionary = STILLS[n - 1]
	player.global_position = st["feet"]
	player.velocity = Vector3.ZERO
	player.set_look(deg_to_rad(st["yaw"]), deg_to_rad(st["pitch"]))
	if st.get("ots", false):
		set_ots(true)
	else:
		_still_cam.fov = st["fov"]
		_still_cam.look_at_from_position(st["cam"], st["at"])
		_still_cam.make_current()
	_say("Still %d: %s  (V to play)" % [n, st["name"]])


func _say(text: String) -> void:
	if _toast:
		_toast.text = text
		get_tree().create_timer(3.0).timeout.connect(func(): if _toast.text == text: _toast.text = "")


func _physics_process(_delta: float) -> void:
	# Walking off a still hands the camera back to the player.
	if _still_cam and _still_cam.current and Input.get_vector("move_left", "move_right", "move_forward", "move_back") != Vector2.ZERO:
		player.camera.make_current()


## Saves the current frame (HUD text hidden) as a PNG; returns the file path.
func save_screenshot(path := "") -> String:
	if path == "":
		DirAccess.make_dir_recursive_absolute(OS.get_user_data_dir().path_join("screenshots"))
		path = OS.get_user_data_dir().path_join("screenshots/resurrection-guys-%s.png" % Time.get_datetime_string_from_system().replace(":", "-"))
	var hud := _hud()
	if hud:
		hud.visible = false
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	if hud:
		hud.visible = true
	img.save_png(path)
	print("[lookdev] screenshot saved: " + path)
	_say("Screenshot saved: " + path)
	return path


func _hud() -> CanvasLayer:
	for c in get_children():
		if c is PlayerHud:
			return c
	return null


func _auto_stills() -> void:
	var dir := OS.get_user_data_dir().path_join("stills")
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--stills-dir="):
			dir = a.trim_prefix("--stills-dir=")
	DirAccess.make_dir_recursive_absolute(dir)
	var hud := _hud()
	if hud:
		hud.visible = false
	await get_tree().create_timer(1.0).timeout
	for n in range(1, 5):
		snap_still(n)
		for grey in [false, true]:
			set_greyscale(grey)
			await get_tree().create_timer(0.5).timeout
			await RenderingServer.frame_post_draw
			var img := get_viewport().get_texture().get_image()
			img.save_png(dir.path_join("still-%d-%s-%s.png" % [n, STILLS[n - 1]["name"], "greyscale" if grey else "colour"]))
	set_greyscale(false)
	print("LOOKDEV STILLS SAVED %s (%s, %s)" % [dir, RenderingServer.get_video_adapter_name(), OS.get_name()])
	get_tree().quit(0)



## --views [--stills-dir=PATH] (#89): the two frame-filling checks, from the spawn point and from
## the wagon looking back at the grave and the wall, in colour and greyscale; then quits.
const VIEWS := [
	{"name": "spawn", "feet": Vector3(-3.2, 0, 3.0), "yaw": -38.0, "pitch": -6.0},
	{"name": "from-the-wagon", "feet": Vector3(1.6, 0, 9.6), "yaw": 8.0, "pitch": -6.0},
]

func _auto_views() -> void:
	var dir := OS.get_user_data_dir().path_join("views")
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--stills-dir="):
			dir = a.trim_prefix("--stills-dir=")
	DirAccess.make_dir_recursive_absolute(dir)
	var hud := _hud()
	if hud:
		hud.visible = false
	await get_tree().create_timer(1.0).timeout
	for v in VIEWS:
		player.global_position = v["feet"]
		player.velocity = Vector3.ZERO
		player.set_look(deg_to_rad(v["yaw"]), deg_to_rad(v["pitch"]))
		player.camera.make_current()
		for grey in [false, true]:
			set_greyscale(grey)
			await get_tree().create_timer(0.5).timeout
			await RenderingServer.frame_post_draw
			get_viewport().get_texture().get_image().save_png(dir.path_join("view-%s-%s.png" % [v["name"], "greyscale" if grey else "colour"]))
	set_greyscale(false)
	print("LOOKDEV VIEWS SAVED " + dir)
	get_tree().quit(0)
