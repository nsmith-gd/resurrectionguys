extends RefCounted
## Greybox churchyard map (L0): the playable ground around the 20 graves.
## Static geometry, built identically on every peer. Layout (metres, -Z = north):
##
##   - Walled yard 184 x 136 m, stone wall taller than any jump.
##   - Gate in the south wall (x = 0). The wagon stands just inside it on a gravel
##     apron: the crew spawn here and haul everything back here.
##   - Main path gate -> church tower, a cross path east-west, and a path down each
##     side of the church to the far (north) corners.
##   - Church north of centre (nave + tower + roof), a few yews, lanterns at the gate,
##     the church door and the wagon. Everything else is moonlight and fog.
##
## Grave spots themselves live in churchyard.gd (GRAVE_SPOTS); this file avoids them.

const HALF := Vector2(92.0, 68.0)      # interior half-extents (x, z)
const WALL_H := 1.8
const WALL_T := 0.5
const GATE_HALF := 2.5                  # gate opening half-width, south wall at x = 0
const SPAWN := Vector3(0.0, 0.0, 61.0)  # crew arrive just inside the gate, by the wagon
const WAGON := Vector3(6.5, 0.0, 63.0)  # the hearse wagon: bank bodies here

const CHURCH_TOWER := Rect2(-3.0, -34.0, 6.0, 6.0)   # x, z, w, d
const CHURCH_NAVE := Rect2(-6.0, -52.0, 12.0, 18.0)

# Palette: matches the #35 night swatches in spirit (turf, dirt, stone, wood).
const C_TURF := Color(0.15, 0.19, 0.12)
const C_PATH := Color(0.24, 0.23, 0.21)
const C_STONE := Color(0.40, 0.40, 0.43)
const C_STONE_DK := Color(0.28, 0.28, 0.31)
const C_ROOF := Color(0.17, 0.17, 0.21)
const C_WOOD := Color(0.26, 0.17, 0.10)
const C_TARP := Color(0.20, 0.22, 0.19)
const C_YEW := Color(0.07, 0.12, 0.08)
const C_GLOW := Color(1.0, 0.66, 0.32)


static func build(parent: Node3D) -> Node3D:
	var root := Node3D.new()
	root.name = "ChurchyardMap"
	parent.add_child(root)
	_ground(root)
	_walls(root)
	_paths(root)
	_church(root)
	_wagon(root)
	_yews(root)
	_lantern(root, Vector3(-GATE_HALF - 0.4, 2.35, HALF.y + 0.1), 1.6)  # gate pillars
	_lantern(root, Vector3(GATE_HALF + 0.4, 2.35, HALF.y + 0.1), 1.6)
	_lantern(root, Vector3(0, 2.6, CHURCH_TOWER.position.y + CHURCH_TOWER.size.y + 0.25), 2.0)  # church door
	_lantern(root, WAGON + Vector3(-1.9, 1.9, 0.0), 1.8)  # hung on the wagon
	var spot := Marker3D.new()
	spot.name = "WagonSpot"
	spot.position = WAGON
	spot.add_to_group("wagon_spot")
	root.add_child(spot)
	return root


# --- pieces --------------------------------------------------------------------

static func _ground(root: Node3D) -> void:
	var g := StaticBody3D.new()
	g.name = "Ground"
	root.add_child(g)
	# Turf a bit beyond the walls so the edges never show sky underneath.
	var size := Vector2(HALF.x * 2 + 30, HALF.y * 2 + 30)
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = size
	pm.material = _mat(C_TURF)
	mi.mesh = pm
	g.add_child(mi)
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(size.x, 0.2, size.y)
	cs.shape = bs
	cs.position.y = -0.1
	g.add_child(cs)


