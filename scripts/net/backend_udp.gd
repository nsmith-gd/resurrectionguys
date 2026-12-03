extends RefCounted
## UDP wire for MessagePeer, localhost only: the address is the UDP port on 127.0.0.1.
## Exists so CI and headless tests exercise exactly the transport code Steam uses, without
## a Steam client. Not for players (no relay, no reliability: localhost doesn't drop).

var _udp := PacketPeerUDP.new()


## port 0 = any free port.
func open(port: int) -> Error:
	return _udp.bind(port, "127.0.0.1")


func my_address() -> int:
	return _udp.get_local_port()


func send(to: int, data: PackedByteArray, _reliable: bool) -> void:
	_udp.set_dest_address("127.0.0.1", to)
	_udp.put_packet(data)


func receive() -> Array:
	var out := []
	while _udp.get_available_packet_count() > 0:
		var data := _udp.get_packet()
		out.append([_udp.get_packet_port(), data])
	return out


func forget(_address: int) -> void:
	pass


func shutdown() -> void:
	_udp.close()


func max_message_size() -> int:
	return 60000
