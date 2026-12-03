extends Node3D
## Placeholder hostile (greybox): a hunched grey-green figure with two glowing eyes that
## climbs out of a "restless" coffin when its lid comes off. Built the same on every peer
## from the grave's replicated lid state, so everyone sees it rise.
## #7 only makes it rise and stand over its grave, swaying. Chasing comes in #12.

const BODY := Color(0.36, 0.42, 0.34)
const EYES := Color(1.0, 0.25, 0.1)
const RISE_TIME := 1.6

var grave := -1
var _t := 0.0
var _model: Node3D


func build(animate: bool) -> void:
	add_to_group("creature")
	_model = Node3D.new()
	_model.name = "Model"
	add_child(_model)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = BODY
	var body := MeshInstance3D.new()
	var cap := CapsuleMesh.new()
	cap.radius = 0.32
	cap.height = 1.7
	cap.material = mat
	body.mesh = cap
	body.position.y = 0.85
	body.rotation.x = deg_to_rad(14.0) # hunched forward
	_model.add_child(body)
	var head := MeshInstance3D.new()
	var hs := SphereMesh.new()
	hs.radius = 0.2
	hs.height = 0.36
	hs.material = mat
	head.mesh = hs
	head.position = Vector3(0, 1.62, -0.2)
	_model.add_child(head)
	var eye_mat := StandardMaterial3D.new()
	eye_mat.albedo_color = EYES
	eye_mat.emission_enabled = true
	eye_mat.emission = EYES
	eye_mat.emission_energy_multiplier = 4.0
	eye_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for x in [-0.07, 0.07]:
		var eye := MeshInstance3D.new()
		var es := SphereMesh.new()
		es.radius = 0.035
		es.height = 0.07
		es.material = eye_mat
		eye.mesh = es
		eye.position = Vector3(x, 1.66, -0.38)
		_model.add_child(eye)
	var glow := OmniLight3D.new()
	glow.light_color = EYES
	glow.light_energy = 0.8
	glow.omni_range = 2.5
	glow.position = Vector3(0, 1.66, -0.5)
	_model.add_child(glow)
	if animate:
		# Climbs up out of the coffin, then steps onto the turf at the grave's foot.
		_model.position.y = -1.7
		var t := create_tween()
		t.tween_property(_model, "position:y", 0.0, RISE_TIME).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)


func _process(delta: float) -> void:
	_t += delta
	if _model:
		_model.rotation.z = sin(_t * 1.7) * 0.08 # sways where it stands
