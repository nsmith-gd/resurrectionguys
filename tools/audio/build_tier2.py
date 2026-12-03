"""Build the tier 2 (night watch) clips from the sourced Freesound recordings.
Sources and licences: docs/audio/sources.md. Raw downloads are not kept in the repo. Re-fetch them, then build:
  python3 tools/audio/freesound_fetch.py tools/audio/raw 556002 747524 693937 242537 368824
  python3 tools/audio/build_tier2.py tools/audio/raw
Writes assets/audio/tier2/*.ogg (44.1 kHz mono, world-positioned cues)."""
import os, subprocess, sys
import numpy as np

SR = 44100
RAW = sys.argv[1] if len(sys.argv) > 1 else "tools/audio/raw"
OUT = "assets/audio/tier2"


def load(sid, start=None, dur=None):
    cmd = ["ffmpeg", "-v", "error"]
    if start is not None: cmd += ["-ss", f"{start}"]
    if dur is not None: cmd += ["-t", f"{dur}"]
    cmd += ["-i", os.path.join(RAW, f"{sid}.mp3"), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()


def fade(x, fin=0.005, fout=0.03):
    n_in, n_out = int(SR * fin), int(SR * fout)
    if n_in: x[:n_in] *= np.linspace(0, 1, n_in)
    if n_out: x[-n_out:] *= np.linspace(1, 0, n_out) ** 2
    return x


def db(g): return 10 ** (g / 20)


def highpass(x, hz):
    # one-pole high-pass, enough to clear rumble at L0
    a = np.exp(-2 * np.pi * hz / SR); y = np.empty_like(x); prev_x = prev_y = 0.0
    for i, v in enumerate(x):
        prev_y = a * (prev_y + v - prev_x); prev_x = v; y[i] = prev_y
    return y


def norm_peak(x, peak_db=-1.0):
    return x * (db(peak_db) / (np.abs(x).max() + 1e-9))


def save(name, x, quality=6):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", str(quality), path], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{path}: {len(x)/SR:.2f}s")


def watchman_footsteps_loop():
    """Rank 5: slow, steady boots on gravel with the lantern's iron handle creaking on each swing.
    Built on a circular timeline (grain tails wrap round the end), so the loop has no seam."""
    step = 0.62                     # ~97 steps a minute: an unhurried patrol pace
    n_steps = 8
    L = int(SR * step * n_steps)    # 4.96 s
    buf = np.zeros(L, np.float32)
    # Boot crunches (Nox_Sound 556002, clean single steps; onset times found by analysis)
    boots = [0.44, 1.56, 2.53, 3.66, 4.72, 5.85, 8.10, 11.51]
    grains = [fade(load(556002, t, 0.62).copy()) for t in boots]
    # Lantern handle squeaks (holstebroe 747524 squeaky swing): two short squeaks, one per swing direction
    creaks = [fade(highpass(load(747524, s, d), 600), 0.01, 0.08) for s, d in ((1.36, 0.42), (3.72, 0.40))]
    rng = np.random.default_rng(46)
    def add(g, t, gain):
        i0 = int(t * SR) % L
        for k in range(len(g)):            # wrap round the loop end
            buf[(i0 + k) % L] += g[k] * gain
    for i in range(n_steps):
        t = i * step + rng.uniform(-0.012, 0.012)
        add(grains[i % len(grains)], t, db(rng.uniform(-1.5, 1.5)))
        # the lantern swings on every step and squeaks just after the foot lands
        add(creaks[i % 2], t + 0.14, db(-7 + rng.uniform(-1.0, 1.0)))
    return norm_peak(highpass(buf, 60), -1.0)


def watchman_humming():
    """Rank 5 layer: a short tuneless hum (tadiyan 693937). Plays every now and then on top of the loop."""
    x = load(693937, 1.8, 5.6)
    return norm_peak(fade(highpass(x, 90), 0.05, 0.6), -3.0)


def spotted_alarm():
    """Rank 2: two long blasts on an old London police whistle (klankbeeld 242537), then a cracking 'HEY!'
    bark (klankbeeld 368824)."""
    b1 = fade(load(242537, 13.22, 1.55), 0.01, 0.12)
    b2 = fade(load(242537, 16.72, 1.85), 0.01, 0.15)
    shout = fade(load(368824, 0.0, 0.86), 0.003, 0.08)
    gap = np.zeros(int(SR * 0.28), np.float32)
    whistle = np.concatenate([b1, gap, b2])
    whistle = norm_peak(whistle, -1.0)
    shout = norm_peak(highpass(shout, 120), -1.0)
    out = np.concatenate([whistle, np.zeros(int(SR * 0.22), np.float32), shout, np.zeros(int(SR * 0.3), np.float32)])
    return out, whistle, shout


if __name__ == "__main__":
    save("watchman_footsteps_loop.ogg", watchman_footsteps_loop())
    save("watchman_humming.ogg", watchman_humming())
    alarm, whistle, shout = spotted_alarm()
    save("spotted_alarm.ogg", alarm)
    save("spotted_whistle.ogg", whistle)
    save("spotted_shout.ogg", shout)
