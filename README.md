# Resurrection Guys

Co-op 1820s body snatching for 1–6 players. Engine: **Godot 4.3** (GDScript, GL Compatibility renderer).

## Play the latest good build (no building needed)

**Download:** https://github.com/nsmith-gd/resurrectionguys/releases/download/latest-good/ResurrectionGuys-latest-windows.zip
(the release page, with the exact version, is https://github.com/nsmith-gd/resurrectionguys/releases/tag/latest-good).

This is the newest build that passed the automatic build check: every merge to `main` is built with `build.cmd`
on a clean Windows machine and launched until the crew member stands in the greybox plot. Only builds that pass
replace it, so this link always gives a build that starts. Each check run on the repo's Actions tab also carries
its tested zip as the `windows-build` artifact.

1. Unzip anywhere and run `ResurrectionGuys.exe` (Windows 10/11, nothing to install). If Windows SmartScreen
   warns about an unknown app, click **More info → Run anyway** (the build isn't code-signed yet).
2. The main menu opens. The top-right corner shows the version, e.g. `v0.1.0 (a0a4e0f)`, which matches the zip name.
3. **Solo:** click **Play solo (mates can still join)**. You start in the greybox plot.
   WASD walk, Shift jog, Space jump, hold left mouse at a grave to dig, hold E at the coffin to pry the lid, Esc pause.
4. **With a mate:** one player clicks **Host (port 24680)**. The other types the host's IP address in the box and
   clicks **Join**. On the same network that's the host's local IP (e.g. `192.168.1.20`). Over the internet the host
   must forward UDP port 24680 for now. Invite codes, coming with the lobby work, will replace typing an address.
   This section gets updated when they land.

## Build and run from a clean clone (Linux)

```bash
git clone https://github.com/nsmith-gd/resurrectionguys.git
cd resurrectionguys
tools/get_godot.sh          # downloads Godot 4.3 into .godot-bin/ (gitignored)
tools/check.sh              # imports the project + headless host/client netcode smoke test -> "CHECK OK"
tools/godot.sh              # runs the game
```

Windows/macOS: install [Godot 4.3-stable](https://godotengine.org/download/archive/4.3-stable/), open `project.godot`, press **F5**.
Or set `GODOT=/path/to/godot` and use the `tools/*.sh` scripts from Git Bash.

## One-step build

```bash
./build.sh                       # Linux/macOS/CI, Shipping -> builds/ResurrectionGuys-<version>-<gitsha>.zip
./build.sh Development           # debug export (console + error output) -> ...-<gitsha>-dev.zip
```
```powershell
.\build.cmd                       # Windows: runs build.ps1 on stock Windows (bypasses the .ps1 execution policy); double-clickable
.\build.ps1 -Config Shipping      # or Development; same steps and output as build.sh
.\build.ps1 -Release              # also upload the zip as a GitHub release (needs gh, logged in)
```

Needs only git and an internet connection on the first run. Both scripts do the same steps:

1. Fetch the pinned Godot 4.3-stable editor and export templates (~1 GB, cached in `.godot-bin/` and Godot's
   template folder) and the pinned GodotSteam GDExtension (SHA-256 checked, into `addons/godotsteam/`, see its README).
2. Write the version (`VERSION`) and git short sha into a generated `build_info.json` (gitignored, packed into the game).
3. Export the Windows build to `build/windows/`. Godot puts the GodotSteam DLL and `steam_api64.dll` next to the exe.
   The script adds `steam_appid.txt` (480, Valve's Spacewar dev App ID).
4. Boot the exported game headless. It must reach the menu and the plot with the menu showing `v<version> (<sha>)`,
   or the build fails.
5. Zip `build/windows/` as `builds/ResurrectionGuys-<version>-<gitsha>.zip`. `builds/latest.txt` names it.

`builds/build.log` has the full engine output. A failed build prints `BUILD FAILED` with its last 40 lines.
A `-dirty` sha means the build had uncommitted changes. If GodotSteam can't be downloaded, the build still
succeeds without the Steam runtime and says so (set `RG_REQUIRE_STEAM=1` to make that an error, as CI does).
Nothing initialises Steam yet (lobbies are #42), so the game runs the same with or without the Steam client.

The zip is self-contained: unzip it anywhere and run `ResurrectionGuys.exe`, which opens straight to the main menu
with the version in the top-right corner (`dev` instead of a sha when run from the editor).

## Playing together (L0: direct connect)

- One player clicks **Host** (UDP port `24680`; on the internet the host must forward it, on a LAN it just works).
- The other types the host's IP (or `ip:port`) and clicks **Join**.
- If the host quits, the session ends for everyone.
- Controls (first person): click to lock the mouse, **WASD** walk, **Shift** sprint, **Space** jump, mouse look, hold **left mouse** to dig the grave you're standing at, hold **E** at the uncovered coffin to pry the lid, **Esc** frees the mouse.
- **Play solo** hosts a game with nobody else in it (the same host-authoritative path; mates can still join).

Command-line shortcuts (after `--`): `--yard` (solo physics test yard), `--host`, `--join=192.168.1.20`, `--bot`, `--smoke`, `--screenshot=out.png`.
Example: `tools/godot.sh -- --host` and `tools/godot.sh -- --join=127.0.0.1` for two windows on one machine.

## Layout

| Path | What |
|---|---|
| `project.godot` | Godot project; main scene `scenes/main.tscn`, autoload `Net` |
| `scripts/net/net.gd` | Session lifecycle (host/join/leave, host drop ends session) |
| `scripts/net/transport_*.gd` | Pluggable transports (ENet now, Steam later) |
| `scripts/game/player.gd` | Networked digger: owner sends input, host simulates, state replicated |
| `scripts/world/test_plot.gd` | Small greybox test plot: 40 x 40 m grid ground, 6 box graves, low wall, 6 spawn points. Host/Play solo use it unless the menu's Map picker says Churchyard (`--map=plot|churchyard`) |
| `scripts/game/churchyard.gd` | 20-grave greybox churchyard; host-owned dig depths |
| `scripts/player/` | Solo first-person controller (`player.gd`, class `FirstPersonPlayer`), carry/throw (`carry.gd`), input actions |
| `scripts/props/grabbable_prop.gd` | Pick-up-able physics props (bodies, crates, skulls) |
| `scenes/test_yard.tscn` | Solo greybox physics test yard (open graves, bodies to throw) |
| `tests/*_check.tscn` | Scripted gameplay checks, run by `tools/check.sh` |
| `tools/` | Godot download, check, export scripts |
| `docs/netcode.md` | Netcode stack and decisions |
| `gyms/ragdoll.html` | Browser ragdoll gym: drag/drop/re-grab a jointed body (three.js + Rapier, host-side sim in `web/ragdoll/`). Serve the repo root (`python3 -m http.server`) and open `/gyms/ragdoll.html` |
| `gyms/audio.html` | Audio gym: every ranked cue in rank order (decision + carry), and a night-moment mixer that plays the "Which sound wins" rows with ducking, per-cue distance, ducking on/off, master volume and a "Crew talking" track. Serve the repo root and open `/gyms/audio.html`. Check: `node tests/audio-gym.test.cjs` |
| `web/game/plotBodies.js`, `web/game/wagonDelivery.js` | `index.html`: the body in the open grave (drag with left mouse) and the wagon load bed that counts "Bodies delivered" |
| `tests/wagon-delivery.test.cjs` | Headless check: drop beside the wagon (no count), into the bed (1), re-grab/nudge (still 1) |
| `tests/ragdoll-gym.test.cjs` | Headless 24-cycle drag/drop check of the ragdoll gym (`node tests/ragdoll-gym.test.cjs`) |
| `web/audio.js` | `index.html?audio`: positional night sounds (coffin knocking, watchman, bell, wind, horse; keys 1-3 rising / alarm / down). Starts on the first click |
| `tests/audio-scene.test.cjs` | Headless check: knocking fades out by ~8 m, watchman pans left to right (`node tests/audio-scene.test.cjs`) |
