extends Node
## Net — session autoload. Owns the multiplayer peer and the session lifecycle.
##
## Topology: host-authoritative P2P. One player hosts (peer id 1) and owns the
## authoritative game state; clients send inputs and receive state. Up to 6 players.
##
## Transports (see docs/netcode.md):
##   - Steam (players): host_online() / join_code() / Steam overlay invites. A Steam lobby
##     carries a 6-character join code; game traffic goes over Steam Networking Messages
##     through Steam's relay (message_peer.gd + backend_steam.gd), so no port forwarding.
##   - ENet direct connect by IP:port (LAN, and the CI smoke test): host() / join().
##   - UDP dev wire (--net=udp): the Steam transport code over localhost UDP, for CI.
## Game code only talks to this autoload and Godot's high-level multiplayer API (RPCs,
## MultiplayerSpawner/Synchronizer), so the transport changes nothing else.
##
## Rule: if the host leaves, the session ends for everyone.

signal session_started(is_host: bool)
signal session_ended(reason: String)
signal player_joined(peer_id: int)
signal player_left(peer_id: int)
## Menu-facing progress / error text ("Looking for game K7QF3M...", "No game found...").
signal status_changed(text: String)
## The join code of the current online session ("" when none).
signal join_code_changed(code: String)

const DEFAULT_PORT := 24680
const MAX_PLAYERS := 6
const HOST_ENDED := "Host ended the session"
const STEAM_APP_ID := 480 # Spacewar, Valve's shared dev app, until we have our own
const GAME_TAG := "resurrectionguys" # lobby filter: app 480 is shared by many games
const CODE_ALPHABET := "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" # no 0/O, 1/I
const CODE_LEN := 6
const FIND_TIMEOUT_S := 15.0

const EnetTransport := preload("res://scripts/net/transport_enet.gd")
const MessagePeer := preload("res://scripts/net/message_peer.gd")
const BackendUdp := preload("res://scripts/net/backend_udp.gd")
const BackendSteam := preload("res://scripts/net/backend_steam.gd")

var transport_name := "enet"
var in_session := false
## Steam singleton (GodotSteam) when Steam is up, else null.
var steam: Object = null
var steam_error := "Steam isn't running."
var lobby_id := 0
var join_code := ""
var _host_steam_id := 0
var _finding := "" # code being looked up
var _find_serial := 0
var _udp_dev := false
## Net Test: when true, the next host/join wraps its connection in a LagPeer driven by
## lag_settings (sliders on the F4 panel). Off for normal play.
var lag_enabled := false
var lag_settings := {"latency_ms": 0.0, "jitter_ms": 0.0, "loss_pct": 0.0}
## Running count of position corrections / desyncs. Smoothing code may add to it
## (Net.corrections += 1); the F3 overlay also counts visible snaps itself.
var corrections := 0
var session_started_usec := 0
var overlay: Node


func _ready() -> void:
	overlay = preload("res://scripts/net/net_overlay.gd").new()
	overlay.name = "NetOverlay"
	add_child(overlay)
	session_started.connect(func(_h): session_started_usec = Time.get_ticks_usec())
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	multiplayer.connected_to_server.connect(_on_connected_to_server)
	multiplayer.connection_failed.connect(_on_connection_failed)
	multiplayer.server_disconnected.connect(_on_server_disconnected)
	var user_args := OS.get_cmdline_user_args()
	_udp_dev = user_args.has("--net=udp")
	if DisplayServer.get_name() != "headless" and not user_args.has("--no-steam"):
		_init_steam()
	# Accepting a Steam invite while the game was closed launches it with +connect_lobby <id>.
	var args := OS.get_cmdline_args()
	var i := args.find("+connect_lobby")
	if i >= 0 and i + 1 < args.size():
		_join_lobby.call_deferred(int(args[i + 1]))


## Quitting the game (window close, Quit button) leaves properly, so the others hear the
## goodbye at once instead of waiting for the 10 s timeout.
func _exit_tree() -> void:
	_leave_lobby()
	if not multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		multiplayer.multiplayer_peer.close()
	if steam:
		steam.run_callbacks()


func _process(_delta: float) -> void:
	if steam:
		steam.run_callbacks()


func is_host() -> bool:
	return in_session and multiplayer.is_server()


func steam_ready() -> bool:
	return steam != null


# --- Steam -----------------------------------------------------------------------

