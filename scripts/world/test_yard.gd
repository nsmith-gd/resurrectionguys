class_name TestYard
extends Node3D
## Greybox physics test yard: ground with open grave pits (2 m and 1 m deep),
## headstones, a wall, a hearse stand-in, and bodies/crates/skulls to throw.
## Solo, no networking. Stand-in until the real churchyard lands.

const SIZE := 24.0  # half extent
const GROUND_THICK := 3.0

## Open graves: rect x0,x1,z0,z1 + depth. Ground top is y = 0.
var pits: Array[Dictionary] = [
	{"x0": -0.6, "x1": 0.6, "z0": -7.2, "z1": -4.8, "depth": 2.0},
	{"x0": 3.4, "x1": 4.6, "z0": -7.2, "z1": -4.8, "depth": 2.0},
	{"x0": -4.6, "x1": -3.4, "z0": -7.2, "z1": -4.8, "depth": 1.0},
]
var spawn := Vector3(0, 0, 6)
var player: FirstPersonPlayer
var props: Array[GrabbableProp] = []

var _mats := {}


func _ready() -> void:
	_env()
	_build()
	player = FirstPersonPlayer.new()
	player.name = "Player"
	add_child(player)
	player.global_position = spawn
	var hud := PlayerHud.new()
	hud.player = player
	add_child(hud)
	if DisplayServer.get_name() != "headless":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventMouseButton and event.pressed and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		get_viewport().set_input_as_handled()


func _env() -> void:
	var we := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.04, 0.055, 0.09)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.32, 0.36, 0.5)
	e.ambient_light_energy = 0.55
	e.fog_enabled = true
	e.fog_light_color = Color(0.05, 0.06, 0.1)
	e.fog_density = 0.035
	we.environment = e
	add_child(we)
	var moon := DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-55, 30, 0)
	moon.light_color = Color(0.7, 0.75, 1.0)
	moon.light_energy = 0.45
	add_child(moon)


func _mat(key: String, color: Color) -> StandardMaterial3D:
	if not _mats.has(key):
		var m := StandardMaterial3D.new()
		m.albedo_color = color
		m.roughness = 1.0
		_mats[key] = m
	return _mats[key]


func _box(center: Vector3, half: Vector3, mat: StandardMaterial3D, yaw := 0.0) -> StaticBody3D:
	var sb := StaticBody3D.new()
	sb.position = center
	sb.rotation.y = yaw
	var col := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = half * 2.0
	col.shape = shape
	sb.add_child(col)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = half * 2.0
	mi.mesh = bm
	mi.material_override = mat
	sb.add_child(mi)
	add_child(sb)
	return sb


## Split an area into rectangles covering it minus the holes.
static func rect_minus_holes(area: Dictionary, holes: Array) -> Array[Dictionary]:
	var xs: Array[float] = [area.x0, area.x1]
	for h in holes:
		xs.append(h.x0)
		xs.append(h.x1)
	xs.sort()
	var out: Array[Dictionary] = []
	for i in xs.size() - 1:
		var x0: float = xs[i]
		var x1: float = xs[i + 1]
		if x1 - x0 < 0.0001:
			continue
		var mid := (x0 + x1) * 0.5
		var blocking := holes.filter(func(h): return h.x0 < mid and h.x1 > mid)
		blocking.sort_custom(func(a, b): return a.z0 < b.z0)
		var z: float = area.z0
		for h in blocking:
			if h.z0 > z:
				out.append({"x0": x0, "x1": x1, "z0": z, "z1": h.z0})
			z = maxf(z, h.z1)
		if z < area.z1:
			out.append({"x0": x0, "x1": x1, "z0": z, "z1": area.z1})
	return out


func _build() -> void:
	var grass := _mat("grass", Color(0.23, 0.29, 0.19))
	var dirt := _mat("dirt", Color(0.29, 0.21, 0.15))
	var stone := _mat("stone", Color(0.54, 0.54, 0.56))
	var wall := _mat("wall", Color(0.36, 0.35, 0.33))
	var wagon := _mat("wagon", Color(0.11, 0.1, 0.09))

	# Ground slabs with the pits carved out; slab sides make the pit walls.
	for r in rect_minus_holes({"x0": -SIZE, "x1": SIZE, "z0": -SIZE, "z1": SIZE}, pits):
		var hx: float = (r.x1 - r.x0) * 0.5
		var hz: float = (r.z1 - r.z0) * 0.5
		_box(Vector3(r.x0 + hx, -GROUND_THICK * 0.5, r.z0 + hz), Vector3(hx, GROUND_THICK * 0.5, hz), grass)
	for p in pits:
		var hx: float = (p.x1 - p.x0) * 0.5
		var hz: float = (p.z1 - p.z0) * 0.5
		var hy: float = (GROUND_THICK - p.depth) * 0.5
		_box(Vector3(p.x0 + hx, -p.depth - hy, p.z0 + hz), Vector3(hx, hy, hz), dirt)  # pit floor
		_box(Vector3(p.x1 + 0.7, 0.25, p.z0 + hz), Vector3(0.45, 0.25, hz * 0.9), dirt)  # spoil heap
		_box(Vector3(p.x0 + hx, 0.5, p.z0 - 0.3), Vector3(0.45, 0.5, 0.1), stone)  # headstone

	# A row of closed graves.
	for i in 6:
		var x := -10.0 + i * 4.0
		_box(Vector3(x, 0.45, 4), Vector3(0.4, 0.45, 0.09), stone, (i % 3 - 1) * 0.08)
		_box(Vector3(x, 0.06, 5.2), Vector3(0.5, 0.06, 1.1), dirt)

	# Churchyard wall and a hearse-wagon stand-in.
	_box(Vector3(0, 0.75, -SIZE), Vector3(SIZE, 0.75, 0.3), wall)
	_box(Vector3(0, 0.75, SIZE), Vector3(SIZE, 0.75, 0.3), wall)
	_box(Vector3(-SIZE, 0.75, 0), Vector3(0.3, 0.75, SIZE), wall)
	_box(Vector3(SIZE, 0.75, 0), Vector3(0.3, 0.75, SIZE), wall)
	_box(Vector3(12, 0.7, -2), Vector3(1.1, 0.7, 2), wagon)

	var corpse_spots := [Vector3(-2, 0.3, -1), Vector3(2, 0.3, -1.5), Vector3(6, 0.3, 0)]
	for i in corpse_spots.size():
		_add_prop(GrabbableProp.make_corpse("Body #%d (70 kg)" % (i + 1)), corpse_spots[i])
	for i in 4:
		_add_prop(GrabbableProp.make_crate("Crate (12 kg)"), Vector3(-8 + i * 1.2, 0.3 + (i % 2) * 0.65, -1))
	for i in 3:
		_add_prop(GrabbableProp.make_skull(), Vector3(-4 + i * 0.5, 0.15, 1.5))


func _add_prop(p: GrabbableProp, pos: Vector3) -> void:
	p.position = pos
	add_child(p)
	props.append(p)
