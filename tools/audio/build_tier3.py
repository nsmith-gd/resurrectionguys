"""Build the tier 3 (survival feedback) clips from the sourced Freesound recordings (all CC0).
Sources: docs/audio/sources.md. Raw downloads are not kept in the repo. Re-fetch them, then build:
  python3 tools/audio/freesound_fetch.py tools/audio/raw 504626 500555 84732 438345 624530 183453 763598 \
      384362 384361 353907 386573 522299 465697 726217 741366 85574 412751 200334
  python3 tools/audio/build_tier3.py tools/audio/raw
Writes assets/audio/tier3/*.ogg (44.1 kHz mono)."""
import os, subprocess, sys
import numpy as np

SR = 44100
RAW = sys.argv[1] if len(sys.argv) > 1 else "tools/audio/raw"
OUT = "assets/audio/tier3"
rng = np.random.default_rng(47)


def load(sid, start=None, dur=None):
    cmd = ["ffmpeg", "-v", "error"]
    if start is not None: cmd += ["-ss", f"{start}"]
    if dur is not None: cmd += ["-t", f"{dur}"]
    cmd += ["-i", os.path.join(RAW, f"{sid}.mp3"), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32).copy()


def seg(sid, a, b, fin=0.005, fout=0.03):
    return fade(load(sid, a, b - a), fin, fout)


