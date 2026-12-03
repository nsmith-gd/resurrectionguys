# Netcode stack

**Engine:** Godot 4.3. Uses Godot's high-level multiplayer API (RPCs, `MultiplayerSpawner`, `MultiplayerSynchronizer`),
which sits on any `MultiplayerPeer`, so the transport can change without touching gameplay code.

**Topology:** host-authoritative P2P. The host (peer id 1) runs the simulation and owns all game state
(players, graves, carts, the dead). Clients send inputs; the host replicates state. No dedicated servers.
Host leaving ends the session (`Net.session_ended`).

**Transports** (each gives Godot a `MultiplayerPeer`):

| Transport | Status | Use |
|---|---|---|
| Steam: lobby + Steam Networking Messages (`scripts/net/message_peer.gd` + `backend_steam.gd`, [GodotSteam](https://codeberg.org/godotsteam/godotsteam) 4.15 GDExtension for Godot 4.1–4.3 in `addons/godotsteam/`) | Done (#42) | The menu's **Host / Join by Code**, and Steam overlay invites. Traffic goes through Steam Datagram Relay with NAT punch-through: no port forwarding, works across home networks. |
| ENet (`ENetMultiplayerPeer`, `transport_enet.gd`) | Done | Direct connect by IP:port, under the menu's "Direct connect (LAN) and tools". LAN, Play solo, headless tests. |
| UDP dev wire (`backend_udp.gd`, `--net=udp`) | Test only | The exact Steam transport code (`MessagePeer`) over localhost UDP, so CI tests it without a Steam client. |

Why Steam: free relay + NAT traversal with no servers to run, built-in lobbies and invites, matches the
"Lethal Company" P2P model in the brief. Needs the Steam client running and signed in, and an App ID
(dev: 480 "Spacewar", in `steam_appid.txt`), so ENet stays as the always-available fallback and test transport.

### Online sessions (Steam)

- **Host** → `Net.host_online()`: `createLobby(public, 6)`; lobby data `rg_game=resurrectionguys` (app 480 is shared with
  many games), `rg_code=<6 chars>` (alphabet without 0/O/1/I), `rg_version`. Rich presence `connect=+connect_lobby <id>`
  so the friends list offers "Join Game". The host's screen shows the code with **Copy** and **Invite (Steam)**.
- **Join by Code** → `Net.join_code_text()`: lobby list filtered worldwide on `rg_game` + `rg_code`, join the match.
  Readable failures: bad code format, no game with that code, game full (6), game ended, Steam not running.
- **Invite**: overlay invite (Shift+Tab, or the Invite button) → `join_requested` signal, or `+connect_lobby <id>` on
  the command line when the game wasn't running.
- **Wire** (`MessagePeer`): star topology (clients only talk to the host; Godot's server relay forwards the rest).
  Client sends HELLO until the host answers WELCOME(peer id) or REJECT(full / closed / version). 1 s pings, 10 s
  silence drops a peer; BYE on a clean leave; lobby "member left" drops at once. Reliable → Steam reliable, others →
  unreliable; unreliable-ordered gets a 16-bit sequence and stale packets are dropped. Host gone → every client
  returns to the menu with "Host ended the session". A client gone → its capsule is despawned, the session goes on.
- **Drop-in**: any time, up to 6. The host spawns the joiner at the first free spawn point; the spawner replays the
  players already in with their current synced positions.

**Testing:** `tools/check.sh` runs (1) an ENet host + client, (2) the Steam transport code over a localhost UDP wire with
host, client and a late joiner 3 s later (all three must see 3 players that have moved off their spawns, and both dug
graves), (3) `tests/t42_check.tscn`: 6-player cap and "full" message, data both ways, out-of-order drop, client leave,
timeout, seat reuse, host leave. The Steam lobby layer itself needs real Steam clients (see `.ballast/reports/t42.md`).

## What is synced (L0)

| State | Owner | How | Rate |
|---|---|---|---|
| Player spawn/despawn | host | `MultiplayerSpawner` (`Main/PlayerSpawner`, spawn data `[peer_id, slot, map, spawn_pos]`, spawn_pos = first free spawn point); late joiners get existing players at their current positions | on change |
| Player input command (`seq, mx, mz, yaw, pitch, sprint, jumps, dig`; see `scripts/game/crew_motor.gd`) | owning peer | `Player._rpc_command` to host, unreliable-ordered; host checks sender == owner, drops stale `seq`, queues (max 4) and consumes one per tick; jumps are a running press count so a lost packet never drops a jump | every physics tick (60 Hz) |
| Player position, yaw, pitch, grounded, speed, shovel swing, digging | host | `MultiplayerSynchronizer` per player (the snapshot every peer, host included, draws from) | every physics tick |
| Grave dig depth (0..1 per grave) | host | `Churchyard._recv_depths` reliable RPC, changed graves only; full snapshot to each new peer | 20 Hz while digging |
| Coffin lid pry progress (0..1 per grave; 1 = open) | host | `Churchyard._recv_pry` reliable RPC on change; full snapshot to each new peer. Every peer flips the lid and builds the body from it | on change |
| Coffin body ragdoll pose (6 parts) | host (simulates) | `Churchyard._recv_pose` unreliable-ordered while moving, one reliable exact pose when it settles and for new peers; client parts are frozen and follow | 30 Hz while moving |

Only the host simulates movement (`CrewMotor`: walk, sprint, jump, shove props); the first-person camera takes its look straight from local input. No client-side movement prediction yet; on LAN input→visible is one round trip (~15 ms measured on loopback).
`tools/check.sh` asserts: both peers see both players move, both dug graves, and client input→visible ≤ 100 ms.
