extends Node
## Scripted check for #3: walk, sprint drains stamina, jump, grab a 70 kg body
## and throw it, grab and throw a crate. Prints results + PASS/FAIL, exit code.
##   tools/godot.sh --headless res://tests/t3_check.tscn
## With a display (xvfb-run) and `-- --capture=DIR` it also saves screenshots
## and numbered frames for a GIF.

var yard: TestYard
var p: FirstPersonPlayer
var capture_dir := ""
var frame_n := 0
var results := {}


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--capture="):
			capture_dir = a.trim_prefix("--capture=")
	yard = (load("res://scenes/test_yard.tscn") as PackedScene).instantiate()
	add_child(yard)
	p = yard.player
	_run()


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func hold(action: String, n: int) -> void:
	Input.action_press(action)
	await ticks(n)
	Input.action_release(action)


func tap(action: String) -> void:
	Input.action_press(action)
	await ticks(2)
	Input.action_release(action)
	await ticks(1)


func shot(name: String) -> void:
	if capture_dir == "":
		return
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(capture_dir.path_join(name))


func frame() -> void:
	if capture_dir == "":
		await ticks(4)
		return
	await ticks(4)
	await RenderingServer.frame_post_draw
	DirAccess.make_dir_recursive_absolute(capture_dir.path_join("frames"))
	get_viewport().get_texture().get_image().save_png(capture_dir.path_join("frames/f%03d.png" % frame_n))
	frame_n += 1


func place(pos: Vector3, yaw: float, pitch: float) -> void:
	p.global_position = pos
	p.velocity = Vector3.ZERO
	p.set_look(yaw, pitch)


func flat(a: Vector3, b: Vector3) -> float:
	return Vector2(a.x - b.x, a.z - b.z).length()


func _run() -> void:
	await ticks(30)
	await shot("01-spawn.png")

	var a := p.global_position
	await hold("move_forward", 60)
	results.walk_1s = snappedf(flat(a, p.global_position), 0.01)

	place(Vector3(8, 0, 10), 0, 0)
	await ticks(20)
	a = p.global_position
	Input.action_press("sprint")
	await hold("move_forward", 90)
	Input.action_release("sprint")
	results.sprint_1_5s = snappedf(flat(a, p.global_position), 0.01)
	results.stamina_after_sprint = snappedf(p.stamina, 0.1)

	await ticks(20)
	var y0 := p.global_position.y
	var peak := y0
	Input.action_press("jump")
	for i in 40:
		await ticks(1)
		peak = maxf(peak, p.global_position.y)
	Input.action_release("jump")
	results.jump_height = snappedf(peak - y0, 0.01)

	# Body #1 is at (-2, 0.3, -1); stand 2.2 m back and look down at it.
	place(Vector3(-2, 0, 1.2), 0, -0.55)
	await ticks(30)
	results.looking_at = p.carry.looking_at.label if p.carry.looking_at else ""
	await shot("02-look-at-body.png")
	await tap("grab")
	await ticks(30)
	results.holding = p.carry.held.label if p.carry.held else ""
	results.load_factor = snappedf(p.load_factor, 0.01)
	p.set_look(0, -0.1)
	await ticks(40)
	await shot("03-carrying-body.png")
	await hold("move_forward", 50)
	var body: GrabbableProp = p.carry.held if p.carry.held else yard.props[0]
	var b0 := body.global_position
	p.set_look(p.rotation.y, 0.15)
	await tap("primary")
	await ticks(8)
	await shot("04-throw.png")
	results.held_after_throw = p.carry.held != null
	await ticks(90)
	results.body_throw_distance = snappedf(flat(b0, body.global_position), 0.01)
	await shot("05-landed.png")

	# Crate: left-click grabs, left-click throws.
	place(Vector3(-8, 0, 1.0), 0, -0.6)
	await ticks(30)
	results.crate_look = p.carry.looking_at.label if p.carry.looking_at else ""
	await tap("primary")
	await ticks(20)
	results.crate_held = p.carry.held != null
	p.set_look(0, 0.2)
	await ticks(15)
	await tap("primary")
	results.crate_thrown = p.carry.held == null and p.carry.throws == 2

	# Clip: grab Body #2, swing it about, hurl it.
	var b2: GrabbableProp = yard.props[1]
	place(Vector3(b2.global_position.x, 0, b2.global_position.z + 2.2), 0, -0.55)
	await ticks(30)
	for i in 3:
		await frame()
	await tap("grab")
	for i in 6:
		p.set_look(p.rotation.y, -0.55 + i * 0.08)
		await frame()
	Input.action_press("move_right")
	for i in 6:
		p.set_look(p.rotation.y + 0.12, p.head.rotation.x)
		await frame()
	Input.action_release("move_right")
	for i in 6:
		p.set_look(p.rotation.y - 0.15, p.head.rotation.x)
		await frame()
	await tap("primary")
	for i in 14:
		await frame()

	print("T3 RESULTS ", JSON.stringify(results))
	var ok: bool = results.walk_1s > 2.5 and results.sprint_1_5s > results.walk_1s * 1.2 \
		and results.stamina_after_sprint < 80 and results.jump_height > 0.4 \
		and results.looking_at != "" and results.holding != "" and not results.held_after_throw \
		and results.body_throw_distance > 1.5 and results.crate_held and results.crate_thrown
	print("T3 PASS" if ok else "T3 FAIL")
	get_tree().quit(0 if ok else 1)
