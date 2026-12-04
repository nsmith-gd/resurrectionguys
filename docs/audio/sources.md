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

## Tier 1: the restless dead

All tier 1 sources are CC0 1.0 (no credit required), each licence checked on its Freesound page.
Built by `tools/audio/build_tier1.py` (sources download into `.audio-src/`); mono Ogg Vorbis, 44.1 kHz, peak -1 dBFS.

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

## Tier 3: survival feedback

All tier 3 sources are CC0 (no credit required). Built by `tools/audio/build_tier3.py`.

| File | Cue (rank) | What it is | Source (Freesound id, title, author) | Licence | Edit |
|---|---|---|---|---|---|
| `assets/audio/tier3/crewmate_down_thud.ogg` | Crewmate down (6), world | 1 s heavy sack-of-potatoes body fall on dirt | [504626](https://freesound.org/s/504626/) "BODY FALL - V HVY - DIRT", leonelmail | CC0 | 0.30–1.30 s, 40 Hz high-pass |
| `assets/audio/tier3/crewmate_down_groan_loop.ogg` | Crewmate down (6), world | 6.4 s loop: a 3.8 s long, deflating groan, then 2.6 s quiet, so it repeats softly | [500555](https://freesound.org/s/500555/) "vocal_groaning_male.wav", agaudiodesigns | CC0 | 1.06–4.88 s, long fades, -4 dB peak |
| `assets/audio/tier3/crewmate_down_sting_ui.ogg` | Crewmate down (6), UI | 1.4 s two-note descending organ sting, out of tune and flat | [84732](https://freesound.org/s/84732/) "Organ.wav", Blackie666 | CC0 | one organ note (D3) played twice: as recorded, then 3.45→3.9 semitones lower (a sagging minor third, flat); a second rank detuned against each note |
| `assets/audio/tier3/lid_pry_squeal.ogg` | Lid crack (7), prying | 2.9 s nails squealing out of old wood, rising | [438345](https://freesound.org/s/438345/) "G26-26-Crowbar Prying Squeaky Wood.wav", craigsmith; [624530](https://freesound.org/s/624530/) "pulling nails.mp3", John_Dagaz | CC0 / CC0 | 438345 0.24–1.96 s, then 624530 2.82–3.40 s (+1.5 st) and 0.18–0.76 s (+3 st); 300 Hz high-pass; level ramps up |
| `assets/audio/tier3/lid_crack_pop_clatter.ogg` | Lid crack (7), open | 1.5 s dry CRACK-POP, then the lid landing with a heavy thud | [183453](https://freesound.org/s/183453/) "Wood Crack 1", utsuru; [763598](https://freesound.org/s/763598/) "FOODMisc-Int_Champagne Bottle pop", Joshua_van_Zyl; [504626](https://freesound.org/s/504626/) "BODY FALL - V HVY - DIRT", leonelmail | CC0 ×3 | crack, cork pop 45 ms later, thud (504626 0.30–1.30 s, 40 Hz high-pass, −5 dB) from 0.30 s. #107: the clatter (577455 "Wood Fall 2", 723568 "wood drop") was dropped; the board rang at a steady 184 Hz on each bounce and sounded like a voice saying "twenty-six" (`tools/audio/lid_thud_107.py`, checked by `tests/lid-sound.test.cjs`) |
| `assets/audio/tier3/lid_crack_full.ogg` | Lid crack (7) | 4.6 s: squeal, then crack-pop-thud (for auditioning) | as above | CC0 | the two above, 0.18 s apart |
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
