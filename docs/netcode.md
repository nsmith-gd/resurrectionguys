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
| Player input command (`seq, mx, mz, yaw, pitch, sprint, jumps, dig, use`; see `scripts/game/crew_motor.gd`) | owning peer | `Player._rpc_commands` to host, unreliable-ordered, each packet carrying the last 3 commands (loss can't drop one); host checks sender == owner, drops stale `seq`, queues (max 60) and applies exactly one per tick in order (a backlog drains at 2–4 per tick); with nothing queued it waits up to 0.5 s for late inputs before guessing (repeating the last); jumps are a running press count | every physics tick (60 Hz) |
| Player movement snapshot `snap` = `[ack_seq, pos, vel, yaw, motor state (grounded, coyote, jump buffer, last jump count), guesses]`, plus pitch, grounded, speed, shovel swing, digging | host | `MultiplayerSynchronizer` per player; `snap` is a spawn property too, so a late joiner starts with everyone where they really are | every physics tick |
| Grave dig depth (0..1 per grave) | host | `Churchyard._recv_depths` reliable RPC, changed graves only; full snapshot to each new peer | 20 Hz while digging |
| Coffin lid pry progress (0..1 per grave; 1 = open) | host | `Churchyard._recv_pry` reliable RPC on change; full snapshot to each new peer. Every peer flips the lid and builds the body from it | on change |
| Coffin body ragdoll pose (6 parts) | host (simulates) | `Churchyard._recv_pose` unreliable-ordered while moving, one reliable exact pose when it settles and for new peers; client parts are frozen and follow | 30 Hz while moving |

### Movement (#43)

- **Host authoritative.** Only the host's simulation decides where a crewman is. `CrewMotor` (walk, sprint, jump,
  coyote time, jump buffer) is a plain function of (state, input), and the host applies each owner's inputs one per tick
  in `seq` order.
- **Your crewman: client prediction + reconciliation.** Your input moves your capsule at once (same `CrewMotor`), and
  every predicted tick is kept as `[seq, input, result]`. Each snapshot names the last input the host applied
  (`ack_seq`). If the host's state differs from the prediction for that input by more than 2 cm, the body is reset to the
  host's state (position, velocity, motor state) and the newer inputs are replayed. The drawn capsule and the camera keep
  their place and blend into the corrected one over ~0.1 s (`CORRECTION_SMOOTH`), so small errors never snap. Only an
  error over 3 m (respawn) snaps. Replays run inside the physics tick: `move_and_slide()` uses the frame time when called
  from the network poll, which made replays run at the wrong speed.
- **Everyone else: snapshot interpolation.** Snapshots are buffered on that player's own input timeline (`ack_seq`, one
  step per their tick), so the uneven arrival of their inputs at the host and of snapshots at you never shows. They are
  drawn a jitter-adaptive delay behind the newest (2–24 ticks; ~2–3 ticks on a clean line), with position lerp and yaw
  `lerp_angle`. If snapshots stop, the capsule carries on along its last velocity for up to 0.1 s, then holds. Jump
  takeoff, arc and landing are simply positions on that timeline. The host draws its clients the same way.
- **Bodies vs drawings.** A crewman's body (collision, the F3 ghost) is at the newest host state. Only the capsule you
  see is smoothed. Crewmen walk through each other (physics layer 2, colliding only with the world and props on layer 1):
  two can share a grave, nobody body-blocks a mate, and the host and a prediction never disagree about who bumped whom.
  On clients, other crewmen have no collision at all.
- **Tests.** `tests/t43_check.tscn` runs Net Test with both crewmen running circles and hopping, at +50 ms and +150 ms
  (±20 ms jitter, 2 % loss). It requires no visible snap of either capsule, no stall of the mate, your prediction within
  1 m of the host, visible jumps, and a run-and-jump onto a raised grave at 150 ms that ends on top. Measured: prediction
  error 0.00 m, 0 corrections, 0 snaps, 0 stalls at both settings, and the same on a ~9 fps software renderer.
`tools/check.sh` asserts: both peers see both players move, both dug graves, and client input→visible ≤ 100 ms (with prediction it is one tick).
