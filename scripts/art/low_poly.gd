class_name LowPoly
## Small flat-shaded low-poly mesh builders for greybox props (#88): bevelled extrusions of a
## 2D outline (headstones, blades, chamfered blocks), lumpy displaced ellipsoids (earth heaps,
## clods), and flat rings (wheel rims). Every face gets its own normal so the facets read; the
## night palette's materials map their cue textures in world space, so no UVs are needed.
## Godot's front faces are clockwise as seen from outside: tri() orients each triangle to face
## the given outward direction.


## An outline in the XY plane (any simple polygon, either winding) extruded `depth` along Z,
## centred on z = 0, with its front and back edges chamfered by `bevel`.
static func extrude(outline: PackedVector2Array, depth: float, bevel := 0.0) -> ArrayMesh:
	var pts := outline
	if _area(pts) < 0.0:
		pts = PackedVector2Array(Array(pts).duplicate())
		pts.reverse()
	var b := minf(bevel, depth * 0.45)
	var inset := _inset(pts, b) if b > 0.0 else pts
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var zf := depth * 0.5
	var zr := zf - b
	# Caps (inset outline) at the very front and back.
	var idx := Geometry2D.triangulate_polygon(inset)
	for k in range(0, idx.size(), 3):
		var a := inset[idx[k]]
		var c := inset[idx[k + 1]]
		var d := inset[idx[k + 2]]
		tri(st, Vector3(a.x, a.y, zf), Vector3(c.x, c.y, zf), Vector3(d.x, d.y, zf), Vector3.BACK)
		tri(st, Vector3(a.x, a.y, -zf), Vector3(c.x, c.y, -zf), Vector3(d.x, d.y, -zf), Vector3.FORWARD)
	var n := pts.size()
	for i in n:
		var j := (i + 1) % n
		var e := pts[j] - pts[i]
		var out := Vector3(e.y, -e.x, 0).normalized() # outward for a counter-clockwise outline
		_quad(st, Vector3(pts[i].x, pts[i].y, zr), Vector3(pts[j].x, pts[j].y, zr),
			Vector3(pts[j].x, pts[j].y, -zr), Vector3(pts[i].x, pts[i].y, -zr), out)
		if b > 0.0:
			_quad(st, Vector3(inset[i].x, inset[i].y, zf), Vector3(inset[j].x, inset[j].y, zf),
				Vector3(pts[j].x, pts[j].y, zr), Vector3(pts[i].x, pts[i].y, zr), (out + Vector3.BACK).normalized())
			_quad(st, Vector3(pts[i].x, pts[i].y, -zr), Vector3(pts[j].x, pts[j].y, -zr),
				Vector3(inset[j].x, inset[j].y, -zf), Vector3(inset[i].x, inset[i].y, -zf), (out + Vector3.FORWARD).normalized())
	return st.commit()


## A box with chamfered edges along its Z faces (a dressed stone block, a plank).
static func block(size: Vector3, bevel: float) -> ArrayMesh:
	var hx := size.x * 0.5
	var hy := size.y * 0.5
	return extrude(PackedVector2Array([Vector2(-hx, -hy), Vector2(hx, -hy), Vector2(hx, hy), Vector2(-hx, hy)]), size.z, bevel)


## A lumpy ellipsoid: a coarse sphere (seg around, rings top to bottom) with each vertex pushed
## in or out by up to `rough` of its radius (same seed, same lump). Centred on the origin.
static func lump(radius: Vector3, seg := 7, rings := 4, rough := 0.18, seed := 1) -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed
	var grid := [] # rows of points, top pole to bottom pole
	for i in rings + 1:
		var row := []
		var lat := PI * float(i) / rings
		var count := 1 if (i == 0 or i == rings) else seg
		var twist := rng.randf() * 0.5
		for j in count:
			var lon := TAU * (float(j) + twist) / seg
			var d := Vector3(sin(lat) * cos(lon), cos(lat), sin(lat) * sin(lon))
			row.append(d * radius * (1.0 + rng.randf_range(-rough, rough)))
		grid.append(row)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in rings:
		var r0: Array = grid[i]
		var r1: Array = grid[i + 1]
		for j in seg:
			var j1 := (j + 1) % seg
			var a: Vector3 = r0[0] if r0.size() == 1 else r0[j]
			var b: Vector3 = r0[0] if r0.size() == 1 else r0[j1]
			var c: Vector3 = r1[0] if r1.size() == 1 else r1[j]
			var d: Vector3 = r1[0] if r1.size() == 1 else r1[j1]
			if r0.size() > 1:
				tri(st, a, b, d, (a + b + d) / 3.0)
			if r1.size() > 1 or r0.size() == 1:
				tri(st, a, d, c, (a + d + c) / 3.0)
	return st.commit()


