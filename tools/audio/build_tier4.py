"""Build the tier 4 (churchyard night bed) clips from the sourced Freesound recordings.
Sources and licences: docs/audio/sources.md. Raw downloads are not kept in the repo. Re-fetch them, then build:
  python3 tools/audio/freesound_fetch.py tools/audio/raw 444921 655380 864872 73678 538697 397236 479801 486292 389631
  python3 tools/audio/build_tier4.py tools/audio/raw [MEDIA_DIR]
Writes assets/audio/tier4/*.ogg. The wind loops are stereo and non-positional (the bed plays everywhere);
the owl, bell and horse clips are mono, for world-positioned players. With MEDIA_DIR it also writes the
seam-test file (wind loop four times back to back) and spectrum images for the shelf card.

Levels (headroom rule 1 in docs/audio/priorities.md: the bed sits under the Coffin stirring knock).
The knock clip measures -23.7 LUFS. The bed (wind, owls) is mastered to -38 LUFS: 14 dB under the knock's
source level, so it is still quieter than the knock at the edge of the knock's 8 m carry unless the knock
has rolled off by more than 14 dB there. The landmarks are louder at the source because they are heard
from far off (bell carry 80 m, horse 25 m), and they are level, unhurried sounds, so they read as places."""
import os, subprocess, sys
import numpy as np

SR = 44100
RAW = sys.argv[1] if len(sys.argv) > 1 else "tools/audio/raw"
MEDIA = sys.argv[2] if len(sys.argv) > 2 else None
OUT = "assets/audio/tier4"
BED_LUFS = -38.0


def load(sid, start=None, dur=None, ch=1):
    cmd = ["ffmpeg", "-v", "error"]
    if start is not None: cmd += ["-ss", f"{start}"]
    if dur is not None: cmd += ["-t", f"{dur}"]
    cmd += ["-i", os.path.join(RAW, f"{sid}.mp3"), "-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"]
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()
    return x.reshape(-1, ch) if ch > 1 else x


def db(g): return 10 ** (g / 20)


def fade(x, fin=0.005, fout=0.05):
    n_in, n_out = int(SR * fin), int(SR * fout)
    env = np.ones(len(x), np.float32)
    if n_in: env[:n_in] = np.linspace(0, 1, n_in)
    if n_out: env[-n_out:] *= np.linspace(1, 0, n_out) ** 2
    return x * (env[:, None] if x.ndim > 1 else env)


def highpass(x, hz):
    """2nd-order Butterworth high-pass (ffmpeg), any channel count."""
    return _ff(x, f"highpass=f={hz}:poles=2")


def lowpass(x, hz):
    return _ff(x, f"lowpass=f={hz}:poles=2")


def _ff(x, af):
    ch = x.shape[1] if x.ndim > 1 else 1
    out = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
                          "-af", af, "-f", "f32le", "-"], input=x.astype(np.float32).tobytes(),
                         capture_output=True, check=True).stdout
    y = np.frombuffer(out, np.float32).copy()
    return y.reshape(-1, ch) if ch > 1 else y


def lufs(x):
    """Integrated loudness (EBU R128). Short clips are padded by looping so the meter has 3 s to read."""
    ch = x.shape[1] if x.ndim > 1 else 1
    y = x
    while len(y) < 3 * SR: y = np.concatenate([y, x])
    r = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
                        "-af", "ebur128", "-f", "null", "-"], input=y.astype(np.float32).tobytes(),
                       capture_output=True)
    for line in reversed(r.stderr.decode().splitlines()):
        if line.strip().startswith("I:"): return float(line.split()[1])
    raise RuntimeError("no loudness reading")


def to_lufs(x, target, peak_db=-1.0):
    y = x * db(target - lufs(x))
    p = np.abs(y).max()
    if p > db(peak_db): y *= db(peak_db) / p   # never clip: peak wins over loudness on very peaky clips
    return y


def resample(x, ratio):
    """Play x at `ratio` speed (pitch and length change together, like a tape)."""
    n = int(len(x) / ratio)
    return np.interp(np.arange(n) * ratio, np.arange(len(x)), x).astype(np.float32)


def save(name, x, quality=6):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    ch = x.shape[1] if x.ndim > 1 else 1
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
                    "-c:a", "libvorbis", "-q:a", str(quality), path], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{path}: {len(x)/SR:.2f}s  {lufs(x):.1f} LUFS  peak {20*np.log10(np.abs(x).max()):.1f} dBFS")
    return x


# ---------------------------------------------------------------- the bed (everywhere)

def wind_loop():
    """Wind through trees with leaves, 66.5 s, seamless. NomadApe's take is already a loop; we make sure:
    the last 4 s are crossfaded (equal power) into the first 4 s, and the file starts where that fade ends,
    so the end runs straight into the start. 60 Hz high-pass clears handling rumble."""
    x = highpass(load(444921, ch=2), 60)
    F = int(SR * 4.0)
    L = len(x)
    t = np.linspace(0, np.pi / 2, F)[:, None]
    y = x[F:].copy()
    y[-F:] = x[L - F:] * np.cos(t) + x[:F] * np.sin(t)
    return to_lufs(y, BED_LUFS)


