extends MultiplayerPeerExtension
## MessagePeer: a Godot MultiplayerPeer over a simple "send a message to address X" wire.
##
## The wire is a backend object (see backend_steam.gd, backend_udp.gd) with:
##   my_address() -> int
##   send(to: int, data: PackedByteArray, reliable: bool) -> void
##   receive() -> Array            # of [from_address: int, data: PackedByteArray]
##   forget(address: int) -> void  # done talking to this address
##   shutdown() -> void
##   max_message_size() -> int
## With the Steam backend the address is a Steam ID and every message goes through Steam's
## relay network (Steam Datagram Relay, NAT punch-through), so nobody port-forwards.
##
## Star topology, host-authoritative: clients only ever talk to the host; SceneMultiplayer's
## server relay forwards anything client-to-client. The host is peer 1.
##
## Handshake: client sends HELLO until the host answers WELCOME(peer id) or REJECT(reason).
## Both sides PING once a second; 10 s of silence drops the other side. BYE on a clean leave.

enum { T_DATA, T_HELLO, T_WELCOME, T_REJECT, T_BYE, T_PING }
enum Reject { NONE, FULL, CLOSED, VERSION }

const PROTOCOL := 1
const HEADER := 5 # type, channel, mode, seq lo, seq hi
const HELLO_EVERY_MS := 400
const PING_EVERY_MS := 1000
const TIMEOUT_MS := 10000
const CONNECT_TIMEOUT_MS := 15000

var backend: Object
## Client: why the host turned us away (readable), or "" if it didn't.
var reject_reason := ""

var _server := false
var _status := CONNECTION_DISCONNECTED
var _uid := 0
var _max_clients := 5
var _refusing := false
var _host_addr := 0
var _addr_to_id := {}
var _id_to_addr := {}
var _heard := {} # address -> last message msec
var _in: Array = [] # [from_peer, data, channel, mode]
var _seq_out := {} # "peer:channel" -> u16, unreliable_ordered only
var _seq_in := {}
var _target := 0
var _channel := 0
var _mode := TRANSFER_MODE_RELIABLE
var _t_start := 0
var _t_hello := 0
var _t_ping := 0


func create_host(wire: Object, max_clients: int) -> Error:
	backend = wire
	_server = true
	_uid = 1
	_max_clients = max_clients
	_status = CONNECTION_CONNECTED
	return OK


func create_client(wire: Object, host_address: int) -> Error:
	backend = wire
	_server = false
	_uid = 0
	_host_addr = host_address
	_status = CONNECTION_CONNECTING
	_t_start = Time.get_ticks_msec()
	_t_hello = -HELLO_EVERY_MS
	return OK


## Number of clients connected (host).
func client_count() -> int:
	return _addr_to_id.size()


## Address (e.g. Steam ID) behind a peer id, or 0.
func address_of(peer: int) -> int:
	return _host_addr if peer == 1 and not _server else int(_id_to_addr.get(peer, 0))


## Host: someone left the lobby or vanished; drop them now instead of waiting for the timeout.
func drop_address(addr: int) -> void:
	if _server and _addr_to_id.has(addr):
		_drop(addr)
	elif not _server and addr == _host_addr and _status != CONNECTION_DISCONNECTED:
		_host_gone()


# --- MultiplayerPeer -------------------------------------------------------------

func _poll() -> void:
	if _status == CONNECTION_DISCONNECTED or backend == null:
		return
	var now := Time.get_ticks_msec()
	for m in backend.receive():
		_handle(int(m[0]), m[1], now)
		if _status == CONNECTION_DISCONNECTED:
			return
	if not _server and _status == CONNECTION_CONNECTING:
		if now - _t_start > CONNECT_TIMEOUT_MS:
			reject_reason = "Could not reach the host."
			_status = CONNECTION_DISCONNECTED
			return
		if now - _t_hello >= HELLO_EVERY_MS:
			_t_hello = now
			_send_ctl(_host_addr, T_HELLO, PackedByteArray([PROTOCOL]))
		return
	if now - _t_ping >= PING_EVERY_MS:
		_t_ping = now
		for addr in _peers_addrs():
			_send_ctl(addr, T_PING, PackedByteArray(), false)
	for addr in _peers_addrs():
		if now - int(_heard.get(addr, now)) > TIMEOUT_MS:
			if _server:
				_drop(addr)
			else:
				_host_gone()
				return


