# Resurrection Guys

Co-op 1820s body snatching for 1–6 players. Engine: **Godot 4.3** (GDScript, GL Compatibility renderer).

## Before you mark a task done: `node tools/smoke.cjs`

**Every agent runs this one command before finishing a task, and does not report DONE unless it ends `SMOKE PASS`:**

```bash
node tools/smoke.cjs
```

It builds the browser game the way Ballast does (`./build.sh Web`, or `build.cmd Web` on Windows: the same copy
step as `build.cmd Development`, without the slow Godot zip), loads `builds/index.html` in headless Chromium, and
fails loudly (`SMOKE FAIL` plus every reason, exit code 1) if the build errors, the page shows the "could not start"
error panel, the page throws, any file it asks for is missing from `builds/` (sounds included), clicking
"Click to start" doesn't start the game, or nothing is drawn. It checks `index.html`, `?night` and `?dig=fast`.
`--full` runs the whole `build.cmd Development` package build first; `--no-build` checks what's already in
`builds/`; `--shots <dir>` saves a screenshot of each. Needs Node and Playwright's Chromium (preinstalled in agent
sessions; elsewhere `npm install --no-save playwright@1.49.1 && npx playwright install chromium`). CI runs it on
Linux and Windows for every PR.

## Play the latest good build (no building needed)

