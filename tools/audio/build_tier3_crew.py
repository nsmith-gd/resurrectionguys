#!/usr/bin/env python3
"""Build the tier 3 crew-noise cues, docs/audio/priorities.md ranks 6, 7 and 8, from CC0 Freesound sources
(see docs/audio/sources.md). Needs ffmpeg and numpy. Shares the cutting/levelling helpers of build_tier1.py.
(The rising-night beds, rank 9, are still built by build_tier3.py.)

    python3 tools/audio/build_tier3_crew.py       # -> assets/audio/tier3/{dig_*,lid_*,crewmate_down_*}.ogg

#121 re-source, to the tone rule: tense and quiet, every sound one that makes you want to be quieter.
  Dig noise (8): close, dry shovel bites with a gritty scrape and earth falling off the blade, lower than
      before (dig_stroke_1..3.ogg); restrained breaths through the nose (dig_breathing_loop.ogg), not panting.
  Lid crack (7): a slow nail squeal while prying (lid_pry_squeal.ogg, loops), then a dull, heavy wooden thunk
      as the lid shifts and a puff of settling dust (lid_crack_thunk.ogg); both in one: lid_crack_full.ogg.
      No cork pop, no bouncy clatter.
  Crewmate down (6): a body falling onto dirt with a short choked breath (crewmate_down_thud.ogg), a low,
      muffled, pained breath on loop (crewmate_down_groan_loop.ogg), and for the whole crew one low, muted
      bell tone (crewmate_down_sting_ui.ogg), not the flat organ two-note.
Sources are the public HQ previews, downloaded into .audio-src/ (gitignored).
"""
import os, sys
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_tier1 as t1
from build_tier1 import SR, layer, pitch, mix, finish

t1.OUT = os.path.join(t1.ROOT, "assets", "audio", "tier3")
t1.SOURCES.update({  # freesound id -> HQ preview (all CC0 1.0, checked on each sound's page)
    503672: "https://cdn.freesound.org/previews/503/503672_9619518-hq.ogg",    # RavenWolfProds, shovel in dirt
    871629: "https://cdn.freesound.org/previews/871/871629_14978258-hq.ogg",   # innov8_Music, digging in stoney dirt
    210867: "https://cdn.freesound.org/previews/210/210867_1901640-hq.ogg",    # FocusBay, falling in dirt
    251225: "https://cdn.freesound.org/previews/251/251225_3168623-hq.ogg",    # Simsym23, nose breathing
    438345: "https://cdn.freesound.org/previews/438/438345_2524442-hq.ogg",    # craigsmith, G26-26 crowbar prying squeaky wood
    475294: "https://cdn.freesound.org/previews/475/475294_3248005-hq.ogg",    # Sheyvan, wooden box open/close
    584891: "https://cdn.freesound.org/previews/584/584891_13194852-hq.ogg",   # KrystianPawlowski, big log on dirt
    109746: "https://cdn.freesound.org/previews/109/109746_1868848-hq.ogg",    # SoundCollectah, hit with dust fall
    504626: "https://cdn.freesound.org/previews/504/504626_4437257-hq.ogg",    # leonelmail, body fall, very heavy, dirt
    344407: "https://cdn.freesound.org/previews/344/344407_4986214-hq.ogg",    # jawbutch, male gasp 1
    683653: "https://cdn.freesound.org/previews/683/683653_14665352-hq.ogg",   # B.Harkins, labored male breathing
    170672: "https://cdn.freesound.org/previews/170/170672_1407-hq.ogg",       # eliasheuninck, singing bowl, low and quiet
})


def loop(x, length, xfade):
    """Seamless loop of `length` s from a clip of length+xfade s: the tail crossfades into the head."""
    n, m = int(length * SR), int(xfade * SR)
    out = x[:n].copy()
    w = np.linspace(0, 1, m)
    out[:m] = x[:m] * np.sqrt(w) + x[n:n + m] * np.sqrt(1 - w)
    return out