static func _walls(root: Node3D) -> void:
	var w := StaticBody3D.new()
	w.name = "Walls"
	root.add_child(w)
	var stone := _mat(C_STONE_DK)
	var cap := _mat(C_STONE)
	var hx := HALF.x + WALL_T * 0.5
	var hz := HALF.y + WALL_T * 0.5
	var runs := [ # [centre, size] in XZ
		[Vector2(0, -hz), Vector2(hx * 2 + WALL_T, WALL_T)],                          # north
		[Vector2(-hx, 0), Vector2(WALL_T, hz * 2 + WALL_T)],                          # west
		[Vector2(hx, 0), Vector2(WALL_T, hz * 2 + WALL_T)],                           # east
	]
	var s_len := hx + WALL_T * 0.5 - GATE_HALF                                      # south, either side of the gate
	runs.append([Vector2(-GATE_HALF - s_len * 0.5, hz), Vector2(s_len, WALL_T)])
	runs.append([Vector2(GATE_HALF + s_len * 0.5, hz), Vector2(s_len, WALL_T)])
	for r in runs:
		var c: Vector2 = r[0]
		var s: Vector2 = r[1]
		_box(w, Vector3(s.x, WALL_H, s.y), Vector3(c.x, WALL_H * 0.5, c.y), stone)
		_box(w, Vector3(s.x + 0.12, 0.12, s.y + 0.12), Vector3(c.x, WALL_H + 0.06, c.y), cap, false)
	# Buttress piers every ~8 m break the long runs up in silhouette.
	for i in range(-11, 12):
		for z in [-hz, hz]:
			var x := i * 8.0
			if z > 0 and absf(x) < GATE_HALF + 1.0:
				continue
			_box(w, Vector3(0.8, WALL_H + 0.25, 0.8), Vector3(x, (WALL_H + 0.25) * 0.5, z), stone)
	for i in range(-8, 9):
		for x in [-hx, hx]:
			_box(w, Vector3(0.8, WALL_H + 0.25, 0.8), Vector3(x, (WALL_H + 0.25) * 0.5, i * 8.0 + 2.0), stone)
	# Gate pillars and two iron gate leaves standing open, inward.
	for sx in [-1.0, 1.0]:
		_box(w, Vector3(0.9, 2.6, 0.9), Vector3(sx * (GATE_HALF + 0.45), 1.3, hz), cap)
		_box(w, Vector3(1.1, 0.2, 1.1), Vector3(sx * (GATE_HALF + 0.45), 2.7, hz), stone, false)
		var leaf := Node3D.new()
		leaf.position = Vector3(sx * GATE_HALF, 0, hz - 0.3)
		leaf.rotation.y = sx * deg_to_rad(-70.0)
		w.add_child(leaf)
		var iron := _mat(Color(0.08, 0.08, 0.09), 0.5)
		for k in 6:
			_box(leaf, Vector3(0.05, 1.8, 0.05), Vector3(-sx * (0.2 + k * 0.4), 0.9, 0), iron, false)
		_box(leaf, Vector3(2.3, 0.08, 0.06), Vector3(-sx * 1.15, 1.6, 0), iron, false)
		_box(leaf, Vector3(2.3, 0.08, 0.06), Vector3(-sx * 1.15, 0.3, 0), iron, false)


static func _paths(root: Node3D) -> void:
	var p := Node3D.new()
	p.name = "Paths"
	root.add_child(p)
	var gravel := _mat(C_PATH)
	var church_front := CHURCH_TOWER.position.y + CHURCH_TOWER.size.y
	var strips := [ # Rect2(x, z, w, d)
		Rect2(-1.5, church_front, 3.0, HALF.y + WALL_T - church_front),     # main path, gate -> tower
		Rect2(-HALF.x + 2.0, 18.5, HALF.x * 2 - 4.0, 3.0),                  # cross path
		Rect2(-11.0, -HALF.y + 2.0, 2.0, 18.5 + HALF.y - 2.0),              # west of church
		Rect2(9.0, -HALF.y + 2.0, 2.0, 18.5 + HALF.y - 2.0),                # east of church
		Rect2(-11.0, -HALF.y + 2.0, 22.0, 2.0),                             # behind the church
		Rect2(-8.0, 59.0, 20.0, 9.5),                                       # gravel apron by the wagon
	]
	for r: Rect2 in strips:
		_box(p, Vector3(r.size.x, 0.02, r.size.y), Vector3(r.position.x + r.size.x * 0.5, 0.01, r.position.y + r.size.y * 0.5), gravel, false)


static func _church(root: Node3D) -> void:
	var c := StaticBody3D.new()
	c.name = "Church"
	root.add_child(c)
	var stone := _mat(C_STONE)
	var dark := _mat(C_STONE_DK)
	var n := CHURCH_NAVE
	var nc := Vector3(n.position.x + n.size.x * 0.5, 0, n.position.y + n.size.y * 0.5)
	_box(c, Vector3(n.size.x, 7.0, n.size.y), nc + Vector3(0, 3.5, 0), stone)
	# Pitched roof: a prism along the nave.
	var roof := MeshInstance3D.new()
	var pm := PrismMesh.new()
	pm.size = Vector3(n.size.x + 1.0, 4.5, n.size.y + 0.6)
	pm.material = _mat(C_ROOF)
	roof.mesh = pm
	roof.position = nc + Vector3(0, 7.0 + 2.25, 0)
	c.add_child(roof)
	# Tall narrow windows, dark, down both long walls.
	for i in 5:
		var z := n.position.y + 2.5 + i * 3.4
		for sx in [-1.0, 1.0]:
			_box(c, Vector3(0.1, 3.2, 1.0), Vector3(nc.x + sx * (n.size.x * 0.5 + 0.03), 3.6, z), _mat(Color(0.05, 0.06, 0.1), 0.3), false)
	# Tower with a crenellated top, door facing the gate.
	var t := CHURCH_TOWER
	var tc := Vector3(t.position.x + t.size.x * 0.5, 0, t.position.y + t.size.y * 0.5)
	_box(c, Vector3(t.size.x, 15.0, t.size.y), tc + Vector3(0, 7.5, 0), stone)
	for i in 4:
		var a := i * PI * 0.5
		var off := Vector3(cos(a), 0, sin(a)) * (t.size.x * 0.5 - 0.4)
		_box(c, Vector3(0.9, 1.2, 0.9), tc + off + Vector3(0, 15.6, 0), dark, false)
	_box(c, Vector3(1.6, 2.6, 0.12), Vector3(tc.x, 1.3, t.position.y + t.size.y + 0.04), _mat(C_WOOD), false)
	_box(c, Vector3(1.0, 1.6, 0.1), Vector3(tc.x, 11.0, t.position.y + t.size.y + 0.04), _mat(Color(0.05, 0.06, 0.1), 0.3), false)


