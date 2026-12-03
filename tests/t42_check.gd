extends Node
## Scripted check for #42: the online-session transport (MessagePeer, the same code that
## runs over Steam's relay) on an in-memory wire. Host + clients in one process:
##   - 5 clients get in (6 players), each with its own peer id; a 6th is turned away with
##     "That game is full (6 players).";
##   - data flows both ways, broadcast reaches every client;
##   - a client leaving (BYE) or going silent (timeout) drops only that peer on the host;
##   - the host leaving ends the session for every client;
##   - join codes: normalising and validation.
##   tools/godot.sh --headless res://tests/t42_check.tscn   -> "T42 PASS" / "T42 FAIL"

const MessagePeer := preload("res://scripts/net/message_peer.gd")
const NetScript := preload("res://scripts/net/net.gd")


## In-memory wire: a shared "network" of mailboxes keyed by address.
class Wire extends RefCounted:
	var net: Dictionary
	var addr: int
	var mute := false # stop sending (simulates a crashed / unplugged player)
	func _init(n: Dictionary, a: int) -> void:
		net = n
		addr = a
		net[a] = []
	func my_address() -> int:
		return addr
	func send(to: int, data: PackedByteArray, _reliable: bool) -> void:
		if not mute and net.has(to):
			net[to].append([addr, data])
	func receive() -> Array:
		var out: Array = net[addr]
		net[addr] = []
		return out
	func forget(_a: int) -> void:
		pass
	func shutdown() -> void:
		pass
	func max_message_size() -> int:
		return 1200


var fails := 0
var net := {}


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		fails += 1


func pump(peers: Array, n := 3) -> void:
	for i in n:
		for p in peers:
			p.poll()


func _ready() -> void:
	var host := MessagePeer.new()
	host.create_host(Wire.new(net, 1000), 5)
	var joined := []
	var left := []
	host.peer_connected.connect(func(id): joined.append(id))
	host.peer_disconnected.connect(func(id): left.append(id))
	var clients := []
	var wires := []
	for i in 6:
		var w := Wire.new(net, 2000 + i)
		var c := MessagePeer.new()
		c.create_client(w, 1000)
		clients.append(c)
		wires.append(w)
	var all := [host] + clients
	pump(all, 4)
	var connected := clients.filter(func(c): return c.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED)
	check(connected.size() == 5, "5 clients connected (6 players): %d" % connected.size())
	check(joined.size() == 5 and host.client_count() == 5, "host saw 5 joins")
	var ids := {}
	for c in connected:
		ids[c.get_unique_id()] = true
	check(ids.size() == 5 and not ids.has(1) and not ids.has(0), "unique peer ids, none is 1")
	var sixth: MultiplayerPeer = clients[5]
	check(sixth.get_connection_status() == MultiplayerPeer.CONNECTION_DISCONNECTED, "6th client turned away")
	check(sixth.reject_reason == "That game is full (6 players).", "full message: '%s'" % sixth.reject_reason)

	# client -> host
	var c0: MultiplayerPeer = clients[0]
	c0.transfer_mode = MultiplayerPeer.TRANSFER_MODE_RELIABLE
	c0.set_target_peer(1)
	c0.put_packet(PackedByteArray([7, 8, 9]))
	pump(all)
	check(host.get_available_packet_count() == 1 and host.get_packet_peer() == c0.get_unique_id(), "client->host packet tagged with sender")
	check(host.get_packet() == PackedByteArray([7, 8, 9]), "client->host payload intact")
	# host broadcast
	host.set_target_peer(0)
	host.put_packet(PackedByteArray([1, 2]))
	pump(all)
	var got := 0
	for c in connected:
		if c.get_available_packet_count() == 1 and c.get_packet_peer() == 1 and c.get_packet() == PackedByteArray([1, 2]):
			got += 1
	check(got == 5, "broadcast reached all 5 clients")
	# unreliable_ordered: an older packet arriving late is dropped
	host.transfer_mode = MultiplayerPeer.TRANSFER_MODE_UNRELIABLE_ORDERED
	host.set_target_peer(c0.get_unique_id())
	host.put_packet(PackedByteArray([1]))
	host.put_packet(PackedByteArray([2]))
	var box: Array = net[2000]
	box.reverse() # deliver newest first
	pump(all)
	check(c0.get_available_packet_count() == 1 and c0.get_packet() == PackedByteArray([2]), "out-of-order unreliable_ordered packet dropped")

	# client leaves cleanly
	var c1: MultiplayerPeer = clients[1]
	var c1_id := c1.get_unique_id()
	c1.close()
	pump(all)
	check(left == [c1_id] and host.client_count() == 4, "client leave drops just that peer")
	# a seat is free again: the 6th can now get in
	var again := MessagePeer.new()
	again.create_client(Wire.new(net, 3000), 1000)
	all.append(again)
	pump(all, 4)
	check(again.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED, "drop-in after a leave: a new player gets the free seat")

	# client goes silent -> timeout
	var c2: MultiplayerPeer = clients[2]
	var c2_id := c2.get_unique_id()
	wires[2].mute = true
	var t0 := Time.get_ticks_msec()
	while Time.get_ticks_msec() - t0 < MessagePeer.TIMEOUT_MS + 1500 and not left.has(c2_id):
		pump(all, 1)
		await get_tree().create_timer(0.1).timeout
	check(left.has(c2_id), "silent client dropped after timeout")

	# host leaves -> every client disconnected
	var lost := []
	var still := [clients[0], clients[3], clients[4], again]
	for c in still:
		c.peer_disconnected.connect(func(id): if id == 1: lost.append(id))
	host.close()
	pump(still)
	var down := still.filter(func(c): return c.get_connection_status() == MultiplayerPeer.CONNECTION_DISCONNECTED)
	check(down.size() == 4 and lost.size() == 4, "host leaving disconnects all clients (%d/4)" % down.size())
	check(NetScript.HOST_ENDED == "Host ended the session", "host-left message")

	# codes
	check(NetScript.normalize_code(" k7q-f3m ") == "K7QF3M", "code normalising")
	var bad := 0
	for ch in "01OI":
		if NetScript.CODE_ALPHABET.contains(ch):
			bad += 1
	check(bad == 0 and NetScript.CODE_ALPHABET.length() == 32, "code alphabet has no 0/O/1/I")

	print("T42 %s (%d failures)" % ["PASS" if fails == 0 else "FAIL", fails])
	get_tree().quit(0 if fails == 0 else 1)