func _put_packet_script(buf: PackedByteArray) -> Error:
	if _status != CONNECTION_CONNECTED:
		return ERR_UNCONFIGURED
	if not _server:
		_send_data(_host_addr, 1, buf)
		return OK
	if _target > 0:
		if not _id_to_addr.has(_target):
			return ERR_INVALID_PARAMETER
		_send_data(_id_to_addr[_target], _target, buf)
	else:
		for id in _id_to_addr:
			if _target < 0 and id == -_target:
				continue
			_send_data(_id_to_addr[id], id, buf)
	return OK


func _get_packet_script() -> PackedByteArray:
	if _in.is_empty():
		return PackedByteArray()
	return _in.pop_front()[1]


func _get_available_packet_count() -> int:
	return _in.size()


func _get_packet_peer() -> int:
	return _in[0][0] if not _in.is_empty() else 0


func _get_packet_channel() -> int:
	return _in[0][2] if not _in.is_empty() else 0


func _get_packet_mode() -> TransferMode:
	return _in[0][3] if not _in.is_empty() else TRANSFER_MODE_RELIABLE


func _get_max_packet_size() -> int:
	return (backend.max_message_size() if backend else 1200) - HEADER


func _set_transfer_channel(c: int) -> void:
	_channel = c


func _get_transfer_channel() -> int:
	return _channel


func _set_transfer_mode(m: TransferMode) -> void:
	_mode = m


func _get_transfer_mode() -> TransferMode:
	return _mode


func _set_target_peer(p: int) -> void:
	_target = p


func _is_server() -> bool:
	return _server


func _is_server_relay_supported() -> bool:
	return true


func _get_unique_id() -> int:
	return _uid


func _get_connection_status() -> ConnectionStatus:
	return _status


func _set_refuse_new_connections(enable: bool) -> void:
	_refusing = enable


func _is_refusing_new_connections() -> bool:
	return _refusing


func _disconnect_peer(peer: int, _force: bool) -> void:
	if _server and _id_to_addr.has(peer):
		var addr: int = _id_to_addr[peer]
		_send_ctl(addr, T_BYE, PackedByteArray())
		_drop(addr)
	elif not _server and peer == 1:
		_close()


func _close() -> void:
	if backend == null:
		return
	if _status == CONNECTION_CONNECTED or _status == CONNECTION_CONNECTING:
		var bye_to: Array = _peers_addrs() if _server else [_host_addr]
		for addr in bye_to:
			_send_ctl(addr, T_BYE, PackedByteArray())
	backend.shutdown()
	backend = null
	_status = CONNECTION_DISCONNECTED
	_addr_to_id.clear()
	_id_to_addr.clear()
	_heard.clear()
	_in.clear()


# --- internals -------------------------------------------------------------------

func _peers_addrs() -> Array:
	if _server:
		return _addr_to_id.keys()
	return [_host_addr] if _status == CONNECTION_CONNECTED else []


