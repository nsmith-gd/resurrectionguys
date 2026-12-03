extends RefCounted
## Greybox test plot (L0, tech track): a small walled square for networking and movement
## tests. Static geometry, built identically on every peer, far away from the churchyard
## so both maps live in the one scene and the host picks where the crew spawns.
##
## Layout (metres, local to ORIGIN, -Z = north):
##   - 44 x 44 m ground slab with a 1 m grid (bold line every 4 m) so motion reads.
##   - Low stone wall (1.2 m, chest high: you can't jump it) enclosing 40 x 40 m.
##   - 6 box graves, two rows of three, raised 0.5 m (jump onto them), headstone slab at
##     the north end of each.
##   - 6 spawn points in a row near the south wall, 2 m apart, facing the graves.

const ORIGIN := Vector3(0.0, 0.0, 300.0)
const HALF := 20.0             # wall inner half-extent
const WALL_H := 1.2
const WALL_T := 0.4
const GRAVE_SIZE := Vector3(1.2, 0.5, 2.4)   # raised box: w, h, length (along z)
const STONE_SIZE := Vector3(1.0, 1.1, 0.18)  # headstone slab
## Grave centres (x, z), local.
const GRAVES: Array[Vector2] = [
	Vector2(-6, -7), Vector2(0, -7), Vector2(6, -7),
	Vector2(-6, 1), Vector2(0, 1), Vector2(6, 1),
]
## Spawn points (local, feet), facing north (yaw 0). Capsule radius is 0.35, so 2 m apart
## never overlaps.
const SPAWNS: Array[Vector3] = [
	Vector3(-1, 0, 12), Vector3(1, 0, 12), Vector3(-3, 0, 12),
	Vector3(3, 0, 12), Vector3(-5, 0, 12), Vector3(5, 0, 12),
]

const C_GRID_A := Color(0.36, 0.38, 0.33)
const C_GRID_B := Color(0.31, 0.33, 0.29)
const C_LINE := Color(0.16, 0.17, 0.15)
const C_MAJOR := Color(0.62, 0.60, 0.50)
const C_DIRT := Color(0.33, 0.24, 0.17)
const C_STONE := Color(0.52, 0.53, 0.56)
const C_WALL := Color(0.40, 0.40, 0.43)
const C_SPAWN := Color(0.95, 0.7, 0.3)


## World-space spawn point for a crew slot (wraps after 6).
static func spawn_point(slot: int) -> Vector3:
	return ORIGIN + SPAWNS[slot % SPAWNS.size()]


static func build(parent: Node3D) -> Node3D:
	var root := StaticBody3D.new()
	root.name = "TestPlot"
	root.position = ORIGIN
	parent.add_child(root)
	_ground(root)
	_walls(root)
	for g in GRAVES:
		_grave(root, g)
	for s in SPAWNS: # a flat marker on the ground at every spawn point
		_box(root, Vector3(0.7, 0.02, 0.7), s + Vector3(0, 0.01, 0), _mat(C_SPAWN), false)
	var lamp := OmniLight3D.new() # one warm work light over the graves so the grid reads
	lamp.position = Vector3(0, 6, -2)
	lamp.light_color = Color(1.0, 0.8, 0.6)
	lamp.light_energy = 1.2
	lamp.omni_range = 22.0
	lamp.omni_attenuation = 0.8
	root.add_child(lamp)
	return root


static func _ground(root: Node3D) -> void:
	var size := (HALF + 2.0) * 2.0
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(size, size)
	var m := StandardMaterial3D.new()
	m.albedo_texture = _grid_texture()
	m.uv1_scale = Vector3(size / 4.0, size / 4.0, 1.0) # one texture tile = 4 x 4 m
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	m.roughness = 1.0
	pm.material = m
	mi.mesh = pm
	root.add_child(mi)
	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = Vector3(size, 1.0, size)
	cs.shape = sh
	cs.position.y = -0.5
	root.add_child(cs)


## 4 x 4 m tile: 1 m checker cells with thin dark lines, bright line on the tile edge.
static func _grid_texture() -> ImageTexture:
	const PX := 32 # pixels per metre
	var n := PX * 4
	var img := Image.create(n, n, false, Image.FORMAT_RGB8)
	for y in n:
		for x in n:
			var c := C_GRID_A if ((x / PX) + (y / PX)) % 2 == 0 else C_GRID_B
			if x % PX == 0 or y % PX == 0:
				c = C_LINE
			if x < 2 or y < 2:
				c = C_MAJOR
			img.set_pixel(x, y, c)
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


static func _walls(root: Node3D) -> void:
	var m := _mat(C_WALL)
	var l := HALF * 2.0 + WALL_T * 2.0
	var y := WALL_H / 2.0
	var o := HALF + WALL_T / 2.0
	_box(root, Vector3(l, WALL_H, WALL_T), Vector3(0, y, -o), m)
	_box(root, Vector3(l, WALL_H, WALL_T), Vector3(0, y, o), m)
	_box(root, Vector3(WALL_T, WALL_H, l), Vector3(-o, y, 0), m)
	_box(root, Vector3(WALL_T, WALL_H, l), Vector3(o, y, 0), m)
	# Coping stones along the top so the wall reads as a wall, not a kerb.
	var cap := _mat(C_STONE)
	_box(root, Vector3(l + 0.1, 0.1, WALL_T + 0.1), Vector3(0, WALL_H + 0.05, -o), cap, false)
	_box(root, Vector3(l + 0.1, 0.1, WALL_T + 0.1), Vector3(0, WALL_H + 0.05, o), cap, false)
	_box(root, Vector3(WALL_T + 0.1, 0.1, l + 0.1), Vector3(-o, WALL_H + 0.05, 0), cap, false)
	_box(root, Vector3(WALL_T + 0.1, 0.1, l + 0.1), Vector3(o, WALL_H + 0.05, 0), cap, false)


static func _grave(root: Node3D, c: Vector2) -> void:
	var gs := GRAVE_SIZE
	_box(root, gs, Vector3(c.x, gs.y / 2.0, c.y), _mat(C_DIRT))
	# Headstone: stands on the ground against the grave's north end.
	var ss := STONE_SIZE
	_box(root, ss, Vector3(c.x, ss.y / 2.0, c.y - gs.z / 2.0 - ss.z / 2.0), _mat(C_STONE))


static func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: Material, collide := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	bm.material = mat
	mi.mesh = bm
	mi.position = pos
	parent.add_child(mi)
	if collide:
		var cs := CollisionShape3D.new()
		var sh := BoxShape3D.new()
		sh.size = size
		cs.shape = sh
		cs.position = pos
		parent.add_child(cs)
	return mi


static func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 1.0
	return m
