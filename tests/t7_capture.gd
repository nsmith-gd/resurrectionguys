extends Node
## Captures for #7 (not a check): opens the four gate graves in the real game scene and
## saves one still per outcome to .ballast/media/t7/.  xvfb-run tools/godot.sh res://tests/t7_capture.tscn
const Churchyard := preload("res://scripts/game/churchyard.gd")
const OUT := "res://.ballast/media/t7/"
var main: Node
var yard: Node3D
var cam: Camera3D


func _ready() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	add_child(main)
	await get_tree().create_timer(1.0).timeout
	main._play_solo()
	await get_tree().create_timer(2.0).timeout
	yard = main._yard
	main._local_player().global_position = Vector3(0, 1, 40) # out of shot
	cam = Camera3D.new()
	add_child(cam)
	main._view_cam = cam
	yard.roll_outcomes(7)
	var n := 1
	for g in Churchyard.SAMPLER_GRAVES:
		var gp: Vector3 = yard.grave_position(g)
		yard.depths[g] = 1.0
		yard._apply(g)
		yard.pry[g] = 1.0
		yard._apply_lid(g, true)
		cam.look_at_from_position(gp + Vector3(2.6, 2.4, 3.6), gp + Vector3(0, 0.5, 0.4))
		var what: String = Churchyard.OUTCOME_NAMES[yard.outcomes[g]]
		if what == "creature":
			await shot("%d-creature-rising.png" % n, 0.7)
			n += 1
		await shot("%d-%s.png" % [n, what], 1.8)
		n += 1
	# All four, side by side by the gate.
	var mid: Vector3 = (yard.grave_position(1) + yard.grave_position(4)) * 0.5
	cam.look_at_from_position(mid + Vector3(-2, 9, 13), mid + Vector3(0, 0, 1))
	await shot("%d-all-four-by-the-gate.png" % n, 0.5)
	get_tree().quit(0)


func shot(name: String, wait: float) -> void:
	await get_tree().create_timer(wait).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name)
