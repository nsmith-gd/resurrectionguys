class_name LookdevBackdrop
## Fills the look-dev plot's frame (#89): gentle low-poly turf undulation away from the grave and
## the walk to the wagon, scattered grass tufts (denser along the wall and round stone bases),
## a worn dirt-and-gravel path from the gate gap in the wall to the wagon, a short run of iron
## railing at the wall's east end, and beyond the wall a blockout church (nave and tower) and
## three tree silhouettes (two yews, one dead tree) against a low moonlit horizon band.
## Backdrop only: the church and trees have no collision. The palette's 8 colours (shades only).

# The level, walkable area: grave, dirt pile, headstones, swatch board, spawn, path and the wagon.
const WALK := Rect2(-10.5, -4.0, 17.5, 16.0) # x from -10.5 to 7, z from -4 to 12
const GATE_X := 4.4       # centre of the gate gap in the wall
const GATE_HALF := 0.7
const PATH := [Vector2(4.4, -4.6), Vector2(4.4, -2.0), Vector2(4.2, 0.4), Vector2(3.6, 2.4), Vector2(2.6, 3.9), Vector2(1.4, 4.7), Vector2(0.6, 5.2)]
const PATH_WIDTH := 1.1
const CHURCH_AT := Vector3(-5.0, 0, -30.0)

static var _noise: FastNoiseLite


## Ground height at (x, z): 0 inside the walk area, rising gently (and unevenly) away from it.
static func height(x: float, z: float) -> float:
	if _noise == null:
		_noise = FastNoiseLite.new()
		_noise.seed = 1820
		_noise.frequency = 0.07
	var dx := maxf(maxf(WALK.position.x - x, x - WALK.end.x), 0.0)
	var dz := maxf(maxf(WALK.position.y - z, z - WALK.end.y), 0.0)
	var d := sqrt(dx * dx + dz * dz)
	if d <= 0.0:
		return 0.0
	var n := _noise.get_noise_2d(x, z) * 0.5 + 0.5
	return smoothstep(0.0, 4.0, d) * (0.15 + 0.7 * n + maxf(d - 10.0, 0.0) * 0.14)


static func build(root: Node3D) -> void:
	var g := Node3D.new()
	g.name = "Backdrop"
	root.add_child(g)
	_terrain(g)
	_path(g)
	_tufts(g)
	_railing(g)
	_church(g)
	_trees(g)
	_horizon(g)


static func _mat(key: String, kind: String, c: Color) -> StandardMaterial3D:
	return NightPalette.material(key, kind, c)