func _handle(addr: int, data: PackedByteArray, now: int) -> void:
	if data.size() < HEADER:
		return
	var type := data[0]
	if _server:
		if type == T_HELLO:
			_on_hello(addr, data)
			return
		if not _addr_to_id.has(addr):
			return # not one of ours (or already dropped)
		_heard[addr] = now
		match type:
			T_DATA:
				_receive_data(_addr_to_id[addr], data)
			T_BYE:
				_drop(addr)
		return
	# client: only the host talks to us
	if addr != _host_addr:
		return
	_heard[addr] = now
	match type:
		T_WELCOME:
			if _status == CONNECTION_CONNECTING and data.size() >= HEADER + 4:
				_uid = data.decode_s32(HEADER)
				_status = CONNECTION_CONNECTED
				peer_connected.emit(1)
		T_REJECT:
			if _status == CONNECTION_CONNECTING:
				var why: int = data[HEADER] if data.size() > HEADER else Reject.CLOSED
				reject_reason = {
					Reject.FULL: "That game is full (6 players).",
					Reject.VERSION: "That host is running a different version of the game.",
				}.get(why, "The host isn't taking players right now.")
				_status = CONNECTION_DISCONNECTED
		T_DATA:
			if _status == CONNECTION_CONNECTED:
				_receive_data(1, data)
		T_BYE:
			_host_gone()


func _on_hello(addr: int, data: PackedByteArray) -> void:
	if _addr_to_id.has(addr): # our WELCOME got lost, or a duplicate HELLO
		_welcome(addr, _addr_to_id[addr])
		return
	var why := Reject.NONE
	if data.size() <= HEADER or data[HEADER] != PROTOCOL:
		why = Reject.VERSION
	elif _refusing:
		why = Reject.CLOSED
	elif _addr_to_id.size() >= _max_clients:
		why = Reject.FULL
	if why != Reject.NONE:
		_send_ctl(addr, T_REJECT, PackedByteArray([why]))
		return
	var id := generate_unique_id()
	while id == 1 or _id_to_addr.has(id):
		id = generate_unique_id()
	_addr_to_id[addr] = id
	_id_to_addr[id] = addr
	_heard[addr] = Time.get_ticks_msec()
	_welcome(addr, id)
	peer_connected.emit(id)


func _welcome(addr: int, id: int) -> void:
	var b := PackedByteArray()
	b.resize(4)
	b.encode_s32(0, id)
	_send_ctl(addr, T_WELCOME, b)


func _drop(addr: int) -> void:
	var id: int = _addr_to_id.get(addr, 0)
	_addr_to_id.erase(addr)
	_id_to_addr.erase(id)
	_heard.erase(addr)
	if backend:
		backend.forget(addr)
	if id != 0:
		peer_disconnected.emit(id)


func _host_gone() -> void:
	_heard.clear()
	_in.clear()
	if _status == CONNECTION_CONNECTED:
		peer_disconnected.emit(1)
	_status = CONNECTION_DISCONNECTED


func _send_ctl(addr: int, type: int, body: PackedByteArray, reliable := true) -> void:
	var b := PackedByteArray([type, 0, 0, 0, 0])
	b.append_array(body)
	backend.send(addr, b, reliable)


func _send_data(addr: int, peer: int, payload: PackedByteArray) -> void:
	var seq := 0
	if _mode == TRANSFER_MODE_UNRELIABLE_ORDERED:
		var k := "%d:%d" % [peer, _channel]
		seq = (int(_seq_out.get(k, 0)) + 1) & 0xFFFF
		_seq_out[k] = seq
	var b := PackedByteArray([T_DATA, _channel & 0xFF, _mode, seq & 0xFF, seq >> 8])
	b.append_array(payload)
	backend.send(addr, b, _mode == TRANSFER_MODE_RELIABLE)


func _receive_data(from: int, data: PackedByteArray) -> void:
	var ch: int = data[1]
	var mode: int = data[2]
	if mode == TRANSFER_MODE_UNRELIABLE_ORDERED:
		var seq: int = data[3] | (data[4] << 8)
		var k := "%d:%d" % [from, ch]
		if _seq_in.has(k):
			var diff: int = (seq - int(_seq_in[k])) & 0xFFFF
			if diff == 0 or diff > 0x8000:
				return # older than (or same as) one we already delivered
		_seq_in[k] = seq
	_in.append([from, data.slice(HEADER), ch, mode])
