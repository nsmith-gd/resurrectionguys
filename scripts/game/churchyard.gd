extends Node3D
## Greybox churchyard: 20 graves in a 4x5 grid. Host owns every grave's dig depth
## and pushes changes to clients (reliable, only on change, ~20 Hz). Late joiners
## get a full snapshot. Depth 0 = untouched, 1 = down to the coffin.

const COLS := 5
const ROWS := 4
const SPACING := Vector2(5.0, 6.0)
const DIG_RATE := 0.15        # depth per second for one digger (~7 s per grave)
const SEND_INTERVAL := 0.05

var depths := PackedFloat32Array()
var _graves: Array[Node3D] = []
var _dirty := {}
var _send_t := 0.0


func _ready() -> void:
	add_to_group("churchyard")
	depths.resize(COLS * ROWS)
	for r in ROWS:
		for c in COLS:
			var g := _make_grave(r * COLS + c)
			g.position = Vector3((c - (COLS - 1) / 2.0) * SPACING.x, 0, (r - (ROWS - 1) / 2.0) * SPACING.y)
			add_child(g)
			_graves.append(g)
			_apply(r * COLS + c)
	multiplayer.peer_connected.connect(_on_peer_connected)


func grave_position(i: int) -> Vector3:
	return _graves[i].global_position


func nearest_grave(pos: Vector3) -> int:
	var best := -1
	var bd := INF
	for i in _graves.size():
		var d := pos.distance_to(_graves[i].global_position)
		if d < bd:
			bd = d
			best = i
	return best


## Host only. Called by players' simulation while they dig.
func dig_near(pos: Vector3, reach: float, delta: float) -> void:
	var i := nearest_grave(pos)
	if i < 0 or depths[i] >= 1.0:
		return
	var flat := Vector2(pos.x, pos.z).distance_to(Vector2(_graves[i].global_position.x, _graves[i].global_position.z))
	if flat > reach:
		return
	depths[i] = minf(1.0, depths[i] + DIG_RATE * delta)
	_dirty[i] = true
	_apply(i)


func _process(delta: float) -> void:
	if not multiplayer.is_server() or _dirty.is_empty():
		return
	_send_t += delta
	if _send_t < SEND_INTERVAL:
		return
	_send_t = 0.0
	var idx := PackedInt32Array(_dirty.keys())
	var vals := PackedFloat32Array()
	for i in idx:
		vals.append(depths[i])
	_dirty.clear()
	if multiplayer.has_multiplayer_peer() and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		_recv_depths.rpc(idx, vals)


func _on_peer_connected(id: int) -> void:
	if multiplayer.is_server():
		var idx := PackedInt32Array(range(depths.size()))
		_recv_depths.rpc_id(id, idx, depths)


@rpc("authority", "call_remote", "reliable")
func _recv_depths(idx: PackedInt32Array, vals: PackedFloat32Array) -> void:
	for k in idx.size():
		depths[idx[k]] = vals[k]
		_apply(idx[k])


func reset() -> void:
	for i in depths.size():
		depths[i] = 0.0
		_apply(i)


# --- visuals -----------------------------------------------------------------

func _make_grave(i: int) -> Node3D:
	var g := Node3D.new()
	g.name = "Grave_%02d" % i

	var stone := StaticBody3D.new()
	stone.position = Vector3(0, 0.55, -1.3)
	var sm := MeshInstance3D.new()
	var sb := BoxMesh.new()
	sb.size = Vector3(0.9, 1.1, 0.2)
	sb.material = _mat(Color(0.45, 0.45, 0.48))
	sm.mesh = sb
	stone.add_child(sm)
	var sc := CollisionShape3D.new()
	var ss := BoxShape3D.new()
	ss.size = sb.size
	sc.shape = ss
	stone.add_child(sc)
	g.add_child(stone)

	# Mound: shrinks as you dig.
	var mound := MeshInstance3D.new()
	mound.name = "Mound"
	var mb := BoxMesh.new()
	mb.size = Vector3(1.0, 0.25, 2.0)
	mb.material = _mat(Color(0.3, 0.22, 0.14))
	mound.mesh = mb
	g.add_child(mound)

	# Hole: dark box that deepens as you dig (drawn just above ground so it reads from above).
	var hole := MeshInstance3D.new()
	hole.name = "Hole"
	var hb := BoxMesh.new()
	hb.size = Vector3(1.0, 0.02, 2.0)
	hb.material = _mat(Color(0.03, 0.02, 0.01))
	hole.mesh = hb
	hole.position.y = 0.011
	g.add_child(hole)

	# Spoil heap beside the grave: grows as you dig.
	var heap := MeshInstance3D.new()
	heap.name = "Heap"
	var hp := BoxMesh.new()
	hp.size = Vector3(1.0, 1.0, 1.6)
	hp.material = _mat(Color(0.35, 0.26, 0.16))
	heap.mesh = hp
	heap.position = Vector3(1.2, 0, 0)
	g.add_child(heap)

	# Coffin lid, visible once you're down.
	var lid := MeshInstance3D.new()
	lid.name = "Lid"
	var lb := BoxMesh.new()
	lb.size = Vector3(0.6, 0.03, 1.7)
	lb.material = _mat(Color(0.4, 0.25, 0.12))
	lid.mesh = lb
	lid.position.y = 0.03
	g.add_child(lid)
	return g


func _apply(i: int) -> void:
	var g := _graves[i]
	var d := depths[i]
	var mound: MeshInstance3D = g.get_node("Mound")
	mound.scale.y = maxf(0.01, 1.0 - d * 1.5)
	mound.position.y = 0.125 * mound.scale.y
	mound.visible = d < 0.66
	var hole: MeshInstance3D = g.get_node("Hole")
	hole.visible = d > 0.02
	hole.scale.x = clampf(d * 3.0, 0.2, 1.0)
	var heap: MeshInstance3D = g.get_node("Heap")
	heap.visible = d > 0.02
	heap.scale = Vector3(1, maxf(0.01, d * 0.9), 1)
	heap.position.y = heap.scale.y * 0.5
	g.get_node("Lid").visible = d >= 1.0


func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	return m
