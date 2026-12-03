extends RefCounted
## Steam wire for MessagePeer: Steam Networking Messages. Addresses are Steam IDs; Steam
## routes every message through its relay network (Steam Datagram Relay) with NAT
## punch-through, so players on different home networks connect with no port forwarding.

const CHANNEL := 0
const SEND_UNRELIABLE_NO_NAGLE := 1 # k_nSteamNetworkingSend_UnreliableNoNagle
const SEND_RELIABLE_NO_NAGLE := 9 # k_nSteamNetworkingSend_ReliableNoNagle
const SEND_AUTO_RESTART := 32 # k_nSteamNetworkingSend_AutoRestartBrokenSession

var steam: Object
## Only accept incoming sessions from these Steam IDs (client: the host). Empty = anyone
## (host: HELLO decides who gets in).
var accept_only: Array = []
var _known := {}


func _init(steam_singleton: Object) -> void:
	steam = steam_singleton
	steam.network_messages_session_request.connect(_on_session_request)


func _on_session_request(remote: int) -> void:
	if accept_only.is_empty() or remote in accept_only:
		steam.acceptSessionWithUser(remote)


func my_address() -> int:
	return steam.getSteamID()


func send(to: int, data: PackedByteArray, reliable: bool) -> void:
	_known[to] = true
	var flags := (SEND_RELIABLE_NO_NAGLE if reliable else SEND_UNRELIABLE_NO_NAGLE) | SEND_AUTO_RESTART
	steam.sendMessageToUser(to, data, flags, CHANNEL)


func receive() -> Array:
	var out := []
	while true:
		var batch: Array = steam.receiveMessagesOnChannel(CHANNEL, 64)
		for m in batch:
			out.append([int(m.identity), m.payload])
		if batch.size() < 64:
			break
	return out


func forget(address: int) -> void:
	_known.erase(address)
	# Give the BYE a moment to go out before closing the session.
	var tree := Engine.get_main_loop() as SceneTree
	if tree:
		tree.create_timer(1.0).timeout.connect(steam.closeSessionWithUser.bind(address))


func shutdown() -> void:
	if steam.network_messages_session_request.is_connected(_on_session_request):
		steam.network_messages_session_request.disconnect(_on_session_request)
	for a in _known.keys():
		forget(a)


func max_message_size() -> int:
	return 512 * 1024