static func _box(parent: Node3D, at: Vector3, size: Vector3, mat: Material, rot := Vector3.ZERO, shadow := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = at
	mi.rotation = rot
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	return mi


## Low-poly undulating turf: a 1.5 m grid, flat-shaded, only where the ground leaves level
## (the level plot underneath shows through everywhere else). Walkable (trimesh collision).
static func _terrain(parent: Node3D) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(-1) # flat-shaded facets
	var cell := 1.5
	var x0 := -60.0
	var z0 := -60.0
	var n := 80
	for iz in n:
		for ix in n:
			var ax := x0 + ix * cell
			var az := z0 + iz * cell
			var c := [Vector3(ax, 0, az), Vector3(ax + cell, 0, az), Vector3(ax + cell, 0, az + cell), Vector3(ax, 0, az + cell)]
			var any := false
			for k in 4:
				var v: Vector3 = c[k]
				v.y = height(v.x, v.z)
				any = any or v.y > 0.001
				v.y += 0.01 # just above the level slabs where they meet
				c[k] = v
			if not any:
				continue
			for tri in [[0, 1, 2], [0, 2, 3]]:
				for k in tri:
					var v: Vector3 = c[k]
					st.set_uv(Vector2(v.x, v.z))
					st.add_vertex(v)
	st.generate_normals()
	var mesh := st.commit()
	var mi := MeshInstance3D.new()
	mi.name = "Turf"
	mi.mesh = mesh
	mi.material_override = _mat("turf", "turf", NightPalette.TURF)
	var body := StaticBody3D.new()
	body.name = "Terrain"
	var col := CollisionShape3D.new()
	col.shape = mesh.create_trimesh_shape()
	body.add_child(col)
	body.add_child(mi)
	parent.add_child(body)


## Worn dirt path from the gate gap to the wagon: overlapping flat strips with ragged edges,
## a darker worn middle and gravel chips scattered along it.
static func _path(parent: Node3D) -> void:
	var p := Node3D.new()
	p.name = "Path"
	parent.add_child(p)
	var dirt := _mat("path", "dirt", NightPalette.shade(NightPalette.DIRT, 1.5))
	var worn := _mat("path_worn", "dirt", NightPalette.shade(NightPalette.DIRT, 1.15))
	var gravel := _mat("gravel", "stone", NightPalette.shade(NightPalette.STONE, 0.85))
	var rng := RandomNumberGenerator.new()
	rng.seed = 89
	for i in PATH.size() - 1:
		var a: Vector2 = PATH[i]
		var b: Vector2 = PATH[i + 1]
		var steps := int(ceil(a.distance_to(b) / 0.45))
		for s in steps:
			var t := (s + 0.5) / steps
			var c := a.lerp(b, t)
			var ang := -atan2(b.y - a.y, b.x - a.x)
			var w := PATH_WIDTH * rng.randf_range(0.8, 1.15)
			_box(p, Vector3(c.x + rng.randf_range(-0.08, 0.08), 0.012, c.y), Vector3(0.6, 0.02, w), dirt, Vector3(0, ang + PI * 0.5 + rng.randf_range(-0.25, 0.25), 0), false)
			_box(p, Vector3(c.x, 0.018, c.y), Vector3(0.5, 0.02, w * 0.4), worn, Vector3(0, ang + PI * 0.5, 0), false)
			for k in 3:
				var off := Vector2(rng.randf_range(-0.6, 0.6), rng.randf_range(-0.25, 0.25)).rotated(-ang + PI * 0.5)
				var sz := rng.randf_range(0.04, 0.09)
				_box(p, Vector3(c.x + off.x, 0.025, c.y + off.y), Vector3(sz, 0.03, sz * rng.randf_range(0.7, 1.3)), gravel, Vector3(0, rng.randf() * TAU, 0), false)


## A low-poly grass tuft: five thin blades fanned round a point, 0.25 m tall.
static func _tuft_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 5:
		var a := i * TAU / 5.0 + 0.3
		var lean := Vector3(cos(a), 0, sin(a)) * 0.07
		var side := Vector3(-sin(a), 0, cos(a)) * 0.025
		var hgt := 0.17 + 0.08 * float(i % 3) * 0.5
		st.set_normal(Vector3.UP)
		st.add_vertex(-side)
		st.add_vertex(side)
		st.add_vertex(lean * (1.0 + i % 2) + Vector3.UP * hgt)
	return st.commit()


## Tufts scattered over the plot and the rises, denser along the wall foot and round the
## headstone and wall bases. Two turf shades (from the palette), no collision, no shadows.
static func _tufts(parent: Node3D) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 1828
	var spots: Array[Vector3] = []
	var shades: Array[float] = []
	var add := func(x: float, z: float, s: float):
		if _blocked(x, z):
			return
		spots.append(Vector3(x, height(x, z), z))
		shades.append(s)
	for i in 2600: # open scatter, thinning with distance
		var x := rng.randf_range(-34.0, 34.0)
		var z := rng.randf_range(-34.0, 24.0)
		if rng.randf() < clampf(Vector2(x, z).length() / 40.0, 0.0, 0.85):
			continue
		add.call(x, z, rng.randf_range(0.8, 1.35))
	for i in 420: # dense edge along both faces of the wall
		var x := rng.randf_range(-5.8, 9.6)
		var face := -1.0 if rng.randf() < 0.5 else 1.0
		add.call(x, -4.2 + face * rng.randf_range(0.25, 0.6), rng.randf_range(0.9, 1.4))
	for base in [Vector2(0, -1.1), Vector2(-2.2, -1.1), Vector2(-4.4, -0.9), Vector2(2.9, -1.2)]: # headstone bases
		for i in 26:
			var a := rng.randf() * TAU
			add.call(base.x + cos(a) * rng.randf_range(0.35, 0.65), base.y + sin(a) * rng.randf_range(0.12, 0.35), rng.randf_range(0.9, 1.4))
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = _tuft_mesh()
	mm.instance_count = spots.size()
	for i in spots.size():
		var s := rng.randf_range(0.7, 1.4)
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s * rng.randf_range(0.8, 1.3), s))
		mm.set_instance_transform(i, Transform3D(b, spots[i]))
		mm.set_instance_color(i, NightPalette.shade(NightPalette.TURF, shades[i]))
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.roughness = 1.0
	var mmi := MultiMeshInstance3D.new()
	mmi.name = "GrassTufts"
	mmi.multimesh = mm
	mmi.material_override = mat
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mmi)