def fade(x, fin=0.005, fout=0.03):
    x = x.copy(); n_in, n_out = min(int(SR * fin), len(x) // 2), min(int(SR * fout), len(x) // 2)
    if n_in: x[:n_in] *= np.linspace(0, 1, n_in)
    if n_out: x[-n_out:] *= np.linspace(1, 0, n_out) ** 2
    return x


def db(g): return 10 ** (g / 20)
def silence(s): return np.zeros(int(SR * s), np.float32)


def highpass(x, hz):
    a = np.exp(-2 * np.pi * hz / SR); y = np.empty_like(x); px = py = 0.0
    for i, v in enumerate(x):
        py = a * (py + v - px); px = v; y[i] = py
    return y


def lowpass(x, hz):
    a = np.exp(-2 * np.pi * hz / SR); y = np.empty_like(x); py = 0.0
    for i, v in enumerate(x):
        py = (1 - a) * v + a * py; y[i] = py
    return y


def pitch(x, semitones):
    """Varispeed pitch shift (like a tape): higher is shorter."""
    r = 2 ** (semitones / 12)
    idx = np.arange(0, len(x) - 1, r)
    return np.interp(idx, np.arange(len(x)), x).astype(np.float32)


def bend(x, start_st, end_st):
    """Pitch glide across the clip (for a sour, sagging note)."""
    st = np.linspace(start_st, end_st, len(x))
    pos = np.cumsum(2 ** (st / 12)); pos = pos[pos < len(x) - 1]
    return np.interp(pos, np.arange(len(x)), x).astype(np.float32)


def norm_peak(x, peak_db=-1.0): return x * (db(peak_db) / (np.abs(x).max() + 1e-9))


def place(buf, g, t, gain=1.0, wrap=False):
    i0 = int(t * SR)
    if wrap:
        idx = (i0 + np.arange(len(g))) % len(buf); np.add.at(buf, idx, g * gain)
    else:
        end = min(len(buf), i0 + len(g)); buf[i0:end] += g[:end - i0] * gain
    return buf


def loop_bed(sid, start, length, xfade=2.0):
    """A seamless bed: take length+xfade seconds and crossfade the tail into the head."""
    x = load(sid, start, length + xfade); n, m = int(SR * length), int(SR * xfade)
    out = x[:n].copy(); w = np.linspace(0, 1, m)
    out[:m] = x[:m] * np.sqrt(w) + x[n:n + m] * np.sqrt(1 - w)
    return out


def save(name, x, quality=6):
    os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", str(quality), path], input=x.astype(np.float32).tobytes(), check=True)
    print(f"{path}: {len(x)/SR:.2f}s")


# ---- Rank 6: crewmate down -------------------------------------------------------------------
def crewmate_down():
    thud = norm_peak(highpass(seg(504626, 0.30, 1.30, 0.002, 0.25), 40), -1.0)   # heavy body fall on dirt
    groan = seg(500555, 1.06, 4.88, 0.08, 0.9)                                     # long deflating groan
    groan_loop = norm_peak(np.concatenate([groan, silence(2.6)]), -4.0)           # repeats softly every ~6.4 s
    # Organ sting: one organ note (Blackie666 84732, D3) played as two descending notes, a sour minor third
    # apart and flat, with a second rank detuned against it, so it sounds like a tired village organ.
    note = load(84732, 0.15, 1.6)
    n1 = fade(pitch(note, 0.0)[:int(SR * 0.42)], 0.01, 0.06)
    n2 = fade(bend(note, -3.45, -3.9)[:int(SR * 0.95)], 0.01, 0.45)
    n1 = n1 + 0.6 * fade(pitch(note, 0.18)[:len(n1)], 0.01, 0.06)
    n2 = n2 + 0.6 * fade(bend(note, -3.25, -3.75)[:len(n2)], 0.01, 0.45)
    sting = norm_peak(np.concatenate([n1, silence(0.04), n2]), -2.0)
    return thud, groan_loop, sting


# ---- Rank 7: lid crack --------------------------------------------------------------------------
def lid_crack():
    s1 = highpass(seg(438345, 0.24, 1.96, 0.05, 0.1), 300)         # crowbar prying squeaky wood: long nail squeal
    s2 = highpass(seg(624530, 2.82, 3.40, 0.01, 0.06), 300)        # nails pulling: two short squeals
    s3 = highpass(seg(624530, 0.18, 0.76, 0.01, 0.06), 300)
    squeal = np.concatenate([s1 * db(-3), silence(0.12), pitch(s2, 1.5), silence(0.08), pitch(s3, 3.0) * db(1.5)])
    squeal = norm_peak(squeal * np.linspace(0.55, 1.0, len(squeal)), -3.0)   # rising: it's nearly open
    crack = seg(183453, 0.04, 0.34, 0.001, 0.08)                    # dry wood crack
    pop = seg(763598, 2.10, 2.32, 0.001, 0.06)                      # champagne cork pop
    # The lid lands with a heavy, dull thud (#107). It used to clatter (577455 "Wood Fall 2" + 723568 "wood drop"), but
    # that board rang at a steady 184 Hz on each bounce, three pitched hits that sounded like a voice saying "twenty-six".
    thud = highpass(seg(504626, 0.30, 1.30, 0.002, 0.25), 40)          # heavy fall on dirt (the crewmate-down thud)
    hit = silence(0.30 + len(thud) / SR + 0.2)
    place(hit, norm_peak(crack, -1.0), 0.0)
    place(hit, norm_peak(pop, -1.5), 0.045)
    place(hit, norm_peak(thud, -5.0), 0.30)
    hit = norm_peak(hit, -1.0)
    full = np.concatenate([squeal, silence(0.18), hit])
    return squeal, hit, full


# ---- Rank 8: dig noise --------------------------------------------------------------------------
def dig():
    """Three shovel strokes (bite into soil, scrape, earth thrown on the pile), each ~2 s, plus breathing."""
    strokes = []
    parts = [  # (bite source, a, b), (throw source, a, b), throw offset
        ((384362, 3.55, 4.30), (384362, 5.12, 5.52), 1.05),
        ((353907, 0.12, 1.45), (384362, 9.42, 9.78), 1.55),
        ((353907, 4.85, 5.75), (384361, 1.10, 1.40), 1.20),
    ]
    for (bs, ba, bb), (ts, ta, tb), off in parts:
        bite = highpass(seg(bs, ba, bb, 0.003, 0.08), 50)
        throw = highpass(seg(ts, ta, tb, 0.003, 0.12), 50)
        x = silence(off + len(throw) / SR + 0.15)
        place(x, norm_peak(bite, -1.0), 0.0); place(x, norm_peak(throw, -4.0), off)
        strokes.append(norm_peak(x, -1.0))
    # Breathing: heavy, slightly theatrical panting (ShaneF91 386573). 15 breaths, seamless loop.
    period = 0.4025
    b = loop_bed(386573, 0.28, period * 15, xfade=0.25)
    breathing = norm_peak(highpass(b, 70), -3.0)
    return strokes, breathing


def diggers_demo(strokes, breathing):
    """For the card only: three diggers at different paces, out of step, over 16 s."""
    L = 16.0; buf = silence(L)
    for k, (period, start, gain) in enumerate(((2.15, 0.0, 0.0), (2.55, 0.7, -2.0), (2.95, 1.6, -3.5))):
        t = start
        while t < L - 2.5:
            place(buf, strokes[(k + int(t / period)) % 3], t + rng.uniform(-0.08, 0.08), db(gain + rng.uniform(-1, 1)))
            t += period
        place(buf, np.tile(breathing, 4)[: int(SR * L)] * db(-14 + gain), 0.0)
    return norm_peak(buf, -1.0)


# ---- Rank 9: rising night, one loop per stage ---------------------------------------------------
def night_stages():
    L = 24.0
    # Early: crickets and a contented owl
    crickets = loop_bed(522299, 30.0, L)
    owl = np.concatenate([seg(465697, 0.20, 1.32, 0.02, 0.15), silence(0.35), seg(465697, 2.76, 4.26, 0.02, 0.3)])
    early = norm_peak(crickets, -12.0)
    place(early, norm_peak(owl, -6.0), 4.0, wrap=True); place(early, norm_peak(owl, -8.0) , 15.5, wrap=True)
    # Mid: crickets thinned, fussy creaking trees, a crow complaining
    creaks = loop_bed(726217, 33.5, L)
    crow = seg(741366, 0.10, 1.48, 0.005, 0.1)
    mid = norm_peak(highpass(crickets, 2500), -24.0) + norm_peak(creaks, -6.0)
    place(mid, norm_peak(crow, -5.0), 7.0, wrap=True); place(mid, norm_peak(crow[: int(SR * 0.85)], -7.0), 18.0, wrap=True)
    # Late: crickets gone, a distant dog that won't stop, a slow two-note mantel-clock tick
    air = norm_peak(highpass(highpass(loop_bed(85574, 2.0, L), 300), 300), -24.0)   # night air with far-off yaps
    bark = highpass(seg(792440, 0.0, 3.0, 0.002, 1.2), 200)                        # one distant bark + its echo
    dog = air.copy(); t = 0.8
    while t < L:                                   # groups of 1-3 barks every ~3 s: it won't stop
        for k in range(int(rng.integers(1, 4))):
            place(dog, pitch(bark, rng.uniform(-0.8, 0.8)) * db(-9 + rng.uniform(-2, 1)), t + k * 0.42, wrap=True)
        t += rng.uniform(2.6, 3.6)
    tick = seg(412751, 0.24, 0.36, 0.001, 0.05); tock = pitch(seg(412751, 1.82, 1.94, 0.001, 0.05), -4.0)
    late = dog.copy(); t = 0.0
    while t < L - 0.01:
        place(late, norm_peak(tick, -10.0), t, wrap=True); place(late, norm_peak(tock, -10.0), t + 0.6, wrap=True); t += 1.2
    # Dawn warning: a cockerel, badly out of tune, every 15 s
    crow2 = seg(200334, 5.34, 6.92, 0.01, 0.25)
    sour = bend(crow2, -0.6, -2.4)                      # sags flat as it goes
    sour = sour + 0.5 * bend(crow2, -0.2, -1.6)[: len(sour)]   # a second, disagreeing voice
    dawn = silence(15.0)
    place(dawn, norm_peak(sour, -2.0), 0.5)
    dawn += norm_peak(highpass(loop_bed(85574, 2.0, 15.0), 300), -30.0)   # thin night air, the dog given up
    return {"early": norm_peak(early, -2.0), "mid": norm_peak(mid, -2.0), "late": norm_peak(late, -2.0), "dawn": dawn}


if __name__ == "__main__":
    thud, groan, sting = crewmate_down()
    save("crewmate_down_thud.ogg", thud); save("crewmate_down_groan_loop.ogg", groan); save("crewmate_down_sting_ui.ogg", sting)
    squeal, hit, full = lid_crack()
    save("lid_pry_squeal.ogg", squeal); save("lid_crack_pop_clatter.ogg", hit); save("lid_crack_full.ogg", full)
    strokes, breathing = dig()
    for i, s in enumerate(strokes, 1): save(f"dig_stroke_{i}.ogg", s)
    save("dig_breathing_loop.ogg", breathing)
    demo_out = ".ballast/media/t47"; os.makedirs(demo_out, exist_ok=True)
    OUT, keep = demo_out, OUT
    save("demo_three_diggers.ogg", diggers_demo(strokes, breathing))
    OUT = keep
    for k, v in night_stages().items(): save(f"night_{k}_loop.ogg", v)
