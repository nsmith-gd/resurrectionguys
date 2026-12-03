class_name LagPeer
extends MultiplayerPeerExtension
## Network condition simulator (Net Test). Wraps a real MultiplayerPeer (ENet) and
## holds packets back in both directions:
##   - latency_ms : added round-trip time. Half is added on the way out, half on the
##                  way in, so a ping reads roughly real RTT + latency_ms.
##   - jitter_ms  : each packet's one-way delay varies by up to +/- jitter_ms / 2.
##   - loss_pct   : chance (each way) that an UNRELIABLE packet is dropped. Reliable
##                  packets are never dropped here: ENet already guaranteed them, and
##                  losing one above ENet would break the game, not simulate a bad line.
##                  (Real loss on a reliable channel shows up as extra delay.)
## Ordered traffic (reliable, unreliable_ordered) is never reordered: jitter bunches it
## up instead, like a real ordered channel. Plain unreliable packets may reorder.
##
## Settings are read live from `settings` (a shared Dictionary), so sliders apply at once.

var inner: MultiplayerPeer
var settings := {"latency_ms": 0.0, "jitter_ms": 0.0, "loss_pct": 0.0}

var dropped_in := 0
var dropped_out := 0

var _in: Array = []      # [due_usec, peer, channel, mode, data]  (sorted by due)
var _ready: Array = []   # delivered to SceneMultiplayer in order
var _out: Array = []     # [due_usec, target, channel, mode, data]
var _last_due := {}      # ordered-lane key -> last due time (keeps ordered traffic in order)
var _target := 0
var _channel := 0
var _mode := TRANSFER_MODE_RELIABLE
var _rng := RandomNumberGenerator.new()


func _init(wrapped: MultiplayerPeer = null, shared_settings: Dictionary = {}) -> void:
	inner = wrapped
	if not shared_settings.is_empty():
		settings = shared_settings
	_rng.randomize()
	if inner:
		inner.peer_connected.connect(func(id: int): peer_connected.emit(id))
		inner.peer_disconnected.connect(_on_inner_disconnected)


func _on_inner_disconnected(id: int) -> void:
	# Anything still in flight from/to that peer is gone with it.
	_in = _in.filter(func(p): return p[1] != id)
	_ready = _ready.filter(func(p): return p[1] != id)
	_out = _out.filter(func(p): return p[1] != id)
	peer_disconnected.emit(id)


func _one_way_delay_usec() -> int:
	var ms: float = float(settings.latency_ms) * 0.5
	var j: float = float(settings.jitter_ms)
	if j > 0.0:
		ms += _rng.randf_range(-j * 0.5, j * 0.5)
	return int(maxf(ms, 0.0) * 1000.0)


func _drop(mode: int) -> bool:
	if mode == TRANSFER_MODE_RELIABLE:
		return false
	return _rng.randf() * 100.0 < float(settings.loss_pct)


## Due time for a packet, keeping ordered lanes (per peer + channel) in order.
func _due(now: int, peer: int, channel: int, mode: int, dir: String) -> int:
	var due := now + _one_way_delay_usec()
	if mode != TRANSFER_MODE_UNRELIABLE:
		var key := "%s:%d:%d:%d" % [dir, peer, channel, mode]
		due = maxi(due, int(_last_due.get(key, 0)))
		_last_due[key] = due
	return due


static func _insert_sorted(queue: Array, item: Array) -> void:
	var i := queue.size()
	while i > 0 and int(queue[i - 1][0]) > int(item[0]):
		i -= 1
	queue.insert(i, item)


# --- MultiplayerPeerExtension ------------------------------------------------------

func _poll() -> void:
	if inner == null:
		return
	var now := Time.get_ticks_usec()
	# Send what's due.
	while not _out.is_empty() and int(_out[0][0]) <= now:
		var p: Array = _out.pop_front()
		if inner.get_connection_status() != CONNECTION_CONNECTED:
			continue
		inner.set_target_peer(p[1])
		inner.transfer_channel = p[2]
		inner.transfer_mode = p[3]
		inner.put_packet(p[4])
	inner.poll()
	# Take everything that arrived, decide its fate.
	while inner.get_available_packet_count() > 0:
		var peer := inner.get_packet_peer()
		var ch := inner.get_packet_channel()
		var mode := inner.get_packet_mode()
		var data := inner.get_packet()
		if _drop(mode):
			dropped_in += 1
			continue
		_insert_sorted(_in, [_due(now, peer, ch, mode, "in"), peer, ch, mode, data])
	while not _in.is_empty() and int(_in[0][0]) <= now:
		_ready.append(_in.pop_front())


func _get_available_packet_count() -> int:
	return _ready.size()


func _get_packet_script() -> PackedByteArray:
	return _ready.pop_front()[4] if not _ready.is_empty() else PackedByteArray()


func _get_packet_peer() -> int:
	return _ready[0][1] if not _ready.is_empty() else 0


func _get_packet_channel() -> int:
	return _ready[0][2] if not _ready.is_empty() else 0


func _get_packet_mode() -> TransferMode:
	return _ready[0][3] if not _ready.is_empty() else TRANSFER_MODE_RELIABLE


func _put_packet_script(buffer: PackedByteArray) -> Error:
	if inner == null or inner.get_connection_status() != CONNECTION_CONNECTED:
		return ERR_UNCONFIGURED
	if _drop(_mode):
		dropped_out += 1
		return OK
	var now := Time.get_ticks_usec()
	_insert_sorted(_out, [_due(now, _target, _channel, _mode, "out"), _target, _channel, _mode, buffer])
	return OK


func _get_max_packet_size() -> int:
	return 1 << 24


func _set_transfer_channel(channel: int) -> void:
	_channel = channel


func _get_transfer_channel() -> int:
	return _channel


func _set_transfer_mode(mode: TransferMode) -> void:
	_mode = mode


func _get_transfer_mode() -> TransferMode:
	return _mode


func _set_target_peer(peer: int) -> void:
	_target = peer


func _get_unique_id() -> int:
	return inner.get_unique_id() if inner else 1


func _is_server() -> bool:
	return inner.get_unique_id() == 1 if inner else true


func _is_server_relay_supported() -> bool:
	return inner.is_server_relay_supported() if inner else false


func _set_refuse_new_connections(enable: bool) -> void:
	if inner:
		inner.refuse_new_connections = enable


func _is_refusing_new_connections() -> bool:
	return inner.refuse_new_connections if inner else false


func _get_connection_status() -> ConnectionStatus:
	return inner.get_connection_status() if inner else CONNECTION_DISCONNECTED


func _disconnect_peer(peer: int, force: bool) -> void:
	if inner:
		inner.disconnect_peer(peer, force)


func _close() -> void:
	_in.clear()
	_ready.clear()
	_out.clear()
	if inner:
		inner.close()
