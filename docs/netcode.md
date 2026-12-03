# Netcode stack

**Engine:** Godot 4.3. Uses Godot's high-level multiplayer API (RPCs, `MultiplayerSpawner`, `MultiplayerSynchronizer`),
which sits on any `MultiplayerPeer`, so the transport can change without touching gameplay code.

**Topology:** host-authoritative P2P. The host (peer id 1) runs the simulation and owns all game state
(players, graves, carts, the dead). Clients send inputs; the host replicates state. No dedicated servers.
Host leaving ends the session (`Net.session_ended`).

**Transports** (`scripts/net/transport_*.gd`, each returns a `MultiplayerPeer`):

| Transport | Status | Use |
|---|---|---|
| ENet (`ENetMultiplayerPeer`) | Done | Direct connect by IP:port. L0, LAN, dev testing, headless tests. |
| Steam Networking Sockets via [GodotSteam](https://godotsteam.com) GDExtension (`SteamMultiplayerPeer`) | Chosen, not wired | Relay (Steam Datagram Relay) + NAT punch, invite codes = Steam lobby ids / friend invites, public lobby list via Steam matchmaking, drop-in by joining the lobby. |

Why Steam: free relay + NAT traversal with no servers to run, built-in lobbies and invites, matches the
"Lethal Company" P2P model in the brief. Needs a Steam App ID (dev: 480 "Spacewar") and the Steam client
running, so ENet stays as the always-available fallback and test transport.

**Testing:** `tools/check.sh` launches a headless host and client on localhost and requires both to connect.