func _init_steam() -> void:
	if not Engine.has_singleton("Steam"):
		steam_error = "Steam support isn't in this build."
		return
	var s: Object = Engine.get_singleton("Steam")
	OS.set_environment("SteamAppId", str(STEAM_APP_ID))
	OS.set_environment("SteamGameId", str(STEAM_APP_ID))
	if not s.isSteamRunning():
		steam_error = "Steam isn't running. Start Steam, sign in, then restart the game."
		print("[Net] Steam not running; online play off (direct connect still works)")
		return
	var r: Dictionary = s.steamInitEx()
	if int(r.get("status", 1)) != 0:
		steam_error = "Couldn't start Steam: %s" % r.get("verbal", "unknown error")
		print("[Net] %s" % steam_error)
		return
	steam = s
	steam.initRelayNetworkAccess() # warm up the relay network so the first join is quick
	steam.lobby_created.connect(_on_lobby_created)
	steam.lobby_joined.connect(_on_lobby_joined)
	steam.lobby_match_list.connect(_on_lobby_match_list)
	steam.lobby_chat_update.connect(_on_lobby_chat_update)
	steam.join_requested.connect(_on_join_requested)
	print("[Net] Steam ready as %s (%d)" % [steam.getPersonaName(), steam.getSteamID()])


## Host an online game: creates a Steam lobby (max 6) with a join code.
func host_online() -> Error:
	if steam == null:
		status_changed.emit(steam_error)
		return ERR_UNAVAILABLE
	leave("restart")
	_finding = ""
	status_changed.emit("Creating your game on Steam...")
	steam.createLobby(2, MAX_PLAYERS) # 2 = LOBBY_TYPE_PUBLIC (findable by code)
	return OK


## Join an online game by its 6-character code.
func join_code_text(code: String) -> Error:
	var c := normalize_code(code)
	if c.length() != CODE_LEN:
		status_changed.emit("Codes are %d letters and numbers, like K7QF3M." % CODE_LEN)
		return ERR_INVALID_PARAMETER
	for ch in c:
		if not CODE_ALPHABET.contains(ch):
			status_changed.emit("\"%s\" isn't a valid code (codes never use 0, O, 1 or I)." % c)
			return ERR_INVALID_PARAMETER
	if steam == null:
		status_changed.emit(steam_error)
		return ERR_UNAVAILABLE
	leave("restart")
	_finding = c
	_find_serial += 1
	var serial := _find_serial
	status_changed.emit("Looking for game %s..." % c)
	steam.addRequestLobbyListDistanceFilter(3) # worldwide
	steam.addRequestLobbyListStringFilter("rg_game", GAME_TAG, 0) # 0 = equal
	steam.addRequestLobbyListStringFilter("rg_code", c, 0)
	steam.requestLobbyList()
	get_tree().create_timer(FIND_TIMEOUT_S).timeout.connect(func():
		if _finding == c and serial == _find_serial:
			_finding = ""
			status_changed.emit("Steam didn't answer. Check you're online, then try again."))
	return OK


static func normalize_code(code: String) -> String:
	return code.strip_edges().to_upper().replace(" ", "").replace("-", "")


## Opens the Steam overlay's invite dialog for the current lobby.
func open_invite_dialog() -> bool:
	if steam == null or lobby_id == 0:
		return false
	steam.activateGameOverlayInviteDialog(lobby_id)
	return true


func _make_code() -> String:
	var s := ""
	for i in CODE_LEN:
		s += CODE_ALPHABET[randi() % CODE_ALPHABET.length()]
	return s


func _on_lobby_created(result: int, id: int) -> void:
	if result != 1: # k_EResultOK
		status_changed.emit("Couldn't create a game on Steam (error %d). Check you're online and signed in." % result)
		return
	lobby_id = id
	join_code = _make_code()
	steam.setLobbyData(id, "rg_game", GAME_TAG)
	steam.setLobbyData(id, "rg_code", join_code)
	steam.setLobbyData(id, "rg_version", BuildInfo.text())
	steam.setLobbyJoinable(id, true)
	steam.setRichPresence("connect", "+connect_lobby %d" % id) # friends list "Join Game"
	_host_steam_id = steam.getSteamID()
	var peer := MessagePeer.new()
	peer.create_host(BackendSteam.new(steam), MAX_PLAYERS - 1)
	_start_host(peer, "steam")
	print("[Net] hosting Steam lobby %d, code %s" % [id, join_code])
	join_code_changed.emit(join_code)


func _on_lobby_match_list(lobbies: Array) -> void:
	if _finding == "":
		return
	var c := _finding
	_finding = ""
	if lobbies.is_empty():
		status_changed.emit("No game found with code %s. Check the code with your host (it's new every time they host)." % c)
		return
	_join_lobby(int(lobbies[0]))


func _on_join_requested(lobby: int, _friend: int) -> void:
	_join_lobby(lobby)


func _join_lobby(id: int) -> void:
	if steam == null:
		status_changed.emit(steam_error)
		return
	leave("restart")
	status_changed.emit("Joining...")
	steam.joinLobby(id)


