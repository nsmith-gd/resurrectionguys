class_name StaticBatch
## Draw-call cuts for the look-dev plot (#103): merges every drawn static mesh under some nodes
## into one mesh per (material, casts shadow), keeping the collision bodies as they are.
## The plot's materials are world-mapped (triplanar), so merged geometry looks exactly the same.
## Transparent surfaces (lantern glass, haze, contact shadows) and anything on another render
## layer (the crew body) are left alone.

## Props whose largest side is under this stop casting shadows (clods, gravel, rings, hooks).
const SMALL_PROP := 0.3
## Batches are split into CELL x CELL metre squares, so the camera, the moon's shadow splits and
## the lantern's shadow can still skip what's out of their reach.
const CELL := 8.0


## Turns off shadow casting on small meshes under `roots`. Returns how many.
static func small_props_no_shadow(roots: Array) -> int:
	var n := 0
	for r in roots:
		for mi in (r as Node).find_children("*", "MeshInstance3D", true, false):
			var g := mi as MeshInstance3D
			if g.mesh == null or g.cast_shadow == GeometryInstance3D.SHADOW_CASTING_SETTING_OFF:
				continue
			var size := g.mesh.get_aabb().size * g.global_transform.basis.get_scale()
			if maxf(size.x, maxf(size.y, size.z)) < SMALL_PROP:
				g.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				n += 1
	return n


## Merges the drawn meshes under each of `roots` into children of `into` (one MeshInstance3D per
## material and shadow setting). Returns [meshes before, meshes after].
static func merge(into: Node3D, roots: Array) -> Array[int]:
	var groups := {} # key -> {mat, shadow, verts, normals, uvs}
	var before := 0
	var inv := into.global_transform.affine_inverse()
	for r in roots:
		for node in (r as Node).find_children("*", "MeshInstance3D", true, false):
			var mi := node as MeshInstance3D
			if mi.mesh == null or not mi.is_visible_in_tree() or mi.layers != 1 or mi.visibility_range_end > 0.0:
				continue
			var xf: Transform3D = inv * mi.global_transform
			var nb := xf.basis.inverse().transposed()
			var took := false
			for s in mi.mesh.get_surface_count():
				var mat: Material = mi.material_override if mi.material_override else mi.get_active_material(s)
				if mat == null or _transparent(mat):
					continue
				var c := (inv * mi.global_position)
				var key := "%d/%d/%d/%d" % [mat.get_instance_id(), mi.cast_shadow, floori(c.x / CELL), floori(c.z / CELL)]
				if not groups.has(key):
					groups[key] = {"mat": mat, "shadow": mi.cast_shadow, "v": PackedVector3Array(), "n": PackedVector3Array(), "uv": PackedVector2Array()}
				var g: Dictionary = groups[key]
				var a := mi.mesh.surface_get_arrays(s)
				var vs: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
				var ns = a[Mesh.ARRAY_NORMAL]
				var uvs = a[Mesh.ARRAY_TEX_UV]
				var idx = a[Mesh.ARRAY_INDEX]
				var order: PackedInt32Array = idx if idx != null and idx.size() > 0 else PackedInt32Array(range(vs.size()))
				for i in order:
					g["v"].append(xf * vs[i])
					g["n"].append((nb * ns[i]).normalized() if ns != null and ns.size() > i else Vector3.UP)
					g["uv"].append(uvs[i] if uvs != null and uvs.size() > i else Vector2.ZERO)
				took = true
			if took:
				before += 1
				# Drawn only by the batch from now on: drop the mesh (its parent body keeps collision).
				mi.get_parent().remove_child(mi)
				mi.queue_free()
	var after := 0
	for key in groups:
		var g: Dictionary = groups[key]
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = g["v"]
		arrays[Mesh.ARRAY_NORMAL] = g["n"]
		arrays[Mesh.ARRAY_TEX_UV] = g["uv"]
		var am := ArrayMesh.new()
		am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		var out := MeshInstance3D.new()
		out.name = "Batch%d" % after
		out.mesh = am
		out.material_override = g["mat"]
		out.cast_shadow = g["shadow"]
		into.add_child(out)
		after += 1
	return [before, after]


static func _transparent(m: Material) -> bool:
	if m is BaseMaterial3D:
		return (m as BaseMaterial3D).transparency != BaseMaterial3D.TRANSPARENCY_DISABLED
	return true # shader materials: leave them be
