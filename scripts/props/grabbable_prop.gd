class_name GrabbableProp
extends RigidBody3D
## A physics prop a player can pick up, carry and throw (bodies, crates, skulls...).

@export var label := "Thing"


## 70 kg shrouded corpse: a capsule lying on its side.
static func make_corpse(label_text := "Body") -> GrabbableProp:
	var p := GrabbableProp.new()
	p.label = label_text
	p.mass = 70.0
	p.angular_damp = 0.4
	var shape := CapsuleShape3D.new()
	shape.radius = 0.25
	shape.height = 1.7
	var mesh := CapsuleMesh.new()
	mesh.radius = 0.25
	mesh.height = 1.7
	p._add_shape(shape, mesh, Color(0.81, 0.78, 0.69), Basis(Vector3.RIGHT, PI / 2))
	p.physics_material_override = _mat(0.8, 0.05)
	return p


static func make_crate(label_text := "Crate") -> GrabbableProp:
	var p := GrabbableProp.new()
	p.label = label_text
	p.mass = 12.0
	var shape := BoxShape3D.new()
	shape.size = Vector3.ONE * 0.6
	var mesh := BoxMesh.new()
	mesh.size = Vector3.ONE * 0.6
	p._add_shape(shape, mesh, Color(0.48, 0.35, 0.2))
	p.physics_material_override = _mat(0.7, 0.1)
	return p


static func make_skull(label_text := "Skull") -> GrabbableProp:
	var p := GrabbableProp.new()
	p.label = label_text
	p.mass = 1.5
	p.angular_damp = 0.5
	var shape := SphereShape3D.new()
	shape.radius = 0.12
	var mesh := SphereMesh.new()
	mesh.radius = 0.12
	mesh.height = 0.24
	p._add_shape(shape, mesh, Color(0.9, 0.88, 0.8))
	p.physics_material_override = _mat(0.5, 0.35)
	return p


func _add_shape(shape: Shape3D, mesh: Mesh, color: Color, basis_rot := Basis.IDENTITY) -> void:
	var col := CollisionShape3D.new()
	col.shape = shape
	col.basis = basis_rot
	add_child(col)
	var mi := MeshInstance3D.new()
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.95
	mi.mesh = mesh
	mi.material_override = m
	mi.basis = basis_rot
	add_child(mi)


static func _mat(friction: float, bounce: float) -> PhysicsMaterial:
	var pm := PhysicsMaterial.new()
	pm.friction = friction
	pm.bounce = bounce
	return pm
