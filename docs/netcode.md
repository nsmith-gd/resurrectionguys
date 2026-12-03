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

## What is synced (L0)

| State | Owner | How | Rate |
|---|---|---|---|
| Player spawn/despawn | host | `MultiplayerSpawner` (`Main/PlayerSpawner`, spawn data `[peer_id, slot]`); late joiners get existing players | on change |
| Player input command (`seq, mx, mz, yaw, pitch, sprint, jumps, dig`; see `scripts/game/crew_motor.gd`) | owning peer | `Player._rpc_command` to host, unreliable-ordered; host checks sender == owner, drops stale `seq`, queues (max 4) and consumes one per tick; jumps are a running press count so a lost packet never drops a jump | every physics tick (60 Hz) |
| Player position, yaw, pitch, grounded, speed, shovel swing, digging | host | `MultiplayerSynchronizer` per player (the snapshot every peer, host included, draws from) | every physics tick |
| Grave dig depth (0..1 per grave) | host | `Churchyard._recv_depths` reliable RPC, changed graves only; full snapshot to each new peer | 20 Hz while digging |
| Coffin lid pry progress (0..1 per grave; 1 = open) | host | `Churchyard._recv_pry` reliable RPC on change; full snapshot to each new peer. Every peer flips the lid and builds the body from it | on change |
| Coffin body ragdoll pose (6 parts) | host (simulates) | `Churchyard._recv_pose` unreliable-ordered while moving, one reliable exact pose when it settles and for new peers; client parts are frozen and follow | 30 Hz while moving |

Only the host simulates movement (`CrewMotor`: walk, sprint, jump, shove props); the first-person camera takes its look straight from local input. No client-side movement prediction yet; on LAN input→visible is one round trip (~15 ms measured on loopback).
`tools/check.sh` asserts: both peers see both players move, both dug graves, and client input→visible ≤ 100 ms.
