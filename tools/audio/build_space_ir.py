"""#123: the churchyard's shared outdoor reverb, one impulse response for the ConvolverNode in web/game/space.js.
Source: Freesound 779205 "IR_In The Forest.Distance 30m.Front 2_EM", newlocknew, CC0 (docs/audio/sources.md).
  python3 tools/audio/freesound_fetch.py tools/audio/raw 779205
  python3 tools/audio/build_space_ir.py tools/audio/raw
Writes assets/audio/space/churchyard_ir.ogg: stereo 48 kHz, 2.4 s, from the impulse peak; the direct sound (first 4 ms)
taken out so the send only adds the space; 0.6 s fade to silence; normalised to -3 dBFS peak (the send sets the level)."""
import os, subprocess, sys
import numpy as np
SR = 48000
raw = sys.argv[1] if len(sys.argv) > 1 else "tools/audio/raw"
x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(raw, "779205.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                                 capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).copy()
pk = int(np.argmax(np.abs(x).max(axis=1)))
y = x[pk:pk + int(2.4 * SR)].copy()
d = int(0.004 * SR); y[:d] *= np.linspace(0, 1, d)[:, None] ** 2           # the direct sound out: reverb only
f = int(0.6 * SR); y[-f:] *= np.linspace(1, 0, f)[:, None] ** 2
y *= 10 ** (-3 / 20) / np.abs(y).max()
os.makedirs("assets/audio/space", exist_ok=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libvorbis", "-q:a", "6",
                "assets/audio/space/churchyard_ir.ogg"], input=y.astype(np.float32).tobytes(), check=True)
print("assets/audio/space/churchyard_ir.ogg", f"{len(y)/SR:.2f}s")
