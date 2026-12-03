extends Node
## Scripted check for #4: ragdoll on a big fall or a hard hit, get up after ~2 s.
##   tools/godot.sh --headless res://tests/t4_check.tscn
## With a display (xvfb-run) and `-- --capture=DIR`: screenshots + GIF frames
## (third-person view of the grave jump, then first-person).

var yard: TestYard
var p: FirstPersonPlayer
var capture_dir := ""
var results := {}
var reasons: Array[String] = []
var spectator: Camera3D
var frame_n := {}


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--capture="):
			capture_dir = a.trim_prefix("--capture=")
	yard = (load("res://scenes/test_yard.tscn") as PackedScene).instantiate()
	add_child(yard)
	p = yard.player
	p.ragdolled.connect(func(r): reasons.append(r))
	spectator = Camera3D.new()
	spectator.fov = 60
	add_child(spectator)
	spectator.look_at_from_position(Vector3(3.2, 2.0, -2.0), Vector3(0, -0.8, -5.6))
	_run()


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func shot(name: String) -> void:
	if capture_dir == "":
		return
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(capture_dir.path_join(name))


func frame(seq: String, step := 3) -> void:
	await ticks(step)
	if capture_dir == "":
		return
	await RenderingServer.frame_post_draw
	var n: int = frame_n.get(seq, 0)
	DirAccess.make_dir_recursive_absolute(capture_dir.path_join(seq))
	get_viewport().get_texture().get_image().save_png(capture_dir.path_join("%s/f%03d.png" % [seq, n]))
	frame_n[seq] = n + 1


func place(pos: Vector3, yaw: float, pitch: float) -> void:
	p.global_position = pos
	p.velocity = Vector3.ZERO
	p.set_look(yaw, pitch)


## Run forward and jump; record ragdoll + get-up timing. Captures into `seq`.
func jump_into_pit(seq: String, n_frames: int) -> Dictionary:
	var r := {"ragdolled": false, "down_ticks": 0}
	reasons.clear()
	Input.action_press("move_forward")
	await ticks(10)
	Input.action_press("jump")
	var got_up_at := -1
	var down_at := -1
	for i in n_frames:
		await frame(seq)
		if i == 2:
			Input.action_release("jump")
			Input.action_release("move_forward")
		if p.is_ragdolled and down_at < 0:
			down_at = i
		if down_at >= 0 and not p.is_ragdolled and got_up_at < 0:
			got_up_at = i
	Input.action_release("move_forward")
	Input.action_release("jump")
	r.ragdolled = down_at >= 0
	r.reason = reasons[0] if reasons.size() > 0 else ""
	r.down_seconds = snappedf((got_up_at - down_at) * 3 / 60.0, 0.05) if got_up_at > 0 else -1.0
	r.feet_y_after = snappedf(p.global_position.y, 0.01)
	return r


func _run() -> void:
	await ticks(30)

	# A. Run-and-jump into the 2 m open grave (third-person view for the clip).
	if capture_dir != "":
		spectator.make_current()
	place(Vector3(0, 0, -3.6), 0, -0.25)
	await ticks(10)
	var a := await jump_into_pit("pit_third", 70)
	results.grave_2m = a
	# Can move again after getting up.
	var before := p.global_position
	Input.action_press("move_back")
	await ticks(20)
	Input.action_release("move_back")
	results.grave_2m.moves_after_getup = p.global_position.distance_to(before) > 0.3
	await ticks(10)

	# Same jump in first person (for captures).
	p.camera.make_current()
	place(Vector3(4, 0, -3.6), 0, -0.25)
	await ticks(10)
	var a2 := await jump_into_pit("pit_first", 60)
	results.grave_2m_first_person = a2.ragdolled
	await shot("pit-after-getup-first-person.png")

	# B. Walk into the 1 m grave: stumble in, no ragdoll.
	reasons.clear()
	place(Vector3(-4, 0, -4.0), 0, 0)
	await ticks(10)
	Input.action_press("move_forward")
	await ticks(60)
	Input.action_release("move_forward")
	await ticks(30)
	results.grave_1m_ragdolled = reasons.size() > 0
	results.grave_1m_feet_y = snappedf(p.global_position.y, 0.01)
	if p.is_ragdolled:
		p.get_up()

	# C. Plain jump on flat ground.
	reasons.clear()
	place(Vector3(10, 0, 10), 0, 0)
	await ticks(10)
	Input.action_press("jump")
	await ticks(3)
	Input.action_release("jump")
	await ticks(60)
	results.flat_jump_ragdolled = reasons.size() > 0

	# D. Hit by a crate flung at 12 m/s (and a skull at 14 m/s, which shouldn't floor you).
	reasons.clear()
	place(Vector3(10, 0, 10), 0, 0)
	await ticks(5)
	var skull: GrabbableProp = yard.props[yard.props.size() - 1]
	skull.global_position = Vector3(10, 1.2, 7)
	skull.linear_velocity = Vector3(0, 0, 14)
	await ticks(30)
	results.skull_hit_ragdolled = reasons.size() > 0
	reasons.clear()
	var crate: GrabbableProp = yard.props[3]
	crate.global_position = Vector3(10, 1.2, 6.5)
	crate.linear_velocity = Vector3(0, 0, 12)
	crate.angular_velocity = Vector3.ZERO
	if capture_dir != "":
		spectator.look_at_from_position(Vector3(13.5, 2.0, 12.5), Vector3(10, 0.6, 9))
		spectator.make_current()
	for i in 30:
		await frame("hit_third", 2)
	results.crate_hit_ragdolled = reasons.size() > 0 and reasons[0] == "hit"
	await ticks(200)
	results.crate_hit_got_up = not p.is_ragdolled

	# E. Walk straight into a lying body: no ragdoll.
	reasons.clear()
	p.camera.make_current()
	var body: GrabbableProp = yard.props[2]
	place(body.global_position + Vector3(0, -body.global_position.y, 2.0), 0, 0)
	await ticks(5)
	Input.action_press("move_forward")
	await ticks(60)
	Input.action_release("move_forward")
	results.walk_into_body_ragdolled = reasons.size() > 0

	print("T4 RESULTS ", JSON.stringify(results))
	var ok: bool = a.ragdolled and a.reason == "fall" and a.down_seconds >= 1.9 and a.down_seconds <= 4.2 \
		and a.feet_y_after < -1.5 and results.grave_2m.moves_after_getup and results.grave_2m_first_person \
		and not results.grave_1m_ragdolled and results.grave_1m_feet_y < -0.5 and not results.flat_jump_ragdolled \
		and not results.skull_hit_ragdolled and results.crate_hit_ragdolled and results.crate_hit_got_up \
		and not results.walk_into_body_ragdolled
	print("T4 PASS" if ok else "T4 FAIL")
	get_tree().quit(0 if ok else 1)
