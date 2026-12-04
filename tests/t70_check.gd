extends Node3D
## Scripted check for #70: dragging a body and running back over it (or backing into it, or
## jumping onto it) must never launch the crewman. Runs as the host on the real churchyard map,
## input commands only: dig the boss's grave, pry the lid, drag the body clear, then abuse it.
##   tools/godot.sh --headless res://tests/t70_check.tscn   -> "T70 PASS" / "T70 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")

var p: CharacterBody3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0
var max_up := 0.0     # highest feet height seen above the ground under them
var max_vy := 0.0     # fastest upward speed seen
var watching := false


func _ready() -> void:
	ChurchyardMap.build(self)
	yard = Churchyard.new()
	add_child(yard)
	yard.first_night = true
	yard.dig_seconds = 2.0
	p = Player.new()
	p.setup(1, Color.WHITE)
	p.position = ChurchyardMap.SPAWN + Vector3(0, 0.2, 0)
	p.bot_input = func(_pl): return cmd
	add_child(p)
	_run()


func ticks(n: int) -> void:
	for i in n:
		await get_tree().physics_frame
		if watching:
			max_vy = maxf(max_vy, p.velocity.y)
			max_up = maxf(max_up, p.global_position.y)


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func walk_to(to: Vector3, near: float, max_s := 30.0) -> bool:
	for i in int(max_s * 60):
		var d := Vector2(to.x - p.global_position.x, to.z - p.global_position.z)
		if d.length() <= near:
			cmd.mz = 0.0
			return true
		cmd.yaw = atan2(-d.x, -d.y)
		cmd.mz = 1.0
		await ticks(1)
	cmd.mz = 0.0
	return false


func _run() -> void:
	await ticks(20)
	var boss := Churchyard.BOSS_GRAVE
	var gp: Vector3 = yard.grave_position(boss)
	await walk_to(gp + Vector3(0, 0, 1.4), 0.3)
	cmd.dig = true
	for i in 600:
		await ticks(1)
		if yard.depths[boss] >= 1.0:
			break
	cmd.dig = false
	cmd.use = true
	for i in 200:
		await ticks(1)
		if yard.bodies.has(boss):
			break
	cmd.use = false
	await ticks(60)
	check(yard.bodies.has(boss), "dug and pried: a body lies in the coffin")

	# Drag it out, away from the wagon (so it isn't banked), onto open grass north of the grave.
	cmd.use = true
	await ticks(10)
	check(p.dragging, "holding E grabs the body")
	var away: Vector3 = gp + Vector3(0, 0, -7.0)
	await walk_to(away, 0.4, 20.0)
	await ticks(30)
	var ground_y := p.global_position.y
	watching = true

	# 1. Turn round and sprint straight back over the body, still holding it, five times.
	for k in 5:
		cmd.yaw += PI
		cmd.sprint = true
		cmd.mz = 1.0
		await ticks(50)
	# 2. Walk backwards into it (it trails behind you, so you back onto it).
	cmd.sprint = false
	cmd.mz = -1.0
	await ticks(120)
	# 3. Let go, then walk and jump about on top of it.
	cmd.use = false
	cmd.mz = 0.0
	await ticks(30)
	var bp: Vector3 = yard.body_position(boss)
	for k in 4:
		var d := Vector2(bp.x - p.global_position.x, bp.z - p.global_position.z)
		cmd.yaw = atan2(-d.x, -d.y)
		cmd.mz = 1.0
		cmd.jumps += 1
		await ticks(40)
		cmd.mz = 0.0
		await ticks(20)
	watching = false
	cmd.mz = 0.0
	var up := max_up - ground_y
	print("  (highest feet %.2f m over the grass, fastest rise %.1f m/s; a jump is %.1f m/s)" % [up, max_vy, CrewMotor.JUMP_SPEED])
	check(max_vy <= CrewMotor.JUMP_SPEED + 0.5, "no launch: never rose faster than a normal jump (%.1f m/s)" % max_vy)
	check(up < 1.6, "no launch: feet never higher than a normal jump (%.2f m)" % up)
	check(yard.bodies.has(boss), "the body is still there to haul")

	print("T70 PASS" if fails == 0 else "T70 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
