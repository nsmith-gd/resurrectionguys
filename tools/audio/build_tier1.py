#!/usr/bin/env python3
"""Build the three tier 1 creature cues (docs/audio/priorities.md ranks 4, 3, 1) from
CC0 Freesound sources (see docs/audio/sources.md). Needs ffmpeg and numpy.

    python3 tools/audio/build_tier1.py            # -> assets/audio/tier1/*.ogg

#119 re-source, to the tone rule "creepy in sound, absurd in sight": real churchyard materials only.
  Coffin stirring (4): slow irregular fingernail scratching and one muffled knock on coffin wood, heard
                       through the soil, with long silences. Sparse ticks.
  Creature rising (3): a long strained creak of coffin wood, nails giving one by one, a wet soil
                       collapse, and a low rattling exhale. One long swell.
  Creature hunting (1): an uneven dragging gait (a planted step, then a foot dragged through grass and
                       gravel) under a ragged wet breath. A steady limp pulse; the game speeds it up
                       within 10 m.
Sources are the public HQ previews of CC0 sounds, downloaded into .audio-src/ (gitignored).
Each layer is cut and treated with ffmpeg, then arranged sample-accurately with numpy, and each file is
levelled to the loudness of the clip it replaces (so the mix and the night bed's headroom stay the same).
"""
import os, subprocess, sys, urllib.request
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, ".audio-src")
OUT = os.path.join(ROOT, "assets", "audio", "tier1")

