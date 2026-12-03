# Audio sources and licences

Every sound file in `assets/audio/` is listed here, along with the library recordings it was made from.
Rules: free libraries only, **CC0 or CC-BY** only (no NC, no SA, no "personal use"). No AI voice unless its
licence is recorded here. CC-BY sources must be credited in the game's credits exactly as written in the
**Credit** column. The ranks and labels come from `docs/audio/priorities.md`.

Downloads are Freesound's high-quality previews (the licence covers the sound whatever its format).
Edits (cuts, fades, high-pass, level, loop assembly) are scripted in `tools/audio/build_tier*.py`, so every
file can be rebuilt from the listed sources.

## Credits (CC-BY)

- "police whistle old London.wav" by klankbeeld, https://freesound.org/s/242537/, CC BY 4.0. Cut and levelled.
- "man screaming HEY breaking voice.wav" by klankbeeld, https://freesound.org/s/368824/, CC BY 4.0. Cut and levelled.

## Tier 2: the night watch

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Credit | Edit |
|---|---|---|---|---|---|---|
| `assets/audio/tier2/watchman_footsteps_loop.ogg` | Watchman approaching (5) | 4.96 s seamless loop: 8 slow boot steps on gravel (~97 steps a minute), the lantern's iron handle squeaking just after each step, alternating swing directions | [556002](https://freesound.org/s/556002/) "Footsteps_Mountain_Boots_Gravel_Mono.wav", Nox_Sound (boots); [747524](https://freesound.org/s/747524/) "Squeaky swing", holstebroe (squeaks) | CC0 / CC0 | none required | 8 single steps and 2 squeaks cut out and laid on a circular timeline so the tails wrap round (no seam); squeaks high-passed at 600 Hz, 7 dB under the steps; ±12 ms timing, ±1.5 dB level variation; 60 Hz high-pass |
| `assets/audio/tier2/watchman_humming.ogg` | Watchman approaching (5), close layer | 5.6 s of a man humming tunelessly to himself; plays now and then over the loop (carry 15 m) | [693937](https://freesound.org/s/693937/) "man humming.wav", tadiyan | CC0 | none required | 1.8–7.4 s of the take, 90 Hz high-pass, fades |
| `assets/audio/tier2/spotted_alarm.ogg` | Spotted alarm (2) | 5.1 s: two long blasts on an old London police whistle (~2.1 kHz with a 6.8 kHz overtone), then a cracking "HEY!" bark | [242537](https://freesound.org/s/242537/) "police whistle old London.wav", klankbeeld; [368824](https://freesound.org/s/368824/) "man screaming HEY breaking voice.wav", klankbeeld | CC BY 4.0 / CC BY 4.0 | see Credits | blasts at 13.22 s (1.55 s) and 16.72 s (1.85 s), gap tightened to 0.28 s; bark 0.22 s after; both peak at -1 dBFS |
| `assets/audio/tier2/spotted_whistle.ogg` | Spotted alarm (2), part | The two whistle blasts alone, so the game can play the bark separately or vary it | 242537 (as above) | CC BY 4.0 | see Credits | as above |
| `assets/audio/tier2/spotted_shout.ogg` | Spotted alarm (2), part | The "HEY!" bark alone (0.86 s), voice breaking upward | 368824 (as above) | CC BY 4.0 | see Credits | 120 Hz high-pass, peak -1 dBFS |

Auditioned and not used (for the record): 140577 and 505831 (gravel steps, faster pace than a patrol), 201949 (squeak
over loud park noise), 407308 (wooden door handle: reads as wood), 863800 and 368817 (humming), 654496 and 846254
(whistles: one short blast or traffic noise behind), 57204 (several men shouting), 273710, 184676 (shouts).