static func _wagon(root: Node3D) -> void:
	# Hearse wagon greybox: bed with side boards, four wheels, shafts down, tarp over the front.
	var w := StaticBody3D.new()
	w.name = "Wagon"
	w.position = WAGON
	root.add_child(w)
	var wood := _mat(C_WOOD)
	_box(w, Vector3(3.4, 0.12, 1.6), Vector3(0, 0.95, 0), wood)                     # bed
	_box(w, Vector3(3.4, 0.45, 0.08), Vector3(0, 1.23, -0.78), wood)                # side boards
	_box(w, Vector3(3.4, 0.45, 0.08), Vector3(0, 1.23, 0.78), wood)
	_box(w, Vector3(0.08, 0.7, 1.6), Vector3(-1.66, 1.35, 0), wood)                 # headboard
	_box(w, Vector3(1.3, 0.75, 1.7), Vector3(-0.95, 1.55, 0), _mat(C_TARP), false)  # tarp lump
	_box(w, Vector3(3.0, 0.6, 1.3), Vector3(0, 0.45, 0), wood)                      # body collider under the bed
	for x in [-1.1, 1.1]:
		for z in [-0.88, 0.88]:
			var wh := MeshInstance3D.new()
			var cy := CylinderMesh.new()
			cy.top_radius = 0.55
			cy.bottom_radius = 0.55
			cy.height = 0.08
			cy.radial_segments = 12
			cy.material = _mat(Color(0.14, 0.1, 0.07))
			wh.mesh = cy
			wh.rotation.x = PI * 0.5
			wh.position = Vector3(x, 0.55, z)
			w.add_child(wh)
	for z in [-0.5, 0.5]:
		var shaft := _box(w, Vector3(2.6, 0.07, 0.07), Vector3(-2.9, 0.4, z), wood, false)
		shaft.rotation.z = deg_to_rad(-14.0)


static func _yews(root: Node3D) -> void:
	# Dark yews for silhouette, clear of the graves and paths.
	var spots := [Vector3(-15, 0, -50), Vector3(15, 0, -50), Vector3(-4.5, 0, 25), Vector3(4.5, 0, 25),
			Vector3(-84, 0, 60), Vector3(84, 0, 56), Vector3(-60, 0, 4), Vector3(60, 0, -44),
			Vector3(-48, 0, 58), Vector3(52, 0, 44), Vector3(-30, 0, -60), Vector3(36, 0, 30),
			Vector3(-70, 0, -30), Vector3(80, 0, -58), Vector3(-20, 0, 6), Vector3(24, 0, -20)]
	var trunk_mat := _mat(Color(0.16, 0.11, 0.08))
	var leaf_mat := _mat(C_YEW)
	for i in spots.size():
		var t := StaticBody3D.new()
		t.name = "Yew%d" % i
		t.position = spots[i]
		root.add_child(t)
		_box(t, Vector3(0.5, 2.0, 0.5), Vector3(0, 1.0, 0), trunk_mat)
		var s := 1.0 + 0.25 * (i % 3)
		for k in 3:
			var cone := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.0
			cm.bottom_radius = (2.2 - k * 0.5) * s
			cm.height = 2.4 * s
			cm.radial_segments = 8
			cm.material = leaf_mat
			cone.mesh = cm
			cone.position.y = (1.8 + k * 1.3) * s
			t.add_child(cone)


static func _lantern(root: Node3D, pos: Vector3, energy: float) -> void:
	var l := Node3D.new()
	l.position = pos
	root.add_child(l)
	var glow := StandardMaterial3D.new()
	glow.albedo_color = C_GLOW
	glow.emission_enabled = true
	glow.emission = C_GLOW
	glow.emission_energy_multiplier = 1.2
	_box(l, Vector3(0.2, 0.3, 0.2), Vector3.ZERO, glow, false)
	var o := OmniLight3D.new()
	o.light_color = C_GLOW
	o.light_energy = energy
	o.omni_range = 9.0
	o.omni_attenuation = 1.4
	o.shadow_enabled = true
	l.add_child(o)


# --- helpers -------------------------------------------------------------------

static func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: Material, collide := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	bm.material = mat
	mi.mesh = bm
	mi.position = pos
	parent.add_child(mi)
	if collide and parent is CollisionObject3D:
		var cs := CollisionShape3D.new()
		var sh := BoxShape3D.new()
		sh.size = size
		cs.shape = sh
		cs.position = pos
		parent.add_child(cs)
	return mi


static func _mat(c: Color, rough := 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	return m
