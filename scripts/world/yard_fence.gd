extends RefCounted
## Perimeter fence around the 40 x 40 m churchyard ground, so nobody walks off the edge.
## Static geometry: built identically on every peer. Taller than any jump can clear.

const HALF := 20.0
const HEIGHT := 2.0
const THICK := 0.25


static func build(parent: Node3D) -> void:
	var fence := StaticBody3D.new()
	fence.name = "Fence"
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.3, 0.26, 0.22)
	var sides := [
		[Vector3(0, HEIGHT / 2, -HALF), Vector3(HALF * 2 + THICK, HEIGHT, THICK)],
		[Vector3(0, HEIGHT / 2, HALF), Vector3(HALF * 2 + THICK, HEIGHT, THICK)],
		[Vector3(-HALF, HEIGHT / 2, 0), Vector3(THICK, HEIGHT, HALF * 2 + THICK)],
		[Vector3(HALF, HEIGHT / 2, 0), Vector3(THICK, HEIGHT, HALF * 2 + THICK)],
	]
	for s in sides:
		var col := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = s[1]
		col.shape = box
		col.position = s[0]
		fence.add_child(col)
		var mesh := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = s[1]
		bm.material = mat
		mesh.mesh = bm
		mesh.position = s[0]
		fence.add_child(mesh)
	parent.add_child(fence)
