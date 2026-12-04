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

All tier 3 sources are CC0 (no credit required). Built by `tools/audio/build_tier3.py`.

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Edit |
|---|---|---|---|---|---|
| `assets/audio/tier3/crewmate_down_thud.ogg` | Crewmate down (6), world | 1 s heavy sack-of-potatoes body fall on dirt | [504626](https://freesound.org/s/504626/) "BODY FALL - V HVY - DIRT", leonelmail | CC0 | 0.30–1.30 s, 40 Hz high-pass |
| `assets/audio/tier3/crewmate_down_groan_loop.ogg` | Crewmate down (6), world | 6.4 s loop: a 3.8 s long, deflating groan, then 2.6 s quiet, so it repeats softly | [500555](https://freesound.org/s/500555/) "vocal_groaning_male.wav", agaudiodesigns | CC0 | 1.06–4.88 s, long fades, -4 dB peak |
| `assets/audio/tier3/crewmate_down_sting_ui.ogg` | Crewmate down (6), UI | 1.4 s two-note descending organ sting, out of tune and flat | [84732](https://freesound.org/s/84732/) "Organ.wav", Blackie666 | CC0 | one organ note (D3) played twice: as recorded, then 3.45→3.9 semitones lower (a sagging minor third, flat); a second rank detuned against each note |
| `assets/audio/tier3/lid_pry_squeal.ogg` | Lid crack (7), prying | 2.9 s nails squealing out of old wood, rising | [438345](https://freesound.org/s/438345/) "G26-26-Crowbar Prying Squeaky Wood.wav", craigsmith; [624530](https://freesound.org/s/624530/) "pulling nails.mp3", John_Dagaz | CC0 / CC0 | 438345 0.24–1.96 s, then 624530 2.82–3.40 s (+1.5 st) and 0.18–0.76 s (+3 st); 300 Hz high-pass; level ramps up |
| `assets/audio/tier3/lid_crack_pop_clatter.ogg` | Lid crack (7), open | 2.7 s dry CRACK-POP, then the lid clattering aside | [183453](https://freesound.org/s/183453/) "Wood Crack 1", utsuru; [763598](https://freesound.org/s/763598/) "FOODMisc-Int_Champagne Bottle pop", Joshua_van_Zyl; [577455](https://freesound.org/s/577455/) "Wood Fall 2.wav", Manim8; [723568](https://freesound.org/s/723568/) "wood drop", CosmoX45 | CC0 ×4 | crack, cork pop 45 ms later, clatter from 0.30 s |
| `assets/audio/tier3/lid_crack_full.ogg` | Lid crack (7) | 5.8 s: squeal, then crack-pop-clatter (for auditioning) | as above | CC0 | the two above, 0.18 s apart |
| `assets/audio/tier3/dig_stroke_1.ogg` … `dig_stroke_3.ogg` | Dig noise (8) | three shovel strokes, 1.6–2.1 s each: bite into soil (with scrape), then earth thumped on the pile | [384362](https://freesound.org/s/384362/) and [384361](https://freesound.org/s/384361/) "Digging a Hole and Shovelling Soil/Dirt", Ali_6868; [353907](https://freesound.org/s/353907/) "Shovel_dirt.wav", dr19 | CC0 ×3 | 1: 384362 3.55–4.30 + throw 5.12–5.52; 2: 353907 0.12–1.45 + 384362 9.42–9.78; 3: 353907 4.85–5.75 + 384361 1.10–1.40; 50 Hz high-pass |
| `assets/audio/tier3/dig_breathing_loop.ogg` | Dig noise (8), breathing layer | 6 s seamless loop of heavy, slightly theatrical panting (15 breaths) | [386573](https://freesound.org/s/386573/) "heavy_breathing_1.wav", ShaneF91 | CC0 | 0.28 s on, 15 breath periods, tail crossfaded into head |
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

## Audition gym

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Credit | Edit |
|---|---|---|---|---|---|---|
| `assets/audio/gym/crew_talking_loop.ogg` | Crew talking (voice, outside the ranking): stand-in for proximity voice in `gyms/audio.html` only | 30.8 s seamless loop of a few friends chatting, no words standing out | [480727](https://freesound.org/s/480727/) "R08-41-Small Gathering of Friends.wav", craigsmith | CC0 | none required | first 1 s dropped; 100 Hz high-pass; last 1.5 s crossfaded into the start (no seam); -24 LUFS (`tools/audio/build_gym_voice.py`) |

Auditioned and not used (gym): 484510 (restaurant clatter behind the talk), 160494 (crowd, too busy).
