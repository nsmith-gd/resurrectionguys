extends Node3D
## A greybox corpse ragdoll found in a coffin: torso, head, two arms, two legs joined by
## ball joints. HOST simulates it; clients get the same node (created from the grave's
## replicated "opened" state) with frozen parts that just follow the host's pose stream.
## Lies along the grave's long axis, head toward the headstone (-Z).

const PART_COUNT := 6
const SKIN := Color(0.78, 0.74, 0.64) # shroud
## Bodies live on their own physics layer (layer 3, bit value 4). They rest on the world (layer 1)
## and on each other, but the crew (mask 1) walks through them: a CharacterBody standing on a
## dragged, spring-driven ragdoll picks up its speed and gets flung into the air (#70).
const BODY_LAYER := 4
const BODY_MASK := 1 | BODY_LAYER
const SKIN_HEAD := Color(0.7, 0.66, 0.6)

var parts: Array[RigidBody3D] = []
var simulated := false
## Set before build(): colours (a downed crewman wears his own), and whether the
## frozen client-side copy still blocks things (false = drawn only).
var skin_color := SKIN
var head_color := SKIN_HEAD
var client_solid := true


## Build the ragdoll. `simulate` = true on the host (real physics), false on clients.
func build(simulate: bool) -> void:
	simulated = simulate
	# name, size, local position (lying flat, y = half thickness), mass
	var torso := _part("Torso", Vector3(0.38, 0.22, 0.62), Vector3(0, 0.12, -0.2), 32.0, skin_color)
	var head := _part("Head", Vector3(0.22, 0.22, 0.24), Vector3(0, 0.12, -0.68), 5.0, head_color)
	var arm_l := _part("ArmL", Vector3(0.11, 0.11, 0.62), Vector3(-0.27, 0.07, -0.15), 4.0, skin_color)
	var arm_r := _part("ArmR", Vector3(0.11, 0.11, 0.62), Vector3(0.27, 0.07, -0.15), 4.0, skin_color)
	var leg_l := _part("LegL", Vector3(0.15, 0.15, 0.86), Vector3(-0.1, 0.09, 0.56), 12.5, skin_color)
	var leg_r := _part("LegR", Vector3(0.15, 0.15, 0.86), Vector3(0.1, 0.09, 0.56), 12.5, skin_color)
	if simulate:
		_joint(torso, head, Vector3(0, 0.12, -0.53))
		_joint(torso, arm_l, Vector3(-0.22, 0.1, -0.44))
		_joint(torso, arm_r, Vector3(0.22, 0.1, -0.44))
		_joint(torso, leg_l, Vector3(-0.1, 0.1, 0.12))
		_joint(torso, leg_r, Vector3(0.1, 0.1, 0.12))


func _part(n: String, size: Vector3, pos: Vector3, m: float, color: Color) -> RigidBody3D:
	var rb := RigidBody3D.new()
	rb.name = n
	rb.mass = m
	rb.position = pos
	rb.linear_damp = 0.3
	rb.angular_damp = 1.5
	rb.collision_layer = BODY_LAYER
	rb.collision_mask = BODY_MASK
	if not simulated:
		if not client_solid:
			rb.collision_layer = 0
			rb.collision_mask = 0
		rb.freeze = true
		rb.freeze_mode = RigidBody3D.FREEZE_MODE_KINEMATIC
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	col.shape = box
	rb.add_child(col)
	var mesh := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	bm.material = mat
	mesh.mesh = bm
	rb.add_child(mesh)
	add_child(rb)
	parts.append(rb)
	return rb


func _joint(a: RigidBody3D, b: RigidBody3D, at: Vector3) -> void:
	var j := PinJoint3D.new()
	j.position = at
	add_child(j)
	j.node_a = j.get_path_to(a)
	j.node_b = j.get_path_to(b)


## True while any part is still moving (host: worth streaming the pose).
func is_moving() -> bool:
	for p in parts:
		if not p.sleeping and p.linear_velocity.length_squared() + p.angular_velocity.length_squared() > 0.0004:
			return true
	return false


## Pose as 7 floats per part (position xyz in this node's space, rotation quaternion xyzw).
func get_pose() -> PackedFloat32Array:
	var out := PackedFloat32Array()
	for p in parts:
		var q := p.transform.basis.get_rotation_quaternion()
		out.append_array([p.position.x, p.position.y, p.position.z, q.x, q.y, q.z, q.w])
	return out


func set_pose(pose: PackedFloat32Array) -> void:
	if pose.size() != parts.size() * 7:
		return
	for i in parts.size():
		var o := i * 7
		var p := parts[i]
		p.transform = Transform3D(Basis(Quaternion(pose[o + 3], pose[o + 4], pose[o + 5], pose[o + 6])),
			Vector3(pose[o], pose[o + 1], pose[o + 2]))
