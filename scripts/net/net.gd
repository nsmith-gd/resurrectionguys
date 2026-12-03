extends Node
## Net — session autoload. Owns the multiplayer peer and the session lifecycle.
##
## Topology: host-authoritative P2P. One player hosts (peer id 1) and owns the
## authoritative game state; clients send inputs and receive state.
##
## Transport is pluggable (see scripts/net/transport_*.gd):
##   - "enet"  : direct connect by IP:port (L0, LAN / port-forwarded).
##   - "steam" : Steam Networking Sockets via GodotSteam (relay + NAT punch,
##               invite codes, public lobbies). Planned; not yet wired.
## Game code only talks to this autoload and Godot's high-level multiplayer API
## (RPCs, MultiplayerSynchronizer), so swapping transport changes nothing else.
##
## Rule: if the host leaves, the session ends for everyone.

signal session_started(is_host: bool)
signal session_ended(reason: String)
signal player_joined(peer_id: int)
signal player_left(peer_id: int)

const DEFAULT_PORT := 24680
const MAX_PLAYERS := 6

const EnetTransport := preload("res://scripts/net/transport_enet.gd")

var transport_name := "enet"
var in_session := false


func _ready() -> void:
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	multiplayer.connected_to_server.connect(_on_connected_to_server)
	multiplayer.connection_failed.connect(_on_connection_failed)
	multiplayer.server_disconnected.connect(_on_server_disconnected)


func is_host() -> bool:
	return in_session and multiplayer.is_server()


## Start hosting. Returns OK or an Error code.
func host(port: int = DEFAULT_PORT) -> Error:
	leave("restart")
	var result: Array = EnetTransport.create_host(port, MAX_PLAYERS - 1)
	if result[0] != OK:
		return result[0]
	multiplayer.multiplayer_peer = result[1]
	in_session = true
	print("[Net] hosting on port %d" % port)
	session_started.emit(true)
	return OK


## Join a host by address ("ip" or "ip:port"). Completion arrives via signals.
func join(address: String) -> Error:
	leave("restart")
	var ip := address.strip_edges()
	var port := DEFAULT_PORT
	if ip.contains(":"):
		port = int(ip.get_slice(":", 1))
		ip = ip.get_slice(":", 0)
	if ip.is_empty():
		ip = "127.0.0.1"
	var result: Array = EnetTransport.create_client(ip, port)
	if result[0] != OK:
		return result[0]
	multiplayer.multiplayer_peer = result[1]
	print("[Net] joining %s:%d" % [ip, port])
	return OK


func leave(reason: String = "left") -> void:
	if multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		return
	multiplayer.multiplayer_peer.close()
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	var was := in_session
	in_session = false
	if was and reason != "restart":
		session_ended.emit(reason)


func _on_peer_connected(id: int) -> void:
	print("[Net] peer connected: %d" % id)
	player_joined.emit(id)


func _on_peer_disconnected(id: int) -> void:
	print("[Net] peer disconnected: %d" % id)
	player_left.emit(id)


func _on_connected_to_server() -> void:
	in_session = true
	print("[Net] connected as peer %d" % multiplayer.get_unique_id())
	session_started.emit(false)


func _on_connection_failed() -> void:
	print("[Net] connection failed")
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	session_ended.emit("Could not reach the host.")


func _on_server_disconnected() -> void:
	# Host drop ends the session (brief constraint).
	print("[Net] host left; session over")
	in_session = false
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	session_ended.emit("The host has left. The night is over.")
