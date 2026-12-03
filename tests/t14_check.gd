extends Node3D
## Scripted check for #14: a downed crewman is a ragdoll; a mate holds E on it, drags it to
## the wagon, and the downed crewman comes back on their feet. Runs as the host with two
## crewmen (the rescuer is the local player; the victim is fed commands like a client).
##   tools/godot.sh --headless res://tests/t14_check.tscn   -> "T14 PASS" / "T14 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const CrewMotor := preload("res://scripts/game/crew_motor.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")

var yard: Node3D
var rescuer: CharacterBody3D
var victim: CharacterBody3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var vcmd := {"mx": 0.0, "mz": 0.0}
var vseq := 0
var fails := 0


func _ready() -> void:
	var ground := StaticBody3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(300, 0.2, 300)
	col.shape = box
	col.position.y = -0.1
	ground.add_child(col)
	add_child(ground)
	yard = Churchyard.new()
	add_child(yard)
	rescuer = Player.new()
	rescuer.setup(1, Color.WHITE, "Player 1")
	rescuer.position = Vector3(0, 0.1, 45.5)
	rescuer.bot_input = func(_p): return cmd
	add_child(rescuer)
	victim = Player.new()
	victim.setup(2, Color(0.3, 0.5, 0.8), "Player 2")
	victim.position = Vector3(0, 0.1, 47.5)
	add_child(victim)
	_run()


func ticks(n: int) -> void:
	for i in n:
		vseq += 1
		var c := CrewMotor.empty_command()
		c.merge(vcmd, true)
		c.seq = vseq
		victim.submit_command(c) # the victim's client keeps sending input
		await get_tree().physics_frame


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func _run() -> void:
	await ticks(30)
	victim.catch("Caught in the watchman's lantern!")
	for k in 5:
		if OS.has_environment("T14_DEBUG"):
			for pt in victim.ragdoll.parts:
				print(k, " ", pt.name, " ", pt.global_position, " ", pt.linear_velocity)
		await ticks(1)
	check(victim.downed, "caught: the crewman is down")
	check(victim.ragdoll != null and victim.ragdoll.parts.size() == 6, "down means a limp ragdoll body")
	var start: Vector3 = victim.ragdoll_torso()
	vcmd.mz = 1.0 # the downed player mashes forward: nothing happens
	for k in 6:
		await ticks(10)
		if OS.has_environment("T14_DEBUG"):
			print("torso ", victim.ragdoll_torso(), " v ", victim.ragdoll.parts[0].linear_velocity, " res ", rescuer.global_position, " drag ", rescuer.dragging)
	check(victim.ragdoll_torso().distance_to(start) < 1.0, "the downed crewman can't walk off on their own")
	check(victim.global_position.distance_to(victim.ragdoll_torso()) < 0.5, "their view rides with the limp body")

	await ticks(int(Player.ALL_DOWN_WAKE * 60) + 30)
	check(victim.downed, "with a mate still standing, nobody gets up on their own")

	# The mate grabs them (hold E) and walks to the wagon by the gate.
	cmd.use = true
	await ticks(3)
	check(rescuer.dragging, "a mate holding E next to them grabs the body")
	var w := ChurchyardMap.WAGON
	var t := 0
	while victim.downed and t < 900:
		var to: Vector3 = w - rescuer.global_position
		cmd.yaw = atan2(-to.x, -to.z)
		cmd.mz = 1.0
		await ticks(1)
		t += 1
		if t == 120:
			check(victim.ragdoll_torso().distance_to(start) > 2.0, "the body comes along behind them (%.1f m)" % victim.ragdoll_torso().distance_to(start))
	cmd.use = false
	cmd.mz = 0.0
	check(not victim.downed, "dragged to the wagon: back up (%.1f s of dragging)" % (t / 60.0))
	await ticks(5)
	check(victim.ragdoll == null, "the ragdoll is gone")
	check(victim.global_position.distance_to(ChurchyardMap.SPAWN) < 4.0, "standing beside the wagon (%s)" % victim.global_position)
	var p0: Vector3 = victim.global_position
	vcmd.mz = 1.0
	await ticks(30)
	check(victim.global_position.distance_to(p0) > 1.0, "and can walk again")
	check(not victim.can_be_caught(), "with a moment's grace from the watch")

	print("T14 PASS" if fails == 0 else "T14 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
