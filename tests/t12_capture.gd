extends Node
## Captures for #12 (not a check): in the real game, opens a restless coffin, runs from the
## creature, then lets it catch you. Stills to .ballast/media/t12/.
##   xvfb-run tools/godot.sh res://tests/t12_capture.tscn
const Churchyard := preload("res://scripts/game/churchyard.gd")
const Creature := preload("res://scripts/game/creature.gd")
const OUT := "res://.ballast/media/t12/"
const GRAVE := 6
var main: Node
var yard: Node3D
var me: Node3D
var cam: Camera3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "pitch": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}


func _ready() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	add_child(main)
	await get_tree().create_timer(1.0).timeout
	main._play_solo()
	await get_tree().create_timer(2.0).timeout
	yard = main._yard
	me = main._local_player()
	me.bot_input = func(_p): return cmd
	for w in get_tree().get_nodes_in_group("watchmen"):
		w.process_mode = Node.PROCESS_MODE_DISABLED # keep the lantern out of these shots
	var gp: Vector3 = yard.grave_position(GRAVE)
	me.global_position = gp + Vector3(0, 0.2, 1.5)
	yard.outcomes[GRAVE] = Churchyard.OUT_CREATURE
	yard.depths[GRAVE] = 1.0
	yard._apply(GRAVE)
	cam = Camera3D.new()
	add_child(cam)
	main._view_cam = cam
	cam.look_at_from_position(gp + Vector3(-4.5, 2.2, 5.5), gp + Vector3(0, 0.9, 0.5))
	await get_tree().create_timer(0.3).timeout
	cmd.use = true
	await get_tree().create_timer(1.6).timeout
	cmd.use = false
	var c: Node3D = yard.creatures.get(GRAVE)
	await shot("1-it-climbs-out.png", 0.6)
	# Run west; side-on camera follows.
	cmd.yaw = PI / 2.0
	me.look_yaw = cmd.yaw
	cmd.mz = 1.0
	cmd.sprint = true
	for i in 150:
		await get_tree().physics_frame
		var mid: Vector3 = (me.global_position + c.global_position) * 0.5
		cam.look_at_from_position(mid + Vector3(0, 3.0, 9.0), mid + Vector3(0, 0.8, 0))
	await shot("2-chased-jog-to-outrun-it.png", 0.0)
	for i in 900:
		await get_tree().physics_frame
		if c.state == Creature.GIVE_UP:
			break
	cmd.mz = 0.0
	cmd.sprint = false
	cam.look_at_from_position(me.global_position + Vector3(1.5, 2.0, 3.5), c.global_position + Vector3(0, 1.0, 0))
	await shot("3-outran-it-it-gives-up.png", 0.8)
	# Walk back and dawdle: it catches you.
	for i in 1200:
		await get_tree().physics_frame
		if c.state == Creature.IDLE:
			break
	c._state_t = 99.0 # skip its sulk
	cmd.yaw = -PI / 2.0
	cmd.mz = 1.0
	for i in 1200:
		await get_tree().physics_frame
		if me.downed:
			break
		if c.state == Creature.HUNT and me.global_position.distance_to(c.global_position) < 6.0:
			cmd.yaw = PI / 2.0 # turn and walk away (too slow)
	cmd.mz = 0.0
	await get_tree().create_timer(0.6).timeout
	var at: Vector3 = me.global_position
	cam.look_at_from_position(at + Vector3(2.5, 2.4, 3.5), at + Vector3(0, 0.4, 0))
	await shot("4-caught-knocked-flat.png", 0.4)
	main._view_cam = null
	await shot("5-down-first-person.png", 0.5)
	print("T12 CAPTURE done downed=%s" % me.downed)
	get_tree().quit(0)


func shot(name: String, wait: float) -> void:
	if wait > 0.0:
		await get_tree().create_timer(wait).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(OUT + name))
	print("  saved " + name + "  goal: " + main._goal.text.replace("\n", " / "))