def wind_thin(full):
    """Late-night wind (rule 4: the bed thins out): the same loop with the body taken out, leaves and
    whistle over the stones left. 350 Hz high-pass, 4 dB down. Loops exactly like the full one."""
    return to_lufs(highpass(full, 350), BED_LUFS - 4.0)


def owls():
    """Tawny owl hoots, one call each, for sparse one-shots at long irregular gaps. Mastered so a hoot's
    loudness matches the wind bed: it pokes through the leaves without jumping out."""
    cuts = [(655380, 0.00, 1.60), (655380, 4.35, 2.40), (864872, 1.40, 1.90), (864872, 6.00, 2.70)]
    out = []
    for sid, s, d in cuts:
        x = fade(highpass(load(sid, s, d), 200), 0.01, 0.30)
        out.append(to_lufs(x, BED_LUFS + 2.0))
    return out


# ---------------------------------------------------------------- landmarks

def bell_toll():
    """One deep, slightly cracked toll (tower, carry 80 m). daytripper's single toll, slowed to 0.84
    (3 semitones deeper, decay 1.2x longer). The crack: a second copy 0.7% flat and 9 dB down beats
    against it (a bronze bell with a split rim), plus a buzz from soft clipping that only touches the
    strike. The lazy wobble: a slow, widening 1.6 Hz tremolo as the hum dies away."""
    x = highpass(load(73678), 40)
    a = resample(x, 0.84)
    b = resample(x, 0.84 * 0.993)[:len(a)]
    b = np.pad(b, (0, len(a) - len(b)))
    y = a + b * db(-9.0)
    y = np.tanh(y * 2.2) / 2.2 * 0.35 + y * 0.65           # cracked-rim buzz, mostly on the loud strike
    t = np.arange(len(y)) / SR
    depth = np.clip((t - 1.5) / 5.0, 0, 1) * 0.35
    y *= 1.0 - depth * (0.5 + 0.5 * np.sin(2 * np.pi * 1.6 * t))
    return to_lufs(fade(y, 0.002, 1.5), -20.0)


def horse():
    """The wagon horse (carry 25 m): bored, not alarmed. Everything mastered around -27 LUFS so no single
    sound spikes; snorts are the short, blown kind, not squeals or whinnies."""
    out = {}
    out["horse_snort_1"] = fade(highpass(load(538697, 7.62, 0.95), 80), 0.005, 0.25)
    out["horse_snort_2"] = fade(highpass(load(538697, 4.88, 0.80), 80), 0.005, 0.25)
    out["horse_snort_3"] = fade(highpass(load(397236, 0.15, 2.45), 80), 0.005, 0.25)
    # Hoof shifts: a horse standing in harness moving its weight; 4.3 s of craigsmith's take (the walk starts
    # at 13.2 s). Low-passed a touch so it sits behind the snorts.
    out["horse_hoof_shift"] = fade(lowpass(highpass(load(479801, 13.20, 4.30), 60), 6000), 0.02, 0.6)
    # Harness jingle: two bursts of chain and buckle from craigsmith's jingling metal, quieter than the snorts.
    out["horse_harness_1"] = fade(highpass(load(486292, 1.00, 1.30), 150), 0.005, 0.35)
    out["horse_harness_2"] = fade(highpass(load(486292, 3.20, 0.80), 150), 0.005, 0.30)
    # The long judgemental sigh: _stubb's huff slowed to 0.7 (deeper, 1.4x longer), then a long fade.
    sigh = resample(highpass(load(389631, 0.20, 1.50), 60), 0.7)
    out["horse_sigh"] = fade(sigh, 0.01, 1.0)
    levels = {"horse_harness_1": -31.0, "horse_harness_2": -31.0, "horse_hoof_shift": -29.0}
    return {k: to_lufs(v, levels.get(k, -27.0)) for k, v in out.items()}


def main():
    w = save("wind_loop.ogg", wind_loop())
    save("wind_thin_loop.ogg", wind_thin(w))
    for i, o in enumerate(owls(), 1):
        save(f"owl_hoot_{i}.ogg", o)
    save("bell_toll.ogg", bell_toll())
    for k, v in horse().items():
        save(f"{k}.ogg", v)
    if MEDIA:
        os.makedirs(MEDIA, exist_ok=True)
        x4 = np.concatenate([w] * 4)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                        "-c:a", "libvorbis", "-q:a", "5", os.path.join(MEDIA, "wind_loop_x4_seam_test.ogg")],
                       input=x4.astype(np.float32).tobytes(), check=True)
        # Seam close-up: 6 s either side of the join, so a click or level jump would show as a vertical line.
        L = len(w)
        seam = np.concatenate([w[L - 6 * SR:], w[:6 * SR]])
        _spectrum(seam, 2, os.path.join(MEDIA, "wind_seam_spectrum.png"), "wind loop: end -> start (join at centre)")
        for f in sorted(os.listdir(OUT)):
            if f.endswith(".ogg"):
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", os.path.join(OUT, f), "-lavfi",
                                "showspectrumpic=s=640x200:legend=0:scale=log",
                                os.path.join(MEDIA, f.replace(".ogg", ".png"))], check=True)


def _spectrum(x, ch, path, title):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
                    "-lavfi", "showspectrumpic=s=900x260:legend=1:scale=log", path],
                   input=x.astype(np.float32).tobytes(), check=True)


if __name__ == "__main__":
    main()