## Where tufts don't grow: the open grave and its dirt pile, the path, the wagon, the swatch board.
static func _blocked(x: float, z: float) -> bool:
	if absf(x) < 0.7 and absf(z) < 1.2: return true             # grave
	if x > 0.3 and x < 2.3 and absf(z) < 1.2: return true       # dirt pile
	if x > -0.8 and x < 1.6 and z > 4.5 and z < 12.0: return true # wagon and shafts
	if z > -2.9 and z < -1.9 and x > -9.6 and x < 0.6: return true # swatch board plinths
	if absf(z + 4.2) < 0.25 and x > -5.6 and x < 5.6: return true # inside the wall
	for i in PATH.size() - 1:
		var a: Vector2 = PATH[i]
		var b: Vector2 = PATH[i + 1]
		var q := Geometry2D.get_closest_point_to_segment(Vector2(x, z), a, b)
		if q.distance_to(Vector2(x, z)) < PATH_WIDTH * 0.45:
			return true
	return false


## A short run of iron railing carrying the wall line on east of its end: a stone pier, then
## spear-topped bars between two rails.
static func _railing(parent: Node3D) -> void:
	var r := Node3D.new()
	r.name = "Railing"
	parent.add_child(r)
	var iron := NightPalette.flat("iron", NightPalette.VOID)
	var stone := _mat("wall", "stone", NightPalette.shade(NightPalette.STONE, 0.72))
	var z := -4.2
	var x0 := 5.5
	var x1 := 9.6
	_box(r, Vector3(x1 + 0.25, 0.8, z), Vector3(0.5, 1.6, 0.5), stone)
	for y in [0.18, 1.05]:
		_box(r, Vector3((x0 + x1) * 0.5, y, z), Vector3(x1 - x0, 0.04, 0.04), iron)
	var x := x0 + 0.12
	while x < x1:
		_box(r, Vector3(x, 0.62, z), Vector3(0.025, 1.24, 0.025), iron, Vector3.ZERO, true)
		_box(r, Vector3(x, 1.27, z), Vector3(0.05, 0.07, 0.05), iron, Vector3(0, 0, PI * 0.25))
		x += 0.16


## Blockout church beyond the north wall: nave with a pitched roof, a west tower with a
## parapet and pinnacles, buttresses. Dark weathered stone; the moon picks out its faces.
static func _church(parent: Node3D) -> void:
	var c := Node3D.new()
	c.name = "Church"
	var base := CHURCH_AT
	base.y = height(base.x, base.z) - 0.6
	c.position = base
	c.rotation.y = deg_to_rad(8)
	parent.add_child(c)
	var stone := _mat("church_stone", "stone", NightPalette.shade(NightPalette.STONE, 0.42))
	var roof := _mat("church_roof", "stone", NightPalette.shade(NightPalette.STONE, 0.28))
	var nave := Vector3(15.0, 7.0, 7.0)
	_box(c, Vector3(2.0, nave.y * 0.5, 0), nave, stone)
	var prism := PrismMesh.new() # pitched roof, ridge along the nave
	prism.size = Vector3(nave.z + 0.6, 4.2, nave.x + 0.4)
	var rmi := MeshInstance3D.new()
	rmi.mesh = prism
	rmi.material_override = roof
	rmi.position = Vector3(2.0, nave.y + 2.1, 0)
	rmi.rotation.y = PI * 0.5
	c.add_child(rmi)
	for k in 4: # buttresses along the south side, facing the churchyard
		_box(c, Vector3(-3.5 + k * 3.7, 2.2, nave.z * 0.5 + 0.35), Vector3(0.8, 4.4, 0.7), stone)
	var tw := 4.2
	_box(c, Vector3(-7.6, 9.0, 0), Vector3(tw, 18.0, tw), stone) # tower
	_box(c, Vector3(-7.6, 18.4, 0), Vector3(tw + 0.4, 0.8, tw + 0.4), stone) # parapet
	for sx in [-1, 1]:
		for sz in [-1, 1]:
			_box(c, Vector3(-7.6 + sx * (tw * 0.5), 19.6, sz * (tw * 0.5)), Vector3(0.5, 1.8, 0.5), stone) # pinnacles
	_box(c, Vector3(-7.6, 14.0, tw * 0.5 + 0.01), Vector3(0.9, 1.8, 0.05), NightPalette.flat("iron", NightPalette.VOID), Vector3.ZERO, false) # belfry opening


