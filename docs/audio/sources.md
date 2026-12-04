# Audio sources and licences

Every sound file in `assets/audio/` is listed here, along with the library recordings it was made from.
Rules: free libraries only, **CC0 or CC-BY** only (no NC, no SA, no "personal use"). No AI voice unless its
licence is recorded here. CC-BY sources must be credited in the game's credits exactly as written in the
**Credit** column. The ranks and labels come from `docs/audio/priorities.md`.

Downloads are Freesound's high-quality previews (the licence covers the sound whatever its format).
Edits (cuts, fades, high-pass, level, loop assembly) are scripted in `tools/audio/build_tier*.py`, so every
file can be rebuilt from the listed sources.

## Credits (CC-BY)

None at the moment: every file in use is CC0 (#120 replaced the last CC-BY sources, klankbeeld's whistle and shout).

## Tier 1: the restless dead

All tier 1 sources are CC0 1.0 (no credit required), each licence checked on its Freesound page. Re-sourced in #119 to the tone rule in [priorities.md](priorities.md): real churchyard materials only (the old knocks-and-cough, yawn-groan and goose-honk clips are gone). The three are told apart by rhythm: stirring is sparse ticks, rising one long swell, hunting a steady limp pulse.
Built by `tools/audio/build_tier1.py` (sources download into `.audio-src/`); mono Ogg Vorbis, 44.1 kHz, each levelled to the loudness of the clip it replaced (stirring −23.7, rising −18.4, hunting −19.5 LUFS), peaks under −1 dBFS.

| Cue | Rank | File | Source URL | Author | Licence | Edits made |
|---|---|---|---|---|---|---|
| Coffin stirring (scratching) | 4 | assets/audio/tier1/coffin_stirring.ogg | https://freesound.org/s/830466/ | Wigglesworth | CC0 1.0 | "Clawing or Scratching at wood". Two scrapes (0.28–0.90 s and 3.38–3.68 s) pitched down 18–20 %, through the soil filter (low-pass 300 Hz ×2, low boost at 110 Hz). |
| Coffin stirring (fingernail) | 4 | assets/audio/tier1/coffin_stirring.ogg | https://freesound.org/s/521697/ | naturenotesuk | CC0 1.0 | "Fingernail scratching along a flat wood surface" (contact mic). One 0.45 s drag pitched down 22 %, through the soil filter. |
| Coffin stirring (knock) | 4 | assets/audio/tier1/coffin_stirring.ogg | https://freesound.org/s/104002/ | RutgerMuller | CC0 1.0 | "Wood_Knocks_Muffled_1". The single strongest knock (0.72–1.02 s) pitched down 15 %, through the soil filter, placed at 2.95 s after two scrapes and a long gap. 5.2 s clip with long silences; the game adds 1.8 s more between repeats. |
| Creature rising (coffin creak) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/s/218163/ | peridactyloptrix | CC0 1.0 | "Slow wooden creaks x5". The longest creak (8.0–11.2 s) pitched down 14 % and slowed 5 %, low-passed at 3.5 kHz, fading in over 0.6 s: the boards straining. |
| Creature rising (nails) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/s/624530/ | John_Dagaz | CC0 1.0 | "pulling nails". Four single nail pops pitched down 10 %, placed one by one (0.95, 1.45, 1.85, 2.35 s), each a little louder. |
| Creature rising (soil collapse) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/s/426174/ | NeoSpica | CC0 1.0 | "Soil Slide". 1.3 s of the slide, low-passed at 1.8 kHz with a low boost, +22 dB: the pit walls slumping in at 2.55 s. |
| Creature rising (wet layer) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/s/543775/ | walthamstow_walker | CC0 1.0 | "walking through thick wet mud". One squelch pitched down 20 %, low-passed at 1.5 kHz, under the collapse. |
| Creature rising (rattling exhale) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/s/813270/ | qubodup | CC0 1.0 | "Creature's Last Breath". The first 1.7 s pitched down 8 %: the low rattling exhale as it climbs out (from 3.05 s). |
| Creature rising (breath) | 3 | assets/audio/tier1/creature_rising.ogg | https://freesound.org/s/788055/ | Mediasaur | CC0 1.0 | "Masked_Breathing_Raspy_Loop". One breath pitched down 28 %, low-passed at 2.5 kHz, under the rattle. 4.8 s, one long swell. |
| Creature hunting (planted step) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/s/521587/ | Fission9 | CC0 1.0 | "Hiking Boot Footsteps on Grass". One step (3.03–3.33 s) pitched down 10 %, low-passed at 4 kHz: the planted foot, at 0.0 and 1.0 s. |
| Creature hunting (dragged foot) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/s/811939/ | DigPro120 | CC0 1.0 | "dragging feet in gravel". Two 0.5 s drags pitched down 10–14 %, faded in and out, straight after each step: the other foot through grass and gravel (long-short limp). |
| Creature hunting (ragged breath) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/s/788055/ | Mediasaur | CC0 1.0 | "Masked_Breathing_Raspy_Loop". An in- and an out-breath sped up 2–2.2× and pitched down 18–22 %, one pair per stride. |
| Creature hunting (wet rattle) | 1 | assets/audio/tier1/creature_hunting_loop.ogg | https://freesound.org/s/813270/ | qubodup | CC0 1.0 | "Creature's Last Breath". 0.35 s of the rattle, −14 dB, once per loop so the breath sounds wet. Seamless 2.0 s loop (two strides) cut from the steady state of three rendered loops, soft-limited. |

## Tier 2: the night watch

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Credit | Edit |
|---|---|---|---|---|---|---|
| `assets/audio/tier2/watchman_footsteps_loop.ogg` | Watchman approaching (5) | 4.8 s seamless loop: 6 slow, heavy boot steps on gravel (0.8 s apart, ~75 a minute), the lantern's iron bail creaking just after each step, four different creaks | [452629](https://freesound.org/s/452629/) "footsteps boots heavy gravel ext.wav", kyles (boots); [787709](https://freesound.org/s/787709/) "Squeaky Door Handle", RealSquink (iron creak) | CC0 / CC0 | none required | Six single crunches (from 0.28, 1.09, 1.91, 2.64, 3.45, 4.24 s) pitched down 8 % with a low boost; four creaks pitched down 20–28 %, band-passed 500 Hz–6 kHz, 11 dB under the steps; laid on a circular timeline so the tails wrap round (no seam); ±15 ms timing, small level variation; levelled to −26.6 LUFS (the old loop) |
| `assets/audio/tier2/watchman_lantern_hiss.ogg` | Watchman approaching (5), close layer | 4 s seamless loop: the faint hiss and flutter of the lantern's open flame; loops on him, heard only within 15 m | [390160](https://freesound.org/s/390160/) "Gas Stove 170427_1444.wav", megashroom (hiss); [649208](https://freesound.org/s/649208/) "Fireplace Flame", Ihaksi (flutter) | CC0 / CC0 | none required | 4.6 s of each, band-passed (1.2–5 kHz hiss, 0.7–7 kHz flutter), summed, the 0.6 s tail crossfaded over the start; −30 LUFS |
| `assets/audio/tier2/spotted_alarm.ogg` | Spotted alarm (2) | 4.4 s: the watchman's wooden rattle sprung hard (1.5 s, winding up to speed), a low, flat "Who's there?", then the rattle again (1.1 s) | [263887](https://freesound.org/s/263887/) "Football Clacker", JarredGibb (rattle); [260982](https://freesound.org/s/260982/) "Who_s_There.wav", iccleste (voice) | CC0 / CC0 | none required | Rattle 7.2–8.7 s and 9.0–10.1 s pitched down 10–14 % with a low boost; shout take 1 (see below); soft-limited, −11 LUFS |
| `assets/audio/tier2/spotted_rattle.ogg` | Spotted alarm (2), part | The first rattle burst alone (1.8 s). Also the sting in the spotted player's own ears | 263887 (as above) | CC0 | none required | As above, soft-limited, −15 LUFS |
| `assets/audio/tier2/spotted_shout.ogg` · `spotted_shout_2.ogg` · `spotted_shout_3.ogg` | Spotted alarm (2), parts | Three takes of a man's low "Who's there?" (median pitch ~119 Hz before the shift), so the game can vary it | 260982 (as above) | CC0 | none required | Takes at 0.38, 3.18 and 5.86 s; pitched down 10 %; band-passed 90 Hz–6.5 kHz; a short double slap echo (90 and 210 ms) off the church wall; soft-limited, −14.6 LUFS (the old shout) |

Built by `tools/audio/build_tier2.py` (#120: tone rule; no humming, whistle or breaking-voice "HEY!"). Earlier tier 2 sources, now retired: 556002 (Nox_Sound boots), 747524 (holstebroe squeaky swing), 693937 (tadiyan humming), 242537 and 368824 (klankbeeld whistle and shout, CC BY 4.0).
Also auditioned for #120: 344965 (a Spanish carnival noisemaker: too festive), 275731 ("Who's there?", CC BY 3.0: a fine low voice, but CC0 was available), 204360 / 653595 / 724854 (hand bells: a bell reads as church or school, not as the watch), 734665 (oil lamp lighting).

Auditioned and not used (for the record): 140577 and 505831 (gravel steps, faster pace than a patrol), 201949 (squeak
over loud park noise), 407308 (wooden door handle: reads as wood), 863800 and 368817 (humming), 654496 and 846254
(whistles: one short blast or traffic noise behind), 57204 (several men shouting), 273710, 184676 (shouts).

## Tier 3: survival feedback

All tier 3 sources are CC0 (no credit required). Ranks 6–8 are built by `tools/audio/build_tier3_crew.py` (#121: tense and quiet, no organ, cork pop, clatter or panting), the night beds (rank 9) by `tools/audio/build_tier3.py`.
Retired by #121: 500555 (agaudiodesigns groan), 84732 (Blackie666 organ), 624530 (in the old squeal), 183453, 763598, 577455, 723568 (crack, cork pop, clatter), 384362, 384361, 353907 (old strokes), 386573 (ShaneF91 panting).

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Edit |
|---|---|---|---|---|---|
| `assets/audio/tier3/crewmate_down_thud.ogg` | Crewmate down (6), world | 1 s: a body hitting the dirt hard, with a short choked breath knocked out of it | [504626](https://freesound.org/s/504626/) "BODY FALL - V HVY - DIRT", leonelmail; [344407](https://freesound.org/s/344407/) "Male Gasp 1.wav", jawbutch | CC0 / CC0 | fall 0.30–1.30 s, 40 Hz high-pass; gasp 0.12–0.57 s pitched down 14 %, band-passed 120 Hz–3.2 kHz, 6 dB under, 0.16 s after the impact; −24.2 LUFS |
| `assets/audio/tier3/crewmate_down_groan_loop.ogg` | Crewmate down (6), world | 6 s seamless loop of low, muffled, laboured breathing, as if face-down in the dirt | [683653](https://freesound.org/s/683653/) "Labored Male Breathing.wav", B.Harkins | CC0 | 8.0–15.0 s pitched down 12 %, low-passed at 1.4 kHz (muffled), 1 s tail crossfaded into the head; −24 LUFS |
| `assets/audio/tier3/crewmate_down_sting_ui.ogg` | Crewmate down (6), UI | 1.8 s: one low, muted bell tone dying away (replaces the organ two-note) | [170672](https://freesound.org/s/170672/) "Singing bowl, low and quiet", eliasheuninck | CC0 | 0–2.6 s pitched down a fifth (×0.67), low-passed at 900 Hz, the strike softened (40 ms rise), decaying over ~1.5 s; −17 LUFS |
| `assets/audio/tier3/lid_pry_squeal.ogg` | Lid crack (7), prying (loops while E is held) | 3.2 s slow, strained squeal of nails easing out of old wood | [438345](https://freesound.org/s/438345/) "G26-26-Crowbar Prying Squeaky Wood.wav", craigsmith | CC0 | 0.24–1.96 s pitched down 22 % and slowed to 75 %, band-passed 250 Hz–5 kHz; −25 LUFS |
| `assets/audio/tier3/lid_crack_thunk.ogg` | Lid crack (7), open | 2.1 s: a dull, heavy wooden thunk as the lid shifts free, and a puff of dust settling (replaces the cork pop and clatter) | [475294](https://freesound.org/s/475294/) "Wooden Box: Open / Close 2 (Compilation)", Sheyvan; [584891](https://freesound.org/s/584891/) "big log on dirt throwing.wav", KrystianPawlowski; [109746](https://freesound.org/s/109746/) "hit with dust fall.aiff", SoundCollectah | CC0 ×3 | box lid shutting (8.02 s) pitched down 38 %, low-passed at 2.5 kHz; log on dirt (3.88 s) pitched down 15 %, low-passed at 1.8 kHz, 6 dB under; the dust tail of 109746 (0.30–1.90 s) high-passed at 1.5 kHz, 14 dB under, from 0.18 s |
| `assets/audio/tier3/lid_crack_full.ogg` | Lid crack (7) | 5.5 s: squeal, then thunk (for auditioning) | as above | CC0 | the two above, 0.25 s apart; −22.5 LUFS |
| `assets/audio/tier3/dig_stroke_1.ogg` … `dig_stroke_3.ogg` | Dig noise (8) | three strokes, 1.75 s each, close and dry: the shovel bite, a short gritty scrape on stones, earth sliding off the blade | [503672](https://freesound.org/s/503672/) "Shovel in dirt", RavenWolfProds; [871629](https://freesound.org/s/871629/) "Digging in stoney dirt", innov8_Music; [210867](https://freesound.org/s/210867/) "Falling In Dirt.wav", FocusBay | CC0 ×3 | bites at 1.42 / 2.80 / 3.98 s of 503672, scrapes at 4.95 / 6.75 / 14.35 s of 871629 (7 dB under, from 0.32 s), falling earth from 210867 (9 dB under, from 0.62 s), each stroke at a slightly different pitch; −29 LUFS (3 dB under the old strokes) |
| `assets/audio/tier3/dig_breathing_loop.ogg` | Dig noise (8), breathing layer | 8 s seamless loop of restrained breaths through the nose, about one a second, held back (replaces the panting) | [251225](https://freesound.org/s/251225/) "nose-breathing.aif", Simsym23 | CC0 | 0.10–5.60 s pitched down 6 % and slowed to 62 %, band-passed 120 Hz–3.5 kHz, 0.6 s crossfade; −27 LUFS (3 dB under the old loop) |
| `assets/audio/tier3/night_early_loop.ogg` | Rising night (9), early | 24 s loop: crickets and a contented owl (two-hoot phrase, twice) | [522299](https://freesound.org/s/522299/) "Crickets At Night - Raw sound", Defelozedd94; [465697](https://freesound.org/s/465697/) "Owl Hoot", Breviceps | CC0 / CC0 | crickets from 30 s, crossfaded loop; owl at 4 s and 15.5 s |
| `assets/audio/tier3/night_mid_loop.ogg` | Rising night (9), mid | 24 s loop: crickets thinned to a high trickle, fussy creaking trees, a crow complaining | 522299 (as above); [726217](https://freesound.org/s/726217/) "Tree creaks", Sacha.Julien; [741366](https://freesound.org/s/741366/) "Hooded Crow: Cawing", Mish7913 | CC0 ×3 | crickets high-passed at 2.5 kHz and 12 dB down; creaks from 33.5 s; crow (3 caws) at 7 s, 2 caws at 18 s |
| `assets/audio/tier3/night_late_loop.ogg` | Rising night (9), late | 24 s loop: no crickets, a distant dog that won't stop barking, a slow two-note mantel-clock tick | [792440](https://freesound.org/s/792440/) "Thuir Distant dog bark", Sadiquecat; [85574](https://freesound.org/s/85574/) "Ext-amb_late-fall-night_Distant-Dog-going-bizerk", nmscher; [412751](https://freesound.org/s/412751/) "ticking of the clock 01.wav", blukotek | CC0 ×3 | barks in groups of 1–3 every ~3 s (±0.8 st), night air bed high-passed; tick + tock (tock 4 st lower) every 1.2 s |
| `assets/audio/tier3/night_dawn_loop.ogg` | Rising night (9), dawn warning | 15 s loop: one badly out-of-tune cockerel crow (so it repeats every 15 s) over thin night air | [200334](https://freesound.org/s/200334/) "Rooster crows", jsbarrett; 85574 (as above) | CC0 / CC0 | crow 5.34–6.92 s, pitch sagging 0.6→2.4 semitones flat, doubled by a second voice sagging differently |

Auditioned and not used: 730386, 588557 (groans), 808245, 257884, 578805 (organ), 420106 (nail), 501302 (crack),
882264, 575527 (cork), 596484 (planks), 767046 (breathing), 424871 (crickets), 745208 (owl over noise), 620759 (trees),
42139 (clock), 556913 (rooster).

## Tier 4: the churchyard night bed (rank 10)

The bed plays everywhere; the bell is at the tower (carry 80 m) and the horse at the wagon (carry 25 m).
Mastered under the Coffin stirring knock (headroom rule 1): the knock clip is -23.7 LUFS; wind and owls are
-38 LUFS (owls -36), 14 dB under it. All sources CC0, so nothing to credit.

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Credit | Edit |
|---|---|---|---|---|---|---|
| `assets/audio/tier4/wind_loop.ogg` | Night bed (10), all phases | 66.5 s stereo seamless loop: wind through trees, leaves rustling | [444921](https://freesound.org/s/444921/) "Wind through trees (loop)", NomadApe | CC0 | none required | 60 Hz high-pass; last 4 s crossfaded (equal power) into the first 4 s and the file starts where the fade ends, so it has no seam; -38 LUFS |
| `assets/audio/tier4/wind_thin_loop.ogg` | Night bed (10), late and dawn | The same loop thinned: body gone, leaves and the hiss over the stones left | 444921 (as above) | CC0 | none required | 350 Hz high-pass of `wind_loop`, -42 LUFS; loops the same way |
| `assets/audio/tier4/owl_hoot_1.ogg` … `owl_hoot_4.ogg` | Night bed (10), early and mid | Four single tawny owl calls (1.6–2.7 s), for sparse one-shots at long irregular gaps | [655380](https://freesound.org/s/655380/) "Tawny Owl", faxfaxfax (1, 2); [864872](https://freesound.org/s/864872/) "Tawny Owl in Molkom, Sweden - Cleaned", sound368 (3, 4) | CC0 / CC0 | none required | cuts at 0.00 s and 4.35 s (655380), 1.40 s and 6.00 s (864872); 200 Hz high-pass; 0.3 s fade out; -36 LUFS |
| `assets/audio/tier4/bell_toll.ogg` | Night bed (10), bell at the tower | 9.4 s: one deep, slightly cracked toll; the hum wobbles lazily as it dies | [73678](https://freesound.org/s/73678/) "TollBell.wav", daytripper | CC0 | none required | slowed to 0.84 (3 semitones deeper); a copy 0.7% flat, 9 dB down, beats against it (the crack); light soft-clip buzz on the strike; slow 1.6 Hz tremolo widening over the tail; -20 LUFS |
| `assets/audio/tier4/horse_snort_1.ogg`, `_2`, `_3` | Night bed (10), horse at the wagon | Three bored, blown snorts (0.8–2.5 s) | [538697](https://freesound.org/s/538697/) "horse snort.wav", bruno.auzet (1, 2); [397236](https://freesound.org/s/397236/) "Horse Snort.wav", black_trillium (3) | CC0 / CC0 | none required | cuts at 7.62 s and 4.88 s (538697), 0.15 s (397236); 80 Hz high-pass; -27 LUFS |
| `assets/audio/tier4/horse_hoof_shift.ogg` | Night bed (10), horse at the wagon | 4.3 s of a horse shifting its weight, hooves on hard ground | [479801](https://freesound.org/s/479801/) "R23-58-Horses Snorting and Walking.wav", craigsmith | CC0 | none required | 13.2–17.5 s of the take; 60 Hz high-pass, 6 kHz low-pass; -29 LUFS |
| `assets/audio/tier4/horse_harness_1.ogg`, `_2` | Night bed (10), horse at the wagon | Harness chain and buckle jingles (1.3 s, 0.8 s) | [486292](https://freesound.org/s/486292/) "R17-14-Jingling Metal.wav", craigsmith | CC0 | none required | cuts at 1.0 s and 3.2 s; 150 Hz high-pass; -31 LUFS |
| `assets/audio/tier4/horse_sigh.ogg` | Night bed (10), horse at the wagon | 2.1 s long, low, judgemental exhale | [389631](https://freesound.org/s/389631/) "Huff 2", _stubb | CC0 | none required | 0.2–1.7 s of the take, slowed to 0.7 (deeper, longer); 1 s fade; -27 LUFS |

Auditioned and not used (tier 4): 546759, 188288, 223640 (wind: too short, too quiet or no trees), 450214
(uncleaned 864872), 745208 (owl under heavy noise), 465697, 735744 (owl: busy calls), 219049 and 394657
(church clocks: several strikes, bright), 628978, 531429 (snorts: quiet or eating noises), 400703, 400702
(hooves and blows: farm hum behind), 475481 (harness: very quiet), 861234 (nicker: too short).

## The churchyard space: outdoor reverb (#123)

| File | Use | What it is | Source | Licence |
|---|---|---|---|---|
| none: made in code at startup (`web/churchyardSpace.js`, `makeImpulse`) | The one shared outdoor reverb every placed cue sends to (more near the church and the fence) | About 2 s of stereo noise decaying exponentially (−60 dB at 2 s), six sparse early reflections for the stone walls (11–71 ms), and the highs rolling off as it decays (7.5 kHz down to 0.7 kHz) | Synthesised in code (seeded, the same every load) | None needed: no third-party recording |

A real CC0 outdoor impulse response can replace it later: load it into an AudioBuffer and pass it to the space's ConvolverNode in place of `makeImpulse`.

## Old pass recordings (gym only, #123)

`assets/audio/cycle4/` holds the cycle 4 versions of the 14 files the audio gym plays that the cycle 5 re-sourcing (#119, #120, #121) replaced, restored from git (`67b91b0^`), so the gym's Old pass can play them flat and dry next to the New pass. Their sources and licences are the cycle 4 rows in this file's history (all CC0). Godot skips the folder (`.gdignore`).

## Audition gym

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Credit | Edit |
|---|---|---|---|---|---|---|
| `assets/audio/gym/crew_talking_loop.ogg` | Crew talking (voice, outside the ranking): stand-in for proximity voice in `gyms/audio.html` only | 30.8 s seamless loop of a few friends chatting, no words standing out | [480727](https://freesound.org/s/480727/) "R08-41-Small Gathering of Friends.wav", craigsmith | CC0 | none required | first 1 s dropped; 100 Hz high-pass; last 1.5 s crossfaded into the start (no seam); -24 LUFS (`tools/audio/build_gym_voice.py`) |

Auditioned and not used (gym): 484510 (restaurant clatter behind the talk), 160494 (crowd, too busy).
