"""#122: the rising night (rank 9, tier 3) and the night bed's bell and lychgate (rank 10, tier 4), re-sourced to sound
lonely and late. All sources CC0 (docs/audio/sources.md). Fetch, then build:
  python3 tools/audio/freesound_fetch.py tools/audio/raw 360628 792440 397687 632439 200334 530914
  python3 tools/audio/build_night.py tools/audio/raw
Writes assets/audio/tier3/night_{early,mid,late,dawn}_loop.ogg (30 s seamless loops, mono 44.1 kHz) and
assets/audio/tier4/{bell_toll,lychgate_creak}.ogg. The wind (tier4/wind_loop, wind_thin_loop) and the owls
(tier4/owl_hoot_*) are kept from #48 and mixed per phase in web/game/nightMix.js.
  early: two crickets, sparse, far apart (the owls are the bed's one-shots)
  mid:   one cricket, thinning out: it chirps in short runs with long gaps (the wind is turned up in the mix)
  late:  no crickets: a far-off dog, one or two barks a loop, and the night air (the lychgate creaks at the gate, in the mix)
  dawn:  distant first birds, and a far cockerel, in tune, once a loop, with its echo off the church: mixed as a threat
Levels (EBU R128 integrated): early -32, mid -34 LUFS; late and dawn levelled part by part (late: air -44, a bark -30;\ndawn: birds -36, the crow -24 LUFS); bell -22, lychgate creak -30."""
import os, subprocess, sys, json
import numpy as np

SR = 44100
RAW = sys.argv[1] if len(sys.argv) > 1 else "tools/audio/raw"
rng = np.random.default_rng(122)
L = 30.0


def load(sid, start=None, dur=None):
    cmd = ["ffmpeg", "-v", "error"]
    if start is not None: cmd += ["-ss", f"{start}"]
    if dur is not None: cmd += ["-t", f"{dur}"]
    cmd += ["-i", os.path.join(RAW, f"{sid}.mp3"), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()


def fade(x, fin=0.005, fout=0.03):
    x = x.copy(); a, b = min(int(SR * fin), len(x) // 2), min(int(SR * fout), len(x) // 2)
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b) ** 2
    return x


def seg(sid, a, b, fin=0.005, fout=0.03): return fade(load(sid, a, b - a), fin, fout)
def db(g): return 10 ** (g / 20)
def silence(s): return np.zeros(int(SR * s), np.float32)


def band(x, lo=None, hi=None, order=4):
    """Smooth FFT band filter: Butterworth-shaped magnitude, zero phase."""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * g, len(x)).astype(np.float32)


def place(buf, g, t, gain=1.0):
    idx = (int(t * SR) + np.arange(len(g))) % len(buf); np.add.at(buf, idx, g * gain); return buf


def loop_bed(x, length, xfade=2.0):
    n, m = int(SR * length), int(SR * xfade); out = x[:n].copy(); w = np.linspace(0, 1, m)
    out[:m] = x[:m] * np.sqrt(w) + x[n:n + m] * np.sqrt(1 - w); return out


def echo(x, delay, gain, hi=2500):
    """A single slap off a far wall: delayed, darker copy."""
    y = np.concatenate([x, silence(delay + 0.05)]); e = band(np.concatenate([silence(delay), x]), hi=hi)
    y[:len(e)] += e * gain; return y


def lufs(x):
    p = subprocess.run(["ffmpeg", "-nostats", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", "ebur128", "-f", "null", "-"],
                       input=x.astype(np.float32).tobytes(), capture_output=True)
    lines = [l for l in p.stderr.decode().splitlines() if l.strip().startswith("I:")]
    return float(lines[-1].split()[1])


def master(x, target, peak=-1.0):
    if target is not None: x = x * db(target - lufs(x))   # None: levelled part by part already, peak guard only
    pk = np.abs(x).max()
    if pk > db(peak): x = x * (db(peak) / pk)   # never clip: quieter than asked rather than over the peak
    return x


def save(path, x, quality=6):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", str(quality), path], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{path}: {len(x)/SR:.2f}s, {lufs(x):.1f} LUFS")