## Two yews (stacked dark cones) and a dead tree (trunk and bare forked limbs), beyond the wall.
static func _trees(parent: Node3D) -> void:
	var t := Node3D.new()
	t.name = "Trees"
	parent.add_child(t)
	var yew := _mat("yew", "turf", NightPalette.shade(NightPalette.TURF, 0.55))
	var bark := _mat("bark", "wood", NightPalette.shade(NightPalette.WOOD, 0.4))
	for spec in [[Vector2(-17.0, -11.0), 1.0], [Vector2(13.0, -15.0), 1.25]]:
		var at: Vector2 = spec[0]
		var s: float = spec[1]
		var y := height(at.x, at.y) - 0.2
		_box(t, Vector3(at.x, y + 0.9 * s, at.y), Vector3(0.6, 1.8, 0.6) * s, bark)
		for k in 3:
			var cone := CylinderMesh.new()
			cone.top_radius = 0.0
			cone.bottom_radius = (2.6 - k * 0.6) * s
			cone.height = 3.4 * s
			cone.radial_segments = 7
			cone.rings = 1
			var mi := MeshInstance3D.new()
			mi.mesh = cone
			mi.material_override = yew
			mi.position = Vector3(at.x, y + (2.6 + k * 1.9) * s, at.y)
			mi.rotation.y = k * 0.7
			t.add_child(mi)
	# Dead tree to the east beyond the railing, leaning a little toward the plot.
	var at := Vector2(17.5, -8.0)
	var dead := Node3D.new()
	dead.position = Vector3(at.x, height(at.x, at.y) - 0.2, at.y)
	dead.rotation = Vector3(deg_to_rad(4), 0.4, deg_to_rad(-5))
	t.add_child(dead)
	_box(dead, Vector3(0, 2.6, 0), Vector3(0.55, 5.2, 0.5), bark)
	for limb in [[Vector3(0.6, 4.6, 0), Vector3(0, 0, -0.75), 3.0], [Vector3(-0.5, 5.2, 0.2), Vector3(0.2, 0, 0.8), 2.6],
			[Vector3(0.1, 5.8, -0.3), Vector3(-0.5, 0, -0.2), 2.2], [Vector3(1.4, 5.5, 0), Vector3(0, 0, -0.2), 1.4],
			[Vector3(-1.3, 6.0, 0.4), Vector3(0.3, 0, 0.3), 1.2]]:
		_box(dead, limb[0], Vector3(0.18, limb[2], 0.18), bark, limb[1])


## Low moonlit band on the horizon behind the backdrop, so the church and trees read as shapes
## (moon colour shaded down near the hills, fading to the night void above). Unlit and unfogged.
## A stand-in until the night sky pass (#86) brings its own sky.
static func _horizon(parent: Node3D) -> void:
	var img := Image.create(1, 256, false, Image.FORMAT_RGBA8)
	for y in 256:
		var t := float(y) / 255.0 # 0 top .. 1 bottom of the band
		img.set_pixel(0, y, NightPalette.VOID.lerp(NightPalette.shade(NightPalette.MOON, 0.34), smoothstep(0.78, 0.97, t)))
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.disable_fog = true
	mat.albedo_texture = ImageTexture.create_from_image(img)
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
	mat.cull_mode = BaseMaterial3D.CULL_FRONT # seen from inside the cylinder
	var cyl := CylinderMesh.new()
	cyl.top_radius = 90.0
	cyl.bottom_radius = 90.0
	cyl.height = 200.0 # from 10 m below the ground to far above, so its top edge never shows
	cyl.cap_top = false
	cyl.cap_bottom = false
	cyl.radial_segments = 32
	var mi := MeshInstance3D.new()
	mi.name = "HorizonGlow"
	mi.mesh = cyl
	mi.material_override = mat
	mi.position = Vector3(0, 90.0, 0)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