## A flat ring in the XY plane (a wheel rim): `seg` facets, from r_in to r_out, `width` along Z.
static func ring(r_out: float, r_in: float, width: float, seg := 12) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var w := width * 0.5
	for i in seg:
		var a0 := TAU * i / seg
		var a1 := TAU * (i + 1) / seg
		var o0 := Vector3(cos(a0), sin(a0), 0) * r_out
		var o1 := Vector3(cos(a1), sin(a1), 0) * r_out
		var i0 := Vector3(cos(a0), sin(a0), 0) * r_in
		var i1 := Vector3(cos(a1), sin(a1), 0) * r_in
		var mid := Vector3(cos((a0 + a1) * 0.5), sin((a0 + a1) * 0.5), 0)
		_quad(st, o0 + Vector3(0, 0, w), o1 + Vector3(0, 0, w), o1 - Vector3(0, 0, w), o0 - Vector3(0, 0, w), mid)
		_quad(st, i0 + Vector3(0, 0, w), i1 + Vector3(0, 0, w), i1 - Vector3(0, 0, w), i0 - Vector3(0, 0, w), -mid)
		_quad(st, o0 + Vector3(0, 0, w), o1 + Vector3(0, 0, w), i1 + Vector3(0, 0, w), i0 + Vector3(0, 0, w), Vector3.BACK)
		_quad(st, o0 - Vector3(0, 0, w), o1 - Vector3(0, 0, w), i1 - Vector3(0, 0, w), i0 - Vector3(0, 0, w), Vector3.FORWARD)
	return st.commit()


## Outline of a round-topped headstone `w` wide and `h` tall, base on y = 0.
static func round_top(w: float, h: float, arc_seg := 6) -> PackedVector2Array:
	var r := w * 0.5
	var p := PackedVector2Array([Vector2(-r, 0), Vector2(r, 0)])
	for i in arc_seg + 1:
		var a := PI * float(i) / arc_seg
		p.append(Vector2(cos(a) * r, h - r + sin(a) * r))
	return p


## Outline of a cross `w` wide (arms) and `h` tall, shaft `t` thick, arms centred at `arm_y`.
static func cross(w: float, h: float, t: float, arm_y: float) -> PackedVector2Array:
	var s := t * 0.5
	var a0 := arm_y - s
	var a1 := arm_y + s
	var r := w * 0.5
	return PackedVector2Array([Vector2(-s, 0), Vector2(s, 0), Vector2(s, a0), Vector2(r, a0), Vector2(r, a1),
		Vector2(s, a1), Vector2(s, h), Vector2(-s, h), Vector2(-s, a1), Vector2(-r, a1), Vector2(-r, a0), Vector2(-s, a0)])


## Outline of a plain slab `w` x `h` with its top corners clipped by `clip`.
static func slab(w: float, h: float, clip: float) -> PackedVector2Array:
	var r := w * 0.5
	return PackedVector2Array([Vector2(-r, 0), Vector2(r, 0), Vector2(r, h - clip), Vector2(r - clip, h),
		Vector2(-r + clip, h), Vector2(-r, h - clip)])


## One triangle facing `out` (outward direction), with its flat face normal.
static func tri(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, out: Vector3) -> void:
	var n := (b - a).cross(c - a)
	if n.length_squared() < 1e-12:
		return
	if n.dot(out) > 0.0: # clockwise from outside is front in Godot: normal by right-hand rule points in
		var t := b
		b = c
		c = t
		n = -n
	var fn := -n.normalized()
	for v in [a, b, c]:
		st.set_normal(fn)
		st.add_vertex(v)


static func _quad(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3, out: Vector3) -> void:
	tri(st, a, b, c, out)
	tri(st, a, c, d, out)


static func _area(p: PackedVector2Array) -> float:
	var s := 0.0
	for i in p.size():
		var j := (i + 1) % p.size()
		s += p[i].x * p[j].y - p[j].x * p[i].y
	return s * 0.5


## Each vertex of a counter-clockwise outline moved `d` inward along its corner's mitre.
static func _inset(p: PackedVector2Array, d: float) -> PackedVector2Array:
	var out := PackedVector2Array()
	var n := p.size()
	for i in n:
		var e1 := (p[i] - p[(i - 1 + n) % n]).normalized()
		var e2 := (p[(i + 1) % n] - p[i]).normalized()
		var n1 := Vector2(-e1.y, e1.x)
		var n2 := Vector2(-e2.y, e2.x)
		var m := (n1 + n2)
		if m.length_squared() < 1e-6:
			m = n1
		m = m.normalized()
		out.append(p[i] + m * (d / maxf(0.35, m.dot(n1))))
	return out
