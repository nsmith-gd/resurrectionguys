class_name Ragdoll
extends Node3D
## Greybox jointed ragdoll: pelvis, torso, head, two arms, two legs as rigid
## bodies on cone-twist joints. Built at a standing pose (feet at the node's
## origin) and launched with a velocity. Parts don't collide with each other
## (layer 4), only with the world and props (layer 1), which keeps it stable.

const LAYER := 1 << 3  # physics layer 4: ragdoll parts

var parts := {}  # name -> RigidBody3D
var pelvis: RigidBody3D
var head: RigidBody3D


## Spawns a ragdoll standing at `xform` (feet at origin), moving at `velocity`.
static func spawn(parent: Node, xform: Transform3D, velocity: Vector3, color: Color) -> Ragdoll:
	var r := Ragdoll.new()
	r.name = "Ragdoll"
	parent.add_child(r)
	r.global_transform = xform
	r._build(color)
	for b in r.parts.values():
		var rb := b as RigidBody3D
		rb.linear_velocity = velocity
	return r


func _build(color: Color) -> void:
	var cloth := _mat(color)
	var skin := _mat(Color(0.85, 0.72, 0.6))
	pelvis = _part("pelvis", _box(Vector3(0.34, 0.22, 0.2)), Vector3(0, 0.95, 0), 15.0, cloth)
	var torso := _part("torso", _box(Vector3(0.4, 0.46, 0.22)), Vector3(0, 1.3, 0), 25.0, cloth)
	head = _part("head", _sphere(0.13), Vector3(0, 1.66, 0), 5.0, skin)
	var arm_l := _part("arm_l", _capsule(0.06, 0.62), Vector3(-0.27, 1.2, 0), 4.0, cloth)
	var arm_r := _part("arm_r", _capsule(0.06, 0.62), Vector3(0.27, 1.2, 0), 4.0, cloth)
	var leg_l := _part("leg_l", _capsule(0.08, 0.86), Vector3(-0.1, 0.43, 0), 10.0, cloth)
	var leg_r := _part("leg_r", _capsule(0.08, 0.86), Vector3(0.1, 0.43, 0), 10.0, cloth)

	# x = bend forward/back, y = twist, z = sideways.
	_joint(pelvis, torso, Vector3(0, 1.07, 0), Vector2(-20, 40), 15, Vector2(-15, 15))
	_joint(torso, head, Vector3(0, 1.53, 0), Vector2(-40, 40), 35, Vector2(-25, 25))
	_joint(torso, arm_l, Vector3(-0.27, 1.5, 0), Vector2(-100, 100), 30, Vector2(-100, 15))
	_joint(torso, arm_r, Vector3(0.27, 1.5, 0), Vector2(-100, 100), 30, Vector2(-15, 100))
	_joint(pelvis, leg_l, Vector3(-0.1, 0.86, 0), Vector2(-30, 90), 10, Vector2(-40, 10))
	_joint(pelvis, leg_r, Vector3(0.1, 0.86, 0), Vector2(-30, 90), 10, Vector2(-10, 40))


func _part(part_name: String, shape: Shape3D, local_pos: Vector3, mass: float, mat: Material) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.name = part_name
	rb.mass = mass
	rb.collision_layer = LAYER
	rb.collision_mask = 1
	rb.linear_damp = 0.05
	rb.angular_damp = 0.8
	var pm := PhysicsMaterial.new()
	pm.friction = 0.9
	pm.bounce = 0.05
	rb.physics_material_override = pm
	var col := CollisionShape3D.new()
	col.shape = shape
	rb.add_child(col)
	var mi := MeshInstance3D.new()
	mi.mesh = _mesh_for(shape)
	mi.material_override = mat
	rb.add_child(mi)
	add_child(rb)
	rb.position = local_pos
	parts[part_name] = rb
	return rb


## 6-DOF joint at `local_anchor` (frame aligned with the ragdoll's standing pose):
## positions locked, rotation limited per axis to [-x,x], [-y,y] (twist), [-z,z] degrees.
## Generic6DOF is far more stable than ConeTwist in Godot Physics under hard impacts.
func _joint(a: RigidBody3D, b: RigidBody3D, local_anchor: Vector3, lim_x: Vector2, lim_y: float, lim_z: Vector2) -> void:
	var j := Generic6DOFJoint3D.new()
	add_child(j)
	j.position = local_anchor
	j.set_flag_x(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
	j.set_flag_y(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
	j.set_flag_z(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
	j.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, deg_to_rad(lim_x.x))
	j.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, deg_to_rad(lim_x.y))
	j.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, deg_to_rad(-lim_y))
	j.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, deg_to_rad(lim_y))
	j.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, deg_to_rad(lim_z.x))
	j.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, deg_to_rad(lim_z.y))
	j.node_a = j.get_path_to(a)
	j.node_b = j.get_path_to(b)


func speed() -> float:
	return pelvis.linear_velocity.length()


func part_rids() -> Array[RID]:
	var out: Array[RID] = []
	for b in parts.values():
		out.append((b as RigidBody3D).get_rid())
	return out


## Push every part (e.g. a shove or a hit).
func add_velocity(v: Vector3) -> void:
	for b in parts.values():
		(b as RigidBody3D).linear_velocity += v


static func _box(size: Vector3) -> BoxShape3D:
	var s := BoxShape3D.new()
	s.size = size
	return s


static func _sphere(r: float) -> SphereShape3D:
	var s := SphereShape3D.new()
	s.radius = r
	return s


static func _capsule(r: float, h: float) -> CapsuleShape3D:
	var s := CapsuleShape3D.new()
	s.radius = r
	s.height = h
	return s


static func _mesh_for(shape: Shape3D) -> Mesh:
	if shape is BoxShape3D:
		var m := BoxMesh.new()
		m.size = (shape as BoxShape3D).size
		return m
	if shape is SphereShape3D:
		var m := SphereMesh.new()
		m.radius = (shape as SphereShape3D).radius
		m.height = m.radius * 2.0
		return m
	var c := CapsuleMesh.new()
	c.radius = (shape as CapsuleShape3D).radius
	c.height = (shape as CapsuleShape3D).height
	return c


static func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.95
	return m