# ---- Rank 8: dig noise ------------------------------------------------------------------------------
def dig_strokes():
    # (bite in 503672, scrape in 871629, falling earth in 210867, pitch): each stroke is the blade going in,
    # a short gritty scrape on stones, and the earth sliding off onto the pile. Close, dry, no room.
    spec = [(1.42, 4.95, 0.70, 0.96), (2.80, 6.75, 0.40, 1.0), (3.98, 14.35, 0.85, 0.92)]
    out = []
    for bite_t, scr_t, fall_t, p in spec:
        bite = layer(503672, bite_t, 0.55, pitch(p) + ",highpass=f=60,lowpass=f=7000", 0, fade=0.01)
        scr = layer(871629, scr_t, 0.35, pitch(p) + ",highpass=f=200,lowpass=f=6000", -7, fade=0.03)
        fall = layer(210867, fall_t, 1.0, pitch(0.9) + ",highpass=f=80,lowpass=f=5000", -9, fade=0.12)
        out.append(mix(1.75, [(0.0, bite), (0.32, scr), (0.62, fall)]))
    return out


def dig_breathing():
    # Restrained breaths through the nose, slowed to about one a second: held back, not panting. An 8 s loop.
    x = layer(251225, 0.10, 5.5, pitch(0.94, tempo=0.62) + ",highpass=f=120,lowpass=f=3500", 0, fade=0.05)
    return loop(x, 8.0, 0.6)


# ---- Rank 7: lid crack ------------------------------------------------------------------------------
def lid():
    # The squeal: a crowbar easing nails out of old wood, slowed and pitched down so it's long and strained.
    squeal = layer(438345, 0.24, 1.72, pitch(0.78, tempo=0.75) + ",highpass=f=250,lowpass=f=5000", 0, fade=0.06)
    # The thunk: a heavy wooden box lid dropping shut, pitched way down (a coffin lid is big), under the dull
    # weight of a log landing on dirt; then a puff of dust settling.
    box = layer(475294, 8.02, 0.45, pitch(0.62) + ",lowpass=f=2500", 0, fade=0.06)
    log = layer(584891, 3.88, 0.50, pitch(0.85) + ",lowpass=f=1800", -6, fade=0.08)
    dust = layer(109746, 0.30, 1.6, "highpass=f=1500,lowpass=f=7000", -14, fade=0.4)
    thunk = mix(2.1, [(0.0, box), (0.02, log), (0.18, dust)])
    full = mix(len(squeal) / SR + 0.25 + 2.1, [(0.0, squeal), (len(squeal) / SR + 0.25, thunk)])
    return squeal, thunk, full


# ---- Rank 6: crewmate down --------------------------------------------------------------------------
def crewmate_down():
    fall = layer(504626, 0.30, 1.0, "highpass=f=40", 0, fade=0.2)                         # heavy body onto dirt
    choke = layer(344407, 0.12, 0.45, pitch(0.86) + ",highpass=f=120,lowpass=f=3200", -6, fade=0.06)
    thud = mix(1.0, [(0.0, fall), (0.16, choke)])
    # Pained breathing, low and muffled (as if face-down in the dirt), looping every 6 s.
    pain = loop(layer(683653, 8.0, 7.0, pitch(0.88) + ",highpass=f=80,lowpass=f=1400", 0, fade=0.05), 6.0, 1.0)
    # One low, muted bell tone for the whole crew: a singing bowl, pitched down a fifth, the strike softened,
    # dying away in about a second and a half.
    bowl = layer(170672, 0.0, 2.6, pitch(0.67) + ",lowpass=f=900,highpass=f=60", 0, fade=0.02)
    env = np.exp(-np.arange(len(bowl)) / SR * 1.6) * np.minimum(1, np.arange(len(bowl)) / (0.04 * SR))
    sting = (bowl * env).astype(np.float32)[:int(1.8 * SR)]
    return thud, pain, sting


if __name__ == "__main__":
    # Levels: dig 3 dB under the old strokes and breathing; the rest at the loudness of the clip it replaces.
    for i, s in enumerate(dig_strokes(), 1):
        finish(s, "dig_stroke_%d.ogg" % i, -29.0, fade_out=0.1)
    finish(dig_breathing(), "dig_breathing_loop.ogg", -27.0, fade_out=0.0)
    squeal, thunk, full = lid()
    finish(squeal, "lid_pry_squeal.ogg", -25.0, fade_out=0.06)
    finish(thunk, "lid_crack_thunk.ogg", -23.8, fade_out=0.3)
    finish(full, "lid_crack_full.ogg", -22.5, fade_out=0.3)
    thud, pain, sting = crewmate_down()
    finish(thud, "crewmate_down_thud.ogg", -24.2, fade_out=0.15)
    finish(pain, "crewmate_down_groan_loop.ogg", -24.0, fade_out=0.0)
    finish(sting, "crewmate_down_sting_ui.ogg", -17.0, fade_out=0.3)
