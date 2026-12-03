extends Node3D
## Scripted check for #11: the greybox churchyard. Builds the real map + graves, then
## flood-fills the walkable ground from the crew spawn (a crewman-sized box swept
## over a 0.5 m grid) and checks every one of the 20 graves can be walked up to.
## Also prints walking times (crew walk speed) for the report.
##   tools/godot.sh --headless res://tests/t11_check.tscn   -> "T11 PASS" / "T11 FAIL"

const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const Player := preload("res://scripts/game/player.gd")

const CELL := 0.5
var fails := 0


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func _ready() -> void:
	ChurchyardMap.build(self)
	var yard := Churchyard.new()
	add_child(yard)
	await get_tree().physics_frame
	await get_tree().physics_frame

	var n: int = Churchyard.GRAVE_SPOTS.size()
	check(n == 20, "20 grave plots (%d)" % n)
	var min_gap := INF
	for i in n:
		for j in range(i + 1, n):
			min_gap = minf(min_gap, Churchyard.GRAVE_SPOTS[i].distance_to(Churchyard.GRAVE_SPOTS[j]))
	check(min_gap >= 3.5, "graves at least 3.5 m apart (closest %.1f m)" % min_gap)

	# Walkable grid: a crewman-sized box (feet lifted off the turf) touching nothing.
	var space := get_world_3d().direct_space_state
	var q := PhysicsShapeQueryParameters3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(CrewMotor.RADIUS * 2, CrewMotor.HEIGHT - 0.3, CrewMotor.RADIUS * 2)
	q.shape = box
	var nx := int(ChurchyardMap.HALF.x * 2 / CELL)
	var nz := int(ChurchyardMap.HALF.y * 2 / CELL)
	var free := PackedByteArray()
	free.resize(nx * nz)
	for iz in nz:
		for ix in nx:
			var p := _cell_pos(ix, iz)
			q.transform = Transform3D(Basis(), Vector3(p.x, 0.15 + box.size.y * 0.5, p.y))
			free[iz * nx + ix] = 1 if space.intersect_shape(q, 1).is_empty() else 0

	var blocked := 0
	for b in free:
		blocked += 1 - b
	check(free[_cell_of(ChurchyardMap.CHURCH_NAVE.get_center(), nx, nz)] == 0 and free[_cell_of(Vector2(ChurchyardMap.WAGON.x, ChurchyardMap.WAGON.z), nx, nz)] == 0,
			"the scan sees solid things: church and wagon are blocked (%d of %d cells blocked)" % [blocked, free.size()])

	# Dijkstra-ish BFS (8-neighbour) from the spawn: path distance in metres.
	var dist := PackedFloat32Array()
	dist.resize(nx * nz)
	dist.fill(INF)
	var start := _cell_of(Vector2(ChurchyardMap.SPAWN.x, ChurchyardMap.SPAWN.z), nx, nz)
	check(free[start] == 1, "spawn point is clear")
	dist[start] = 0.0
	var frontier := [start]
	var dirs := [[1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
			[1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]]
	while not frontier.is_empty():
		var next := []
		for c in frontier:
			var cx: int = c % nx
			var cz: int = c / nx
			for d in dirs:
				var x: int = cx + d[0]
				var z: int = cz + d[1]
				if x < 0 or z < 0 or x >= nx or z >= nz:
					continue
				var k := z * nx + x
				if free[k] == 0:
					continue
				if d[2] > 1.0 and (free[cz * nx + x] == 0 or free[z * nx + cx] == 0):
					continue # no corner cutting
				var nd: float = dist[c] + d[2] * CELL
				if nd < dist[k] - 0.001:
					dist[k] = nd
					next.append(k)
		frontier = next

	var far := 0.0
	var far_i := -1
	var unreachable := []
	for i in n:
		# Best reachable cell within digging reach of the grave centre.
		var g: Vector2 = Churchyard.GRAVE_SPOTS[i]
		var best := INF
		for iz in nz:
			for ix in nx:
				var k := iz * nx + ix
				if dist[k] < best and _cell_pos(ix, iz).distance_to(g) <= Player.DIG_REACH - 0.1:
					best = dist[k]
		if best == INF:
			unreachable.append(i)
		elif best > far:
			far = best
			far_i = i
	check(unreachable.is_empty(), "all 20 graves can be walked up to from the wagon %s" % ("" if unreachable.is_empty() else str(unreachable)))
	var across := 0.0
	for k in dist.size():
		if dist[k] != INF:
			across = maxf(across, dist[k])
	var walk := CrewMotor.WALK_SPEED
	print("  info farthest grave #%d: %.0f m from the wagon = %.0f s walk, %.0f s there and back"
			% [far_i, far, far / walk, 2.0 * far / walk])
	print("  info gate to the farthest corner: %.0f m = %.0f s walk" % [across, across / walk])
	var tour := _tour_length()
	print("  info a walk past all 20 graves and back to the wagon: ~%.0f m = %.0f s" % [tour, tour / walk])
	check(far > 40.0, "the far graves are a real haul (%.0f m)" % far)

	print("T11 PASS" if fails == 0 else "T11 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)


## Rough length of a tour: wagon -> nearest unvisited grave ... -> wagon (straight lines).
func _tour_length() -> float:
	var left: Array = Churchyard.GRAVE_SPOTS.duplicate()
	var at := Vector2(ChurchyardMap.WAGON.x, ChurchyardMap.WAGON.z)
	var total := 0.0
	while not left.is_empty():
		var bi := 0
		for i in left.size():
			if at.distance_to(left[i]) < at.distance_to(left[bi]):
				bi = i
		total += at.distance_to(left[bi])
		at = left[bi]
		left.remove_at(bi)
	return total + at.distance_to(Vector2(ChurchyardMap.WAGON.x, ChurchyardMap.WAGON.z))


func _cell_pos(ix: int, iz: int) -> Vector2:
	return Vector2(-ChurchyardMap.HALF.x + (ix + 0.5) * CELL, -ChurchyardMap.HALF.y + (iz + 0.5) * CELL)


func _cell_of(p: Vector2, nx: int, nz: int) -> int:
	var ix := clampi(int((p.x + ChurchyardMap.HALF.x) / CELL), 0, nx - 1)
	var iz := clampi(int((p.y + ChurchyardMap.HALF.y) / CELL), 0, nz - 1)
	return iz * nx + ix