SOURCES = {  # freesound id -> HQ preview (all CC0 1.0, checked on each sound's page)
    830466: "https://cdn.freesound.org/previews/830/830466_6775466-hq.ogg",   # Wigglesworth, clawing or scratching at wood
    521697: "https://cdn.freesound.org/previews/521/521697_7455632-hq.ogg",   # naturenotesuk, fingernail along flat wood (contact mic)
    104002: "https://cdn.freesound.org/previews/104/104002_179538-hq.ogg",    # RutgerMuller, wood knocks muffled
    218163: "https://cdn.freesound.org/previews/218/218163_2737063-hq.ogg",   # peridactyloptrix, slow wooden creaks x5
    624530: "https://cdn.freesound.org/previews/624/624530_12113581-hq.ogg",  # John_Dagaz, pulling nails
    426174: "https://cdn.freesound.org/previews/426/426174_7704891-hq.ogg",   # NeoSpica, soil slide
    543775: "https://cdn.freesound.org/previews/543/543775_12143735-hq.ogg",  # walthamstow_walker, walking through thick wet mud
    813270: "https://cdn.freesound.org/previews/813/813270_71257-hq.ogg",     # qubodup, creature's last breath
    788055: "https://cdn.freesound.org/previews/788/788055_10164671-hq.ogg",  # Mediasaur, masked breathing raspy loop
    811939: "https://cdn.freesound.org/previews/811/811939_7414526-hq.ogg",   # DigPro120, dragging feet in gravel
    521587: "https://cdn.freesound.org/previews/521/521587_9395330-hq.ogg",   # Fission9, hiking boot footsteps on grass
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


def lufs(x):
    """Integrated loudness (EBU R128) of a mono float buffer, via ffmpeg."""
    r = subprocess.run(["ffmpeg", "-nostats", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", "ebur128",
                        "-f", "null", "-"], input=x.astype(np.float32).tobytes(), capture_output=True)
    lines = [l for l in r.stderr.decode().splitlines() if l.strip().startswith("I:")]
    return float(lines[-1].split()[1])


def finish(x, name, target_lufs, peak_db=-1.0, fade_out=0.15):
    n = int(fade_out * SR)
    if n:
        x[-n:] *= np.linspace(1, 0, n)
    x = x * 10 ** ((target_lufs - lufs(x)) / 20)              # the loudness of the clip it replaces
    pk = np.abs(x).max() + 1e-9
    if pk > 10 ** (peak_db / 20):                              # never over -1 dBFS
        x = x * (10 ** (peak_db / 20) / pk)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libvorbis", "-q:a", "5", path], input=x.astype(np.float32).tobytes(), check=True)
    print("%-28s %.2f s  %.1f LUFS" % (name, len(x) / SR, lufs(x)))


# Under the soil: everything heard through a metre of earth = heavy low-pass, a bit of body.
SOIL = "lowpass=f=300,lowpass=f=300,bass=g=8:f=110"


def coffin_stirring():
    # Sparse ticks: two slow fingernail scrapes, a pause, one muffled knock, then long silence (the game
    # adds 1.8 s more before it repeats). Everything through the soil. No cough, no "polite" rhythm.
    scr1 = layer(830466, 0.28, 0.62, pitch(0.82) + "," + SOIL, 14, fade=0.08)
    scr2 = layer(521697, 1.10, 0.45, pitch(0.78) + "," + SOIL, 4, fade=0.10)
    scr3 = layer(830466, 3.38, 0.30, pitch(0.80) + "," + SOIL, 12, fade=0.06)
    knock = layer(104002, 0.72, 0.30, pitch(0.85) + "," + SOIL, 6)
    return mix(5.2, [(0.10, scr1), (1.55, scr2), (2.95, knock), (3.70, scr3)])


def creature_rising():
    # One long swell: the coffin wood strains (a slow creak building), nails give one by one, the soil
    # walls slump wet into the pit, and a low rattling exhale as it climbs out.
    creak = layer(218163, 8.0, 3.2, pitch(0.86, tempo=0.95) + ",lowpass=f=3500,bass=g=4:f=120", 6, fade=0.6)
    nails = [layer(624530, t, d, pitch(0.9) + ",lowpass=f=6000", g) for t, d, g in
             [(2.80, 0.26, -6), (3.22, 0.26, -4), (3.78, 0.24, -3), (6.27, 0.26, -1)]]
    slump = layer(426174, 2.0, 1.3, "lowpass=f=1800,bass=g=6:f=150", 22, fade=0.15)
    mud = layer(543775, 6.0, 0.6, pitch(0.8) + ",lowpass=f=1500", 8, fade=0.08)
    rattle = layer(813270, 0.05, 1.7, pitch(0.92) + ",highpass=f=60", 0, fade=0.12)
    breath = layer(788055, 2.60, 1.5, pitch(0.72) + ",lowpass=f=2500", 14, fade=0.2)
    return mix(4.8, [(0.0, creak), (0.95, nails[0]), (1.45, nails[1]), (1.85, nails[2]), (2.35, nails[3]),
                     (2.55, slump), (2.65, mud), (3.05, rattle), (3.05, breath)])


def creature_hunting():
    # Seamless 2 s loop, two limping strides: a planted step on the grass, then the other foot dragged
    # through grass and gravel (long-short), under a ragged, wet breath: in on the step, out on the drag.
    # Rendered three times over; the middle loop is kept.
    step = layer(521587, 3.03, 0.30, pitch(0.9) + ",lowpass=f=4000", 9)
    drag = layer(811939, 2.40, 0.50, pitch(0.9) + ",lowpass=f=5000", -4, fade=0.15)
    drag2 = layer(811939, 4.60, 0.50, pitch(0.86) + ",lowpass=f=5000", -4, fade=0.15)
    br_in = layer(788055, 1.00, 0.75, pitch(0.82, tempo=2.2) + ",lowpass=f=3000", 4, fade=0.08)
    br_out = layer(788055, 2.90, 0.75, pitch(0.78, tempo=2.0) + ",lowpass=f=2800", 4, fade=0.10)
    wet = layer(813270, 0.10, 0.35, pitch(1.1) + ",highpass=f=90", -14, fade=0.05)
    period = 2.0
    parts = []
    for k in range(3):
        t = k * period
        # long-short: step (0.00) + drag (0.28-0.78), quiet, step (1.00) + drag (1.28-1.78), quiet.
        parts += [(t + 0.00, step), (t + 0.28, drag), (t + 1.00, step), (t + 1.28, drag2),
                  (t + 0.05, br_in), (t + 0.45, br_out), (t + 1.05, br_in), (t + 1.45, br_out), (t + 0.50, wet)]
    full = mix(3 * period, parts)
    loop = full[int(period * SR):int(2 * period * SR)].copy()
    loop /= np.abs(loop).max() + 1e-9
    return np.tanh(3.0 * loop)  # soft-limit the step transients so the loop sits at the old loudness


if __name__ == "__main__":
    finish(coffin_stirring(), "coffin_stirring.ogg", -23.7)
    finish(creature_rising(), "creature_rising.ogg", -18.4)
    finish(creature_hunting(), "creature_hunting_loop.ogg", -19.5, fade_out=0.0)