func _on_lobby_joined(lobby: int, _perms: int, _locked: bool, response: int) -> void:
	if response != 1: # k_EChatRoomEnterResponseSuccess
		var msg: String = {
			2: "That game has ended.",
			4: "That game is full (6 players).",
			6: "You can't join that game (banned).",
			10: "You can't join that game.",
			11: "You can't join that game (you've blocked someone in it).",
		}.get(response, "Couldn't join that game (Steam error %d)." % response)
		status_changed.emit(msg)
		return
	var owner: int = steam.getLobbyOwner(lobby)
	if owner == steam.getSteamID():
		return # our own lobby (hosting)
	if steam.getLobbyData(lobby, "rg_game") != GAME_TAG:
		steam.leaveLobby(lobby)
		status_changed.emit("That invite isn't for a Resurrection Guys game.")
		return
	lobby_id = lobby
	join_code = steam.getLobbyData(lobby, "rg_code")
	_host_steam_id = owner
	var wire := BackendSteam.new(steam)
	wire.accept_only = [owner]
	var peer := MessagePeer.new()
	peer.create_client(wire, owner)
	multiplayer.multiplayer_peer = _wrap(peer)
	transport_name = "steam"
	status_changed.emit("Connecting to %s..." % steam.getFriendPersonaName(owner))
	print("[Net] joined lobby %d (code %s), connecting to host %d" % [lobby, join_code, owner])


func _on_lobby_chat_update(lobby: int, changed: int, _by: int, state: int) -> void:
	if lobby != lobby_id or state & 1: # 1 = entered; the transport handles arrivals
		return
	# left / disconnected / kicked / banned
	var peer := message_peer()
	if peer:
		peer.drop_address(changed)


func _leave_lobby() -> void:
	if steam and lobby_id != 0:
		steam.leaveLobby(lobby_id)
		steam.setRichPresence("connect", "")
	lobby_id = 0
	_host_steam_id = 0
	if join_code != "":
		join_code = ""
		join_code_changed.emit("")


# --- direct connect (ENet) and the UDP dev wire ---------------------------------

## Start hosting by direct connect. Returns OK or an Error code.
func host(port: int = DEFAULT_PORT) -> Error:
	leave("restart")
	if OS.has_feature("web"):
		# Browsers have no ENet/UDP sockets: the web build plays solo on an offline host (peer 1).
		_start_host(OfflineMultiplayerPeer.new(), "offline")
		print("[Net] hosting offline (web build: solo only)")
		return OK
	if _udp_dev:
		var wire := BackendUdp.new()
		var err := wire.open(port)
		if err != OK:
			return err
		var mp := MessagePeer.new()
		mp.create_host(wire, MAX_PLAYERS - 1)
		_start_host(mp, "udp-dev")
		print("[Net] hosting (udp dev wire) on port %d" % port)
		return OK
	var result: Array = EnetTransport.create_host(port, MAX_PLAYERS - 1)
	if result[0] != OK:
		return result[0]
	_start_host(result[1], "enet")
	print("[Net] hosting on port %d" % port)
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
	if _udp_dev:
		var wire := BackendUdp.new()
		var err := wire.open(0)
		if err != OK:
			return err
		var mp := MessagePeer.new()
		mp.create_client(wire, port)
		multiplayer.multiplayer_peer = _wrap(mp)
		transport_name = "udp-dev"
		print("[Net] joining (udp dev wire) port %d" % port)
		return OK
	var result: Array = EnetTransport.create_client(ip, port)
	if result[0] != OK:
		return result[0]
	multiplayer.multiplayer_peer = _wrap(result[1])
	transport_name = "enet"
	print("[Net] joining %s:%d" % [ip, port])
	return OK


func _start_host(peer: MultiplayerPeer, tname: String) -> void:
	multiplayer.multiplayer_peer = _wrap(peer)
	transport_name = tname
	in_session = true
	session_started.emit(true)


func _wrap(peer: MultiplayerPeer) -> MultiplayerPeer:
	if not lag_enabled:
		return peer
	print("[Net] lag simulation on (Net Test)")
	return LagPeer.new(peer, lag_settings)


## The LagPeer in use, or null.
func lag_peer() -> LagPeer:
	return multiplayer.multiplayer_peer as LagPeer


## The online-transport peer in use (under a LagPeer too), or null.
func message_peer() -> MessagePeer:
	var p := multiplayer.multiplayer_peer
	if p is LagPeer:
		p = p.inner
	return p as MessagePeer


func leave(reason: String = "left") -> void:
	_leave_lobby()
	if not multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		multiplayer.multiplayer_peer.close()
		multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	elif not in_session:
		return
	var was := in_session
	in_session = false
	if was and reason != "restart":
		session_ended.emit(reason)


# --- multiplayer events ------------------------------------------------------------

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
	if join_code != "":
		join_code_changed.emit(join_code)


func _on_connection_failed() -> void:
	var peer := message_peer()
	var why := "Could not reach the host."
	if peer and peer.reject_reason != "":
		why = peer.reject_reason
	print("[Net] connection failed: %s" % why)
	_leave_lobby()
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	in_session = false
	session_ended.emit(why)


func _on_server_disconnected() -> void:
	# Host drop ends the session (brief constraint).
	print("[Net] host left; session over")
	_leave_lobby()
	in_session = false
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	session_ended.emit(HOST_ENDED)
