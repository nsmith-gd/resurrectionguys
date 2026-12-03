extends Node3D
## Scripted check for #7, lid outcomes: every coffin holds a body, loot, nothing, or a creature.
## The boss's grave is always a body and graves 1-4 by the gate hold one of each, so all four
## can be seen in one night. Opens those four with input commands (hold E) on the real map,
## checks what came out, pockets the loot by walking over it, then resets the night.
##   tools/godot.sh --headless res://tests/t7_check.tscn   -> "T7 PASS" / "T7 FAIL"

const Player := preload("res://scripts/game/player.gd")
const Churchyard := preload("res://scripts/game/churchyard.gd")
const ChurchyardMap := preload("res://scripts/world/churchyard_map.gd")

var p: CharacterBody3D
var yard: Node3D
var cmd := {"mx": 0.0, "mz": 0.0, "yaw": 0.0, "sprint": false, "jumps": 0, "dig": false, "use": false}
var fails := 0


func _ready() -> void:
	ChurchyardMap.build(self)
	yard = Churchyard.new()
	add_child(yard)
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
	await ticks(10)
	# The roll: always a body at the boss's grave, one of each by the gate, any seed.
	var roll_ok := true
	var seen := {}
	for s in 200:
		yard.roll_outcomes(s)
		var gate := []
		for g in Churchyard.SAMPLER_GRAVES:
			gate.append(int(yard.outcomes[g]))
		gate.sort()
		if yard.outcomes[Churchyard.BOSS_GRAVE] != Churchyard.OUT_BODY or gate != [0, 1, 2, 3]:
			roll_ok = false
		for i in range(5, yard.outcomes.size()):
			seen[int(yard.outcomes[i])] = true
	check(roll_ok, "200 rolls: boss's grave is a body, graves 1-4 hold one of each outcome")
	check(seen.size() == 4, "the rest of the yard can roll all four outcomes")
	yard.roll_outcomes(7)

	var found := {}
	for g in Churchyard.SAMPLER_GRAVES:
		var out: int = yard.outcomes[g]
		yard.depths[g] = 1.0 # the dig itself is t6's job
		yard._apply(g)
		check(await walk_to(yard.grave_position(g) + Vector3(0.9, 0, 0.6), 0.3), "walked to grave %d (%s)" % [g, Churchyard.OUTCOME_NAMES[out]])
		cmd.use = true
		for i in 150:
			await ticks(1)
			if yard.pry[g] >= 1.0:
				break
		cmd.use = false
		check(yard.pry[g] >= 1.0, "held E: grave %d's lid came off" % g)
		await ticks(30)
		var node: Node3D = yard.get_node("Grave_%02d" % g)
		match out:
			Churchyard.OUT_BODY:
				check(yard.bodies.has(g), "body: a ragdoll lies in the coffin, ready to sack")
			Churchyard.OUT_LOOT:
				var n := 0
				for c in node.get_children():
					if c.name.begins_with("Loot_"):
						n += 1
				check(n == 3 and yard.loot_left[g] == 7, "loot: three trinkets popped out")
				for k in Churchyard.LOOT_SPOTS.size():
					await walk_to(yard.loot_position(g, k), 0.3)
					await ticks(5)
				await ticks(5)
				check(yard.loot_total == 3 and yard.loot_left[g] == 0, "loot: walked over them, 3 pocketed (%d)" % yard.loot_total)
				var left := 0
				for c in node.get_children():
					if c.name.begins_with("Loot_") and not c.is_queued_for_deletion():
						left += 1
				check(left == 0, "loot: none left lying by the grave")
			Churchyard.OUT_EMPTY:
				check(not yard.bodies.has(g) and not yard.creatures.has(g) and node.get_node_or_null("Callout") != null, "empty: nothing inside, 'dead loss' callout")
			Churchyard.OUT_CREATURE:
				var c: Node3D = yard.creatures.get(g)
				check(c != null and c.is_in_group("creature"), "creature: something climbed out")
				if c:
					c.set_physics_process(false) # the chase is t12's job: let us open the rest
		found[out] = true
		# Step back out of the hole area before the next one.
	check(found.size() == 4, "all four outcomes seen in one night")

	yard.reset()
	await ticks(2)
	check(yard.bodies.is_empty() and yard.creatures.is_empty() and get_tree().get_nodes_in_group("loot").filter(func(n): return not n.is_queued_for_deletion()).is_empty(), "new night: open coffins cleared")
	check(yard.loot_total == 0, "new night: trinket count back to 0")

	print("T7 PASS" if fails == 0 else "T7 FAIL (%d)" % fails)
	get_tree().quit(0 if fails == 0 else 1)