**Download:** https://github.com/nsmith-gd/resurrectionguys/releases/download/latest-good/ResurrectionGuys-latest-windows.zip
(the release page, with the exact version, is https://github.com/nsmith-gd/resurrectionguys/releases/tag/latest-good).

This is the newest build that passed the automatic build check: every merge to `main` is built with `build.cmd`
on a clean Windows machine and launched until the crew member stands in the greybox plot. Only builds that pass
replace it, so this link always gives a build that starts. Each check run on the repo's Actions tab also carries
its tested zip as the `windows-build` artifact.

1. Unzip anywhere and run `ResurrectionGuys.exe` (Windows 10/11, nothing to install). If Windows SmartScreen
   warns about an unknown app, click **More info → Run anyway** (the build isn't code-signed yet).
2. The main menu opens. The top-right corner shows the version, e.g. `v0.1.0-a0a4e0f`, which matches the zip name.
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

### Standalone builds

```bash
tools/get_godot.sh --templates   # one-off, ~1 GB of export templates
tools/export.sh                  # -> build/linux/ResurrectionGuys.x86_64, build/windows/ResurrectionGuys.exe
```

## Ballast build: index.html (what Ballast's Play button opens)

**The Ballast build is `index.html`, the three.js + Rapier browser game** (churchyard greybox, dig, drag the body,
deliver it to the wagon). Ballast runs `build.cmd Development`, which first copies `index.html`, `web/`, `gyms/`,
the sounds (`assets/audio/**/*.ogg`, without Godot's `.import` files) and a `build-info.js` (version + commit) into
`builds/`, then builds the Godot zip. Every sound listed in `web/game/nightMix.js` and `web/audio.js` must be in
`builds/assets/audio/`, or the build stops with `BUILD FAILED: sound missing from builds: <file>`. Play opens
`builds/index.html` (the audio gym is `builds/gyms/audio.html`);
the root `index.html` works the same when the repo root is served (`python3 -m http.server`, then open
`http://localhost:8000/`). All paths are relative and every library is in `web/vendor/`, so nothing is fetched online.

On load it shows "Loading…", then a **Click to start** overlay listing the controls. Clicking gives mouse look and
WASD movement; Esc frees the mouse and brings the overlay back. If three.js or Rapier can't load (a missing vendor
file, WebAssembly blocked, the page opened from disk as `file://`), a plain-text error panel says what failed
instead of a blank screen. The bottom-right corner shows the version and commit (`dev (not a build)` when served
straight from the repo). `tests/web-boot.test.cjs` checks all of this (`--dir builds` to check the copied build).

**The scene** is the greybox churchyard: a flat 30 x 30 m yard in bright, even light with a fence all round and
the box wagon standing in the gate gap. Seven closed graves have grey box headstones. One grave is marked with a
tall orange post and starts as an undug mound. You spawn by the wagon, facing the marked grave 13.5 m ahead.
The fence, the wagon and the headstones stop the player and the dragged body (`tests/yard-layout.test.cjs`).
**Dig:** stand at the marked grave with the crosshair on it and hold left mouse. A bar under the crosshair fills over
about 20 s, and letting go keeps the progress. The dirt drops in 7 steps while the spoil heap grows on the far side,
until a closed coffin sits at the bottom of a 1.45 m pit. The dig runs in the host-side physics sim
(`web/game/graveDig.js`): players send "dig held", and the sim owns the depth and the colliders (`tests/dig.test.cjs`).
`?dig=fast` digs in about 3 s.
**Crack the lid:** once the coffin is bare, hold E at the rim or down in the pit. A bar fills over about 1.5 s
while the lid creaks up, and letting go pauses it. When the bar is full, the lid flips out onto the turf past the
grave's foot and the ragdoll lies in the coffin, ready to grab (`tests/lid.test.cjs`). The pry progress lives in the
same host-side grave sim as the dig.
URL options: `?night` opens the look-dev night plot (open grave, lantern, moon; `?still=1..4`, `?grey=1` and
`?audio` imply it). `?dug` starts the marked grave dug out, lid off, with the body in the coffin. `?view=top` gives a plan view.

**The Godot build is a separate track**: the Windows zip (co-op, Steam lobby) described below and in
"Play the latest good build". The old Godot Web export (`godot --headless --export-release "Web" build/index.html`,
via `godot.cmd`) still works but is not what Ballast plays.

## One-step Windows package build

```powershell
.\build.cmd                       # same as build.ps1, but works on stock Windows (bypasses the .ps1 execution policy); double-clickable
.\build.ps1                       # Shipping build  -> builds\ResurrectionGuys-<version>-<gitsha>.zip
.\build.ps1 -Config Development   # debug build     -> builds\ResurrectionGuys-<version>-<gitsha>-dev.zip
.\build.ps1 -Release              # also upload the zip as a GitHub release (needs gh, logged in)
```

Linux/macOS/CI: `./build.sh [Shipping|Development]` (same output). Needs only git and an internet connection on
the first run: the script fetches the pinned Godot 4.3 editor and export templates (~1 GB) itself, so any teammate
gets the same build from the same commit. `builds/latest.txt` names the newest zip; `builds/build.log` has the full engine output, and a failed build prints `BUILD FAILED` with its last 40 lines.

The zip is self-contained: unzip and run `ResurrectionGuys.exe`, which opens straight to the main menu.
The version (from `VERSION`) and git sha are stamped into the build and shown in the top-right corner;
a `-dirty` suffix means the build had uncommitted changes. Steam runtime: the GodotSteam
GDExtension in `addons/godotsteam/` exports its DLL and `steam_api64.dll` next to the exe, with `steam_appid.txt` = 480 (Spacewar dev App ID).

## Playing together (online, Steam)

Everyone needs Steam running and signed in. Up to 6 players; join any time.

- One player clicks **Host**. A 6-character **join code** appears at the top of the screen, with **Copy** and
  **Invite (Steam)** (press **Esc** first to free the mouse).
- Others type the code into the box next to **Join by Code**, or accept a Steam invite (Shift+Tab, Invite, or the
  friends list's "Join Game").
- Traffic goes through Steam's relay: no port forwarding, works between different home networks.
- If the host leaves, everyone returns to the main menu with "Host ended the session". If anyone else leaves,
  their capsule vanishes and the game goes on.

Direct connect (LAN, no Steam): open **Direct connect (LAN) and tools**, click **Host direct** (UDP port `24680`),
and the other player types the host's IP and clicks **Join direct**.
- Controls (first person): click to lock the mouse, **WASD** walk, **Shift** sprint, **Space** jump, mouse look, hold **left mouse** to dig the grave you're standing at, hold **E** at the uncovered coffin to pry the lid, **Esc** frees the mouse.
- **Play solo** hosts a game with nobody else in it (the same host-authoritative path; mates can still join).

Command-line shortcuts (after `--`): `--yard` (solo physics test yard), `--host`, `--join=192.168.1.20`, `--bot`, `--smoke`, `--screenshot=out.png`.
Example: `tools/godot.sh -- --host` and `tools/godot.sh -- --join=127.0.0.1` for two windows on one machine.

## Layout

| Path | What |
|---|---|
| `project.godot` | Godot project; main scene `scenes/main.tscn`, autoload `Net` |
| `scripts/net/net.gd` | Session lifecycle (host/join/leave, host drop ends session) |
| `scripts/net/message_peer.gd`, `backend_steam.gd`, `backend_udp.gd`, `transport_enet.gd` | Transports: Steam relay (online), ENet (direct connect), UDP dev wire (tests) |
| `addons/godotsteam/` | GodotSteam 4.15 GDExtension (Godot 4.1–4.3), Windows + Linux x86_64, MIT |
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
| `gyms/digwheel.html` | Dig wheel gym (#97): the marked grave's dig sim and the roulette wheel. SPIN (or click), nudge, sliders for spin time, nudge strength and the six outcome weights, the last 20 results and a tally against the expected %, Spin x100, Reset grave. In the build: `builds/gyms/digwheel.html`. |
| `web/game/plotBodies.js`, `web/game/wagonDelivery.js` | `index.html`: the body in the open grave (drag with left mouse) and the wagon load bed that counts "Bodies delivered" |
| `tests/wagon-delivery.test.cjs` | Headless check: drop beside the wagon (no count), into the bed (1), re-grab/nudge (still 1) |
| `tests/ragdoll-gym.test.cjs` | Headless 24-cycle drag/drop check of the ragdoll gym (`node tests/ragdoll-gym.test.cjs`) |
| `web/audio.js` | `index.html?audio`: positional night sounds (coffin knocking, watchman, bell, wind, horse; keys 1-3 rising / alarm / down). Starts on the first click |
| `tests/audio-scene.test.cjs` | Headless check: knocking fades out by ~8 m, watchman pans left to right (`node tests/audio-scene.test.cjs`) |
