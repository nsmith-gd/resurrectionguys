extends RefCounted
## ENet transport: direct connect by IP:port. Used for L0 and LAN play.
## Each create_* returns [Error, MultiplayerPeer].


static func create_host(port: int, max_clients: int) -> Array:
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_server(port, max_clients)
	return [err, peer]


static func create_client(ip: String, port: int) -> Array:
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_client(ip, port)
	return [err, peer]
