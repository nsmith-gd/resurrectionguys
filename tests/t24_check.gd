extends Node3D
## Scripted check for #24: the networked crewman's capsule controller, simulated as the
## host (single player = host with nobody joined). Drives it with input commands only.
##   tools/godot.sh --headless res://tests/t24_check.tscn   -> "T24 PASS" / "T24 FAIL"

const Player := preload("res://scripts/game/player.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const YardFence := preload("res://scripts/world/yard_fence.gd")

var p: CharacterBody3D
var cmd := {}
var fails := 0


func _ready() -> void:
	# Same ground as main.gd (40 x 40, collision top at y = 0) plus the fence.
	var ground := StaticBody3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(40, 0.2, 40)
	col.shape = box
	col.position.y = -0.1
	ground.add_child(col)
	add_child(ground)
	YardFence.build(self)
	_run()


func spawn() -> void:
	if p:
		p.free()
	p = Player.new()
	p.setup(1, Color.WHITE)
	p.position = Vector3(0, 0.5, 0)
	cmd = {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false}
	p.bot_input = func(_pl): return cmd
	add_child(p)


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func _run() -> void:
	spawn()
	await ticks(60)
	check(p.grounded, "lands and stands on the ground")
	check(absf(p.position.y) < 0.05, "feet on the ground (y = %.3f)" % p.position.y)

	cmd.mz = 1.0
	await ticks(7)
	check(p.speed >= CrewMotor.WALK_SPEED - 0.01, "full walk speed within ~0.1 s (%.2f m/s)" % p.speed)
	cmd.sprint = true
	await ticks(10)
	check(p.speed >= CrewMotor.SPRINT_SPEED - 0.01, "sprint speed (%.2f m/s)" % p.speed)
	cmd.mz = 0.0
	cmd.sprint = false
	await ticks(7)
	check(p.speed < 0.01, "stops within ~0.1 s of letting go")

	var y0 := p.position.y
	cmd.jumps += 1
	var top := y0
	for i in 60:
		await ticks(1)
		top = maxf(top, p.position.y)
	check(top - y0 > 0.9 and top - y0 < 1.4, "jump clears %.2f m" % (top - y0))
	check(p.grounded and absf(p.position.y - y0) < 0.05, "lands again")

	var from := p.position
	cmd.yaw = PI / 2.0 # face -X
	cmd.mz = 1.0
	await ticks(30)
	var d := p.position - from
	check(d.x < -1.5 and absf(d.z) < 0.3, "moves the way it faces (moved %.2f, %.2f)" % [d.x, d.z])

	# Sprint-jump into the fence for 8 s in each of 8 directions: never through it.
	for k in 8:
		spawn()
		await ticks(20)
		cmd.yaw = k * PI / 4.0
		cmd.mz = 1.0
		cmd.sprint = true
		for i in 480:
			if i % 25 == 0:
				cmd.jumps += 1
			await ticks(1)
		var q := p.position
		check(absf(q.x) < YardFence.HALF and absf(q.z) < YardFence.HALF and q.y > -0.05,
			"direction %d stays inside the fence (%.2f, %.2f, %.2f)" % [k, q.x, q.y, q.z])

	print("T24 PASS" if fails == 0 else "T24 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