# ---- the recordings ----------------------------------------------------------------------------------------------
# 360628: one cricket chirping on a summer evening, city traffic under it. High-passed hard at 4.2 kHz: only the
# cricket is left. Two takes from different points, one pitched down a touch, make two crickets far apart.
cricket = band(load(360628, 2.0, 66.0), lo=4200, order=6)
air = band(load(360628, 2.0, 66.0), lo=180, hi=1200)                 # the night's low hush (the far town), very quiet
dog = band(seg(792440, 0.0, 3.4, 0.002, 0.9), lo=250, hi=2600)         # one distant bark and its echo across a valley
birds = band(load(632439, 30.0, 40.0), lo=1500, hi=7000)              # a sparse morning chorus, far off
crow = seg(200334, 5.30, 6.95, 0.01, 0.3)                              # one cockerel crow, as recorded (in tune)


def gate_runs(x, on=(1.5, 4.0), off=(3.0, 9.0), fade_s=0.25):
    """Thin a continuous cricket into short runs of chirping with long silences between."""
    env = np.zeros(len(x), np.float32); t = rng.uniform(0, 2)
    while t < len(x) / SR:
        a, b = int(t * SR), int(min(len(x) / SR, t + rng.uniform(*on)) * SR); f = int(fade_s * SR)
        env[a:b] = 1.0
        if b - a > 2 * f: env[a:a + f] = np.linspace(0, 1, f); env[b - f:b] = np.linspace(1, 0, f)
        t = b / SR + rng.uniform(*off)
    return x * env


def night():
    # Early: two crickets, sparse; one near-ish, one further and lower. The owls come from the bed's one-shots.
    c1 = loop_bed(gate_runs(cricket, on=(4, 9), off=(1.5, 4)), L)
    c2 = loop_bed(np.roll(gate_runs(band(cricket, hi=6500), on=(3, 7), off=(3, 7)), int(17 * SR)), L) * db(-7)
    early = c1 + c2 + loop_bed(air, L) * db(-8)
    # Mid: one cricket, thinning: short runs and long gaps, further off (darker). The wind is turned up in the mix.
    mid = loop_bed(band(gate_runs(cricket, on=(1.2, 3.0), off=(5, 10)), hi=6000), L) + loop_bed(air, L) * db(-8)
    # Late: crickets gone. A far-off dog: one bark, then a long while, sometimes a second. Air only otherwise.
    # Levelled part by part (the barks would otherwise set the level and bury the air): air -44, a bark -30 LUFS.
    late = master(loop_bed(air, L), -44); bark = master(dog, -30)
    for t, g in [(6.5, 0), (21.0, -3)]: place(late, bark, t, db(g))
    place(late, bark * db(-8), 22.1)                                 # a fainter second bark, late in the loop
    # Dawn warning: distant first birds, thin; a far cockerel, in tune, once a loop, its echo off the church.
    # Levelled part by part: the birds a steady -36 LUFS bed, the crow -24 LUFS on its own (loud: it's the threat).
    dawn = master(loop_bed(birds, L), -36) + master(loop_bed(air, L), -48)
    place(dawn, master(band(echo(crow, 0.32, 0.35), lo=300, hi=4200), -24), 9.0)
    return {"early": (early, -32), "mid": (mid, -34), "late": (late, None), "dawn": (dawn, None)}


def bell():
    """One deep strike (530914, 'Deep Church Bell'): its long, clean hum, cut at 14 s with a slow fade. No wobble."""
    x = fade(load(530914, 0.0, 14.5), 0.002, 4.0)
    return band(x, lo=55)


def lychgate():
    """The lychgate on its hinges (397687, 'Creaking Gate'): one slow creak, darkened for distance."""
    x = seg(397687, 0.25, 2.95, 0.02, 0.4)
    return band(x, lo=200, hi=3800)


if __name__ == "__main__":
    for k, (x, target) in night().items(): save(f"assets/audio/tier3/night_{k}_loop.ogg", master(x, target))
    save("assets/audio/tier4/bell_toll.ogg", master(bell(), -22))
    save("assets/audio/tier4/lychgate_creak.ogg", master(lychgate(), -30))
