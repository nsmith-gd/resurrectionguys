#!/usr/bin/env python3
"""Build the three tier 1 creature cues (docs/audio/priorities.md ranks 4, 3, 1) from
CC0 Freesound sources (see docs/audio/sources.md). Needs ffmpeg and numpy.

    python3 tools/audio/build_tier1.py            # -> assets/audio/tier1/*.ogg

Sources are the public HQ previews of CC0 sounds, downloaded into .audio-src/ (gitignored).
Each layer is cut and treated with ffmpeg, then arranged sample-accurately with numpy.
"""
import os, subprocess, sys, urllib.request
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, ".audio-src")
OUT = os.path.join(ROOT, "assets", "audio", "tier1")

SOURCES = {  # freesound id -> HQ preview (CC0)
    553297: "https://cdn.freesound.org/previews/553/553297_12361046-hq.ogg",  # sukondi, knocking 3 times on wood
    530127: "https://cdn.freesound.org/previews/530/530127_6035865-hq.ogg",   # FullMetalJedi, hundred year old man's cough
    630400: "https://cdn.freesound.org/previews/630/630400_12591824-hq.ogg",  # viwright2112, wood splitting
    567053: "https://cdn.freesound.org/previews/567/567053_3248005-hq.ogg",   # Sheyvan, woodcrack
    683520: "https://cdn.freesound.org/previews/683/683520_6217756-hq.ogg",   # eqavox, feet squelch
    125419: "https://cdn.freesound.org/previews/125/125419_2268347-hq.ogg",   # jyoung20, man yawning
    389178: "https://cdn.freesound.org/previews/389/389178_7268131-hq.ogg",   # akennedybrewer, knuckle pop
    610950: "https://cdn.freesound.org/previews/610/610950_10943693-hq.ogg",  # TheJaguar55, wheeze
    805297: "https://cdn.freesound.org/previews/805/805297_17326459-hq.ogg",  # jahjahjahjah, goose honk
    117956: "https://cdn.freesound.org/previews/117/117956_680169-hq.ogg",    # Buck_Rogers, hobnail boot step
}


def fetch(sid):
    os.makedirs(SRC, exist_ok=True)
    path = os.path.join(SRC, "%d.ogg" % sid)
    if not os.path.exists(path):
        req = urllib.request.Request(SOURCES[sid], headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r, open(path, "wb") as f:
            f.write(r.read())
    return path


def layer(sid, start, dur, af="", gain_db=0.0, fade=0.01):
    """Cut [start, start+dur) of a source, run ffmpeg filter chain `af`, return mono float32."""
    chain = "atrim=%f:%f,asetpts=PTS-STARTPTS" % (start, start + dur)
    chain += ",afade=t=in:d=%f,areverse,afade=t=in:d=%f,areverse" % (fade, fade)
    if af:
        chain += "," + af
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", fetch(sid), "-af", chain, "-ac", "1", "-ar", str(SR),
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32) * (10 ** (gain_db / 20))


def pitch(f, tempo=1.0):
    """ffmpeg chain: shift pitch by factor f (and length by 1/f), then change tempo."""
    s = "asetrate=%d,aresample=%d" % (int(SR * f), SR)
    t = tempo
    while t > 2.0:
        s += ",atempo=2.0"; t /= 2.0
    while t < 0.5:
        s += ",atempo=0.5"; t /= 0.5
    if abs(t - 1.0) > 1e-3:
        s += ",atempo=%f" % t
    return s


def mix(length, parts):
    buf = np.zeros(int(length * SR), dtype=np.float32)
    for at, x in parts:
        i = int(at * SR)
        n = min(len(x), len(buf) - i)
        if n > 0:
            buf[i:i + n] += x[:n]
    return buf


def finish(x, name, peak_db=-1.0, fade_out=0.15):
    n = int(fade_out * SR)
    if n:
        x[-n:] *= np.linspace(1, 0, n)
    x = x * (10 ** (peak_db / 20) / (np.abs(x).max() + 1e-9))
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", "5", path], input=x.astype(np.float32).tobytes(), check=True)
    print("%-28s %.2f s" % (name, len(x) / SR))


# Under the soil: everything heard through a metre of earth = heavy low-pass, a bit of body.
SOIL = "lowpass=f=320,lowpass=f=320,bass=g=8:f=110"


def coffin_stirring():
    # "tok ... tok-tok ... tok?" then a muffled old-man cough. Polite, irregular, from below.
    k1 = layer(553297, 0.29, 0.20, pitch(0.78) + "," + SOIL)
    k2 = layer(553297, 0.48, 0.20, pitch(0.74) + "," + SOIL, -2)
    k3 = layer(553297, 0.67, 0.26, pitch(0.80) + "," + SOIL)
    k_q = layer(553297, 0.67, 0.26, pitch(0.95) + "," + SOIL, -5)       # the questioning one, higher and softer
    cough = layer(530127, 0.0, 0.95, pitch(0.86) + ",lowpass=f=520,lowpass=f=520,bass=g=6:f=150", 15)
    return mix(4.9, [(0.15, k1), (1.30, k2), (1.52, k3), (2.75, k_q), (3.55, cough)])


def creature_rising():
    # Wet-wood splinter -> big theatrical yawning groan (old man out of a low armchair) -> joint pop.
    crackle = layer(630400, 1.08, 0.58, "", -6)
    crack = layer(567053, 0.03, 0.70, pitch(0.9), -5)
    wet = layer(683520, 2.42, 0.40, pitch(0.85) + ",lowpass=f=2500", 2)
    yawn = layer(125419, 0.38, 2.50, pitch(0.80, tempo=1.32) + ",bass=g=5:f=140,aecho=0.8:0.6:45:0.25", 11)
    pop = layer(389178, 0.28, 0.30, pitch(0.85), -3)
    x = mix(2.5, [(0.0, crackle), (0.30, crack), (0.32, wet), (0.42, yawn), (2.12, pop)])
    return x


def creature_hunting():
    # Seamless 2 s loop: lopsided boot / bare-foot squelch steps (long-short), and a
    # "hhhee-HONK" on every other step. Rendered three times over; the middle loop is kept.
    boot = layer(117956, 0.0, 0.40, "lowpass=f=3000", -8)
    bare = layer(683520, 2.44, 0.34, pitch(1.1) + ",highpass=f=90", 4)
    wheeze = layer(610950, 0.07, 0.85, pitch(1.12, tempo=1.65) + ",highpass=f=300", -9)
    honk = layer(805297, 0.12, 0.40, pitch(0.92), 13)
    honk2 = layer(805297, 0.12, 0.40, pitch(0.86), 12)
    period = 2.0
    parts = []
    for k in range(3):
        t = k * period
        parts += [(t + 0.00, boot), (t + 0.62, bare), (t + 1.00, boot), (t + 1.62, bare),
                  (t + 0.10, wheeze), (t + 0.58, honk), (t + 1.10, wheeze), (t + 1.58, honk2)]
    full = mix(3 * period, parts)
    return full[int(period * SR):int(2 * period * SR)].copy()


if __name__ == "__main__":
    finish(coffin_stirring(), "coffin_stirring.ogg")
    finish(creature_rising(), "creature_rising.ogg")
    finish(creature_hunting(), "creature_hunting_loop.ogg", fade_out=0.0)
