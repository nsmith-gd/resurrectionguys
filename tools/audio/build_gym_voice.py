"""Build the audition gym's "Crew talking" stand-in from a sourced Freesound recording.
Sources and licences: docs/audio/sources.md ("Audition gym"). Re-fetch the raw preview, then build:
  python3 tools/audio/freesound_fetch.py tools/audio/raw 480727
  python3 tools/audio/build_gym_voice.py tools/audio/raw
Writes assets/audio/gym/crew_talking_loop.ogg: a seamless loop of a few friends chatting, standing in for
proximity voice when auditioning the mix (real voice chat is never ducked and ducks only the night bed)."""
import os, subprocess, sys
import numpy as np

SR = 44100
RAW = sys.argv[1] if len(sys.argv) > 1 else "tools/audio/raw"
OUT = "assets/audio/gym"


def main():
    x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(RAW, "480727.mp3"), "-ac", "1",
                                      "-ar", str(SR), "-af", "highpass=f=100:poles=2", "-f", "f32le", "-"],
                                     capture_output=True, check=True).stdout, np.float32).copy()
    x = x[int(1.0 * SR):]                      # skip the quieter first second
    F = int(SR * 1.5)                          # circular equal-power crossfade: end runs into the start
    t = np.linspace(0, np.pi / 2, F)
    y = x[F:].copy()
    y[-F:] = x[-F:] * np.cos(t) + x[:F] * np.sin(t)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "crew_talking_loop.ogg")
    # Level: -24 LUFS, about where close talk sits over the -38 LUFS bed. ffmpeg's loudnorm-free route:
    # measure, then scale.
    r = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", "ebur128",
                        "-f", "null", "-"], input=y.tobytes(), capture_output=True).stderr.decode()
    i = [float(l.split()[1]) for l in r.splitlines() if l.strip().startswith("I:")][-1]
    y = y * 10 ** ((-24.0 - i) / 20)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", "5", path], input=y.astype(np.float32).tobytes(), check=True)
    print(f"{path}: {len(y)/SR:.2f}s, was {i:.1f} LUFS, now -24 LUFS, peak {20*np.log10(np.abs(y).max()):.1f} dBFS")


if __name__ == "__main__":
    main()
