#!/usr/bin/env python3
"""Build the tier 2 (night watch) cues, docs/audio/priorities.md ranks 5 and 2, from CC0 Freesound sources
(see docs/audio/sources.md). Needs ffmpeg and numpy. Shares the cutting/levelling helpers of build_tier1.py.

    python3 tools/audio/build_tier2.py            # -> assets/audio/tier2/*.ogg

#120 re-source, to the tone rule "creepy in sound, absurd in sight":
  Watchman approaching (5): slow, heavy boots on gravel, the lantern's iron bail creaking on every swing
      (watchman_footsteps_loop.ogg, carries 35 m), and up close the faint hiss and flutter of the flame
      (watchman_lantern_hiss.ogg, a loop heard within 15 m). No humming.
  Spotted alarm (2): the watchman's wooden rattle sprung hard, a low, flat "Who's there?", and the rattle
      again (spotted_alarm.ogg). Parts for variation: spotted_rattle.ogg (also the sting for the player he
      saw) and three takes of the shout, spotted_shout.ogg / _2 / _3. No whistle, no breaking-voice "HEY!".
Sources are the public HQ previews, downloaded into .audio-src/ (gitignored).
"""
import os, sys
import numpy as np

sys.dont_write_bytecode = True

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_tier1 as t1
from build_tier1 import SR, layer, pitch, mix, finish

t1.OUT = os.path.join(t1.ROOT, "assets", "audio", "tier2")
t1.SOURCES.update({  # freesound id -> HQ preview (all CC0 1.0, checked on each sound's page)
    452629: "https://cdn.freesound.org/previews/452/452629_612689-hq.ogg",    # kyles, footsteps boots heavy gravel ext
    787709: "https://cdn.freesound.org/previews/787/787709_12262933-hq.ogg",  # RealSquink, squeaky door handle
    649208: "https://cdn.freesound.org/previews/649/649208_6014995-hq.ogg",   # Ihaksi, fireplace flame
    390160: "https://cdn.freesound.org/previews/390/390160_1830834-hq.ogg",   # megashroom, gas stove (hiss)
    263887: "https://cdn.freesound.org/previews/263/263887_4056007-hq.ogg",   # JarredGibb, football clacker (rattle)
    260982: "https://cdn.freesound.org/previews/260/260982_4858376-hq.ogg",   # iccleste, "Who's there?" x3
})


def circular(length, parts):
    """Mix onto a loop of `length` s; anything past the end wraps round to the start (no seam)."""
    n = int(length * SR)
    buf = np.zeros(n, dtype=np.float32)
    for at, x in parts:
        i0 = int(at * SR) % n
        idx = (np.arange(len(x)) + i0) % n
        np.add.at(buf, idx, x)
    return buf


def watchman_footsteps_loop():
    # Six slow, heavy steps (0.8 s apart, ~75 a minute: a man in no hurry, who owns the place) on gravel,
    # and the lantern's iron bail creaking just after each footfall as it swings, alternating directions.
    step = 0.80
    boots = [0.28, 1.09, 1.91, 2.64, 3.45, 4.24]         # onsets of single crunches in 452629
    steps = [layer(452629, t, 0.72, pitch(0.92) + ",highpass=f=50,bass=g=3:f=100", 0, fade=0.03) for t in boots]
    creaks = [layer(787709, s, d, pitch(p) + ",highpass=f=500,lowpass=f=6000", -11, fade=0.04)
              for s, d, p in ((0.36, 0.36, 0.80), (2.48, 0.32, 0.74), (4.95, 0.30, 0.78), (7.05, 0.30, 0.72))]
    rng = np.random.default_rng(120)
    parts = []
    for i in range(6):
        t = i * step + rng.uniform(-0.015, 0.015)
        parts.append((t, steps[i] * 10 ** (rng.uniform(-1.5, 1.0) / 20)))
        parts.append((t + 0.16 + rng.uniform(0, 0.04), creaks[i % 4] * 10 ** (rng.uniform(-1.5, 1.5) / 20)))
    return circular(6 * step, parts)


def watchman_lantern_hiss():
    # The flame up close: a soft, steady hiss (gas-stove hiss, low-passed to a whisper) with the flutter and
    # tick of an open flame (a fire, high-passed so only the flicker is left). A 4 s seamless loop.
    hiss = layer(390160, 4.0, 4.6, "highpass=f=1200,lowpass=f=5000", 6, fade=0.3)
    flut = layer(649208, 10.0, 4.6, "highpass=f=700,lowpass=f=7000", -4, fade=0.3)
    x = hiss + flut[:len(hiss)]
    return circular(4.0, [(0.0, x)])   # the 0.6 s tail crossfades over the start


def soft(x, drive=3.0):
    """Soft-limit the transients so the clip reaches its loudness without going over -1 dBFS."""
    x = x / (np.abs(x).max() + 1e-9)
    return np.tanh(drive * x).astype(np.float32)


def rattle(start, dur, p=0.9):
    # The watchman's rattle: a wooden football clacker swung hard, pitched down a little for weight.
    return layer(263887, start, dur, pitch(p) + ",highpass=f=120,bass=g=3:f=180", 0, fade=0.04)


def shout(take, p=0.9):
    # "Who's there?": an adult man's voice, low and flat, pitched down 10 %, a short slap off the church wall.
    start, dur = ((0.38, 0.78), (3.18, 0.68), (5.86, 0.80))[take]
    return layer(260982, start, dur, pitch(p) + ",highpass=f=90,lowpass=f=6500,aecho=0.8:0.5:90|210:0.25|0.12", 0,
                 fade=0.03)


if __name__ == "__main__":
    finish(watchman_footsteps_loop(), "watchman_footsteps_loop.ogg", -26.6, fade_out=0.0)
    finish(watchman_lantern_hiss(), "watchman_lantern_hiss.ogg", -30.0, fade_out=0.0)
    r1, r2 = soft(rattle(7.2, 1.5)), soft(rattle(9.0, 1.1, 0.86))
    finish(r1.copy(), "spotted_rattle.ogg", -12.0, fade_out=0.12)
    for i, name in enumerate(("spotted_shout.ogg", "spotted_shout_2.ogg", "spotted_shout_3.ogg")):
        finish(soft(shout(i), 2.0), name, -14.6, fade_out=0.08)
    s = soft(shout(0), 2.0)
    alarm = mix(1.5 + 0.12 + len(s) / SR + 0.2 + 1.1 + 0.3, [(0.0, r1), (1.62, s * 0.9), (1.62 + len(s) / SR + 0.2, r2)])
    finish(soft(alarm, 4.0), "spotted_alarm.ogg", -11.0, fade_out=0.2)
