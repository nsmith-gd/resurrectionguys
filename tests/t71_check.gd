extends Node3D
## Scripted check for #71: a hauled body is carried in front of the crewman, held up off the
## ground, with its head and legs swinging; it still banks at the wagon. Runs as the host on the real churchyard map,
## input commands only: dig the boss's grave, pry the lid, drag the body clear, carry it about, then to the wagon.
##   tools/godot.sh --headless res://tests/t71_check.tscn   -> "T71 PASS" / "T71 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")

var p: CharacterBody3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0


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

	cmd.use = true
	await ticks(10)
	check(p.dragging, "holding E picks the body up")
	await ticks(60) # lift it out of the hole
	var body: Node = yard.bodies[boss]
	var torso: RigidBody3D = body.parts[0]
	var leg: RigidBody3D = body.parts[4]
	# Walk on open grass north of the grave (away from the wagon), weaving, then stop dead.
	var ahead_ok := 0
	var high_ok := 0
	var n := 0
	var flat_ok := 0
	var leg_min := Vector3.INF
	var leg_max := -Vector3.INF
	for i in 360:
		cmd.yaw = sin(i / 60.0) * 0.9 # yaw 0 faces -Z (north)
		cmd.mz = 1.0 if i < 300 else 0.0
		await ticks(1)
		if i < 40:
			continue
		var fwd := -p.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		var rel: Vector3 = torso.global_position - p.global_position
		var a := rel.dot(fwd)
		n += 1
		if n % 40 == 0:
			print("    ahead %.2f up %.2f" % [a, rel.y])
		if a > 0.35 and a < 1.3:
			ahead_ok += 1
		if rel.y > 0.6 and rel.y < 1.4:
			high_ok += 1
		if torso.global_basis.y.normalized().dot(Vector3.UP) > 0.7:
			flat_ok += 1
		var lr: Vector3 = torso.global_transform.affine_inverse() * leg.global_position
		leg_min = leg_min.min(lr)
		leg_max = leg_max.max(lr)
	var swing := (leg_max - leg_min).length()
	print("  (torso in front %d/%d ticks, held up %d/%d, lying across the arms %d/%d, leg swing %.2f m)" % [ahead_ok, n, high_ok, n, flat_ok, n, swing])
	check(flat_ok >= n * 0.8, "it lies across his arms (torso flat), not hanging upright")
	check(ahead_ok >= n * 0.9, "the body stays in front of the crewman while he walks and turns")
	check(high_ok >= n * 0.9, "it's held up off the ground (torso at waist height), not dragged")
	check(swing > 0.1, "its legs swing on their own as he moves (ragdoll sway)")
	check(p.dragging, "still holding it")

	var w := ChurchyardMap.WAGON
	await walk_to(w + Vector3(-1.0, 0, -2.0), 0.4, 40.0)
	for i in 120:
		if yard.banked_count() > 0:
			break
		await ticks(1)
	cmd.use = false
	check(yard.banked_count() == 1, "carried to the wagon: banked (%d)" % yard.banked_count())

	print("T71 PASS" if fails == 0 else "T71 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
