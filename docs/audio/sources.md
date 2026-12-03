# Audio sources

Every shipped sound, where it came from and what was done to it. Only CC0 or CC-BY sources
(no NC, no Sampling+, no BBC Sound Effects). CC-BY rows need the author credited in the game's credits.
Tier 1 cues are rebuilt from these sources by `tools/audio/build_tier1.py` (Freesound HQ previews,
downloaded into `.audio-src/`, then cut, pitched, filtered and layered; mono Ogg Vorbis, 44.1 kHz).

| Cue | Rank | File | Source URL | Author | Licence | Edits made |
|---|---|---|---|---|---|---|
| Coffin stirring (knocks) | 4 | assets/audio/tier1/coffin_stirring.ogg | https://freesound.org/people/sukondi/sounds/553297/ | sukondi | CC0 1.0 | The three knocks cut apart and re-timed into an irregular "tok … tok-tok … tok?". Pitched down 20–26 % (the last knock only 5 %, softer, so it sounds like a question). Heavy low-pass at 320 Hz ×2 plus a low boost, so they sound like they come up through the soil. |
| Coffin stirring (cough) | 4 | assets/audio/tier1/coffin_stirring.ogg | https://freesound.org/people/FullMetalJedi/sounds/530127/ | FullMetalJedi | CC0 1.0 | First 0.95 s of hacking coughs, pitched down 14 %, low-passed at 520 Hz ×2 (muffled), placed after the knocks. |
| Creature rising (splinter crackle) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/people/viwright2112/sounds/630400/ | viwright2112 | CC0 1.0 | 0.58 s of splitting crackle as the lead-in, −6 dB. |
| Creature rising (lid crack) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/people/Sheyvan/sounds/567053/ | Sheyvan | CC0 1.0 | The single crack, pitched down 10 %, −5 dB. |
| Creature rising (wet layer) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/people/eqavox/sounds/683520/ | eqavox | CC0 1.0 | One squelch (2.42–2.82 s) pitched down 15 %, low-passed at 2.5 kHz, under the crack so the wood sounds wet. |
| Creature rising (groan) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/people/jyoung20/sounds/125419/ | jyoung20 | CC0 1.0 | Man's yawn pitched down 20 % and sped up 32 % (a bigger, theatrical old-man groan in ~1.5 s), low boost, short slap echo. |
| Creature rising (joint pop) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/people/akennedybrewer/sounds/389178/ | akennedybrewer | CC0 1.0 | Knuckle pop pitched down 15 %, at the end of the groan. |
| Creature hunting (wheeze) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/people/TheJaguar55/sounds/610950/ | TheJaguar55 | CC0 1.0 | Wheeze pitched up 12 % and sped up 65 % into a short in-breath, high-passed at 300 Hz, −9 dB: the "hhhee" before each honk. |
| Creature hunting (honk) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/people/jahjahjahjah/sounds/805297/ | jahjahjahjah | CC0 1.0 | One goose honk, pitched down 8 % and 14 % for the two honks in each loop, +12–13 dB: the "HONK" on every other step. |
| Creature hunting (boot step) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/people/Buck_Rogers/sounds/117956/ | Buck_Rogers | CC0 1.0 | Hobnail boot step, low-passed at 3 kHz, −8 dB: the shod foot. |
| Creature hunting (bare step) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/people/eqavox/sounds/683520/ | eqavox | CC0 1.0 | One squelch (2.44–2.78 s) pitched up 10 %, +4 dB: the bare, flappy foot. Steps are lopsided (0.62 s then 0.38 s). Seamless 2.0 s loop cut from the steady state of three rendered loops. |
