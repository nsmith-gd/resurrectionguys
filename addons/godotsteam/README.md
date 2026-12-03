# GodotSteam (Steam runtime)

Pinned: **GodotSteam GDExtension 4.15** (Godot 4.1–4.3 build, Steamworks SDK 1.62), from
https://codeberg.org/godotsteam/godotsteam/releases/tag/v4.15-gde (MIT, see `GODOTSTEAM_LICENSE.txt` once fetched).
4.15 is the last GodotSteam release with a GDExtension build for Godot 4.3. Later ones need Godot 4.4 or newer.

The binaries aren't committed. `build.sh` / `build.ps1` (or `tools/get_steam.sh`) download the pinned zip,
check its SHA-256 and unpack the Windows x86_64 and Linux x86_64 parts here:

- `godotsteam.gdextension`
- `win64/libgodotsteam.windows.template_*.x86_64.dll`, `win64/steam_api64.dll`
- `linux64/libgodotsteam.linux.template_*.x86_64.so`, `linux64/libsteam_api.so`

On export, Godot copies the GodotSteam DLL and `steam_api64.dll` next to `ResurrectionGuys.exe`, and the build
script adds `steam_appid.txt` (480, Valve's Spacewar dev App ID). The extension only registers the `Steam`
singleton. Nothing calls `steamInit()` yet (lobbies are #42), so the game runs the same with or without the
Steam client. Without this folder's binaries (e.g. no network) the game also runs, with no Steam at all.
