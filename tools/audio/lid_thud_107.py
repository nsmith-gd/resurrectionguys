"""#107: rebuild the lid-open clip with the thud instead of the clatter, from the clips already in the repo (the raw
Freesound downloads are not kept, and tools/audio/build_tier3.py now does the same from them).
The old clatter (577455 "Wood Fall 2") rang at a steady 184 Hz on each of its three bounces, which sounded like a voice
saying "twenty-six" when the body came out of the coffin. This keeps the crack + cork pop (the first 0.30 s of the old
clip, crack tail faded out) and lands the lid with the heavy dirt thud (crewmate_down_thud.ogg, 504626) at 0.30 s, -5 dB.
  python3 tools/audio/lid_thud_107.py   (run once; rewrites lid_crack_pop_clatter.ogg and lid_crack_full.ogg)"""
import subprocess
import numpy as np

SR = 44100
D = "assets/audio/tier3"


def load(name):
    cmd = ["ffmpeg", "-v", "error", "-i", f"{D}/{name}", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()


def save(name, x):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", "6", f"{D}/{name}"], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{D}/{name}: {len(x) / SR:.2f}s")


def norm_peak(x, peak_db): return x * (10 ** (peak_db / 20) / (np.abs(x).max() + 1e-9))


old, thud, squeal = load("lid_crack_pop_clatter.ogg"), load("crewmate_down_thud.ogg"), load("lid_pry_squeal.ogg")
head = old[:int(0.30 * SR)].copy()
n = int(0.02 * SR); head[-n:] *= np.linspace(1, 0, n) ** 2
hit = np.zeros(int(0.30 * SR) + len(thud) + int(0.2 * SR), np.float32)
hit[:len(head)] += head
hit[int(0.30 * SR):int(0.30 * SR) + len(thud)] += norm_peak(thud, -5.0)
hit = norm_peak(hit, -1.0)
save("lid_crack_pop_clatter.ogg", hit)
save("lid_crack_full.ogg", np.concatenate([squeal, np.zeros(int(0.18 * SR), np.float32), hit]))
