# Audio priorities: the threats of a churchyard night

Status: L0 Greybox. Where each cue plays in the build: open plain `index.html` (the churchyard; see **In the build** at the end). This is the ranked list of what the player must be able to hear
over everything else on a night in the churchyard, and which decision each sound
drives. It is a design contract for the mix, not a sound list: if two cues fight,
the higher rank wins.

## Tone rule

**Creepy in sound, absurd in sight.** Every cue is a real material from the churchyard (soil, coffin wood,
nails, lantern iron, gravel, stone, breath). No comic animal sounds, novelty props, cartoon vocals or detuned
gags. Humour comes from what the player sees, not what they hear.

Every ranked entry says what it is **made of** (the physical source in the world) and what it **tells you**
(the game state the sound encodes, so a player can read the night by ear).
Where a **What the player hears** line still describes an older, comic clip (a smug owl, an
out-of-tune cockerel), that clip is being re-sourced to this rule (the restless dead, ranks 1, 3 and 4, and the
night watch, ranks 2 and 5, and the crew noise, ranks 6, 7 and 8, are done). The **Made of** line is the target sound,
and the File column changes to the new clip when it lands.

## Entry format

Every entry uses exactly these fields, in this order. No field may be left blank;
write "none" if something genuinely does not apply.

| Field | What goes here |
|---|---|
| **Rank** | Mix priority, 1 = most important. Unique across the whole doc. |
| **Cue** | Short name used in conversation and in the build. |
| **What the player hears** | The sound itself, in plain words, plus its signature (what makes it unmistakable). |
| **Made of** | The physical source in the churchyard: which real materials make the sound, and where they are (e.g. fingernails and knuckles on coffin wood under 1–2 m of soil). |
| **Tells you** | The game state the sound encodes: what changes in the sound as the situation changes (closer, faster, which way, how many). |
| **Decision it drives** | The one thing the player should do when they hear it. |
| **World or UI** | World-positioned (comes from a place in the churchyard) or UI (heard flat, not from anywhere). |
| **Where** | The real place in the build it comes from: a named grave (the boss's grave), the watchman's patrol route, the wagon at the gate, or a moving thing (the chaser, a downed crewman). |
| **Night phase** | When it can play: early / mid / late / dawn. |
| **Carry distance** | How far away a player can still pick it out, in metres. |
| **Ducks / ducked by** | What it pushes down in the mix while it plays, and what pushes it down. |
| **File** | The sound file(s) in `assets/audio/` for this cue, linked. Sources and licences for each file are in [sources.md](sources.md). |

Tiers group ranks by threat type. Tier 1 is the restless dead; tier 2 is the night watch; tier 3 is survival feedback (the noise the crew makes and how the night is going); tier 4 is the churchyard ambience everything else sits on.
Ranks are numbered across the whole doc, so tiers interleave: see **Ranking rules** at the end.

## Rank at a glance

| Rank | Cue | Tier | Carry | Overlaps voice | Hear it in the build |
|---|---|---|---|---|---|
| 1 | Creature hunting | 1 | 30 m | **Yes** | Crack the boss's grave's lid (the wheel lands on Chaser on this link); the creature trots at you 2 s later |
| 2 | Spotted alarm | 2 | 60 m | Rule only (see Proximity voice) | Stand on the watchman's path in front of the gate until his lantern cone (9 m) finds you; key 2 with the M table open |
| 3 | Creature rising | 1 | 40 m | no | Dig the boss's grave out and hold E on the coffin; key 1 with the M table open |
| 4 | Coffin stirring | 1 | 8 m | **Yes** | Dig the boss's grave past 50%; key 4 with the M table open |
| 5 | Watchman approaching | 2 | 35 m | **Yes** | Stand on the patrol path at the north-east corner; always on |
| 6 | Crewmate down | 3 | 50 m (+ UI for the whole crew) | no | Press 3 with the M table open, or let the creature catch you |
| 7 | Lid crack | 3 | 30 m | no | Dig the marked grave out and hold E on the coffin (plain Play) |
| 8 | Dig noise | 3 | 20 m (players), more for the watch with more diggers | **Yes** | Click at the marked grave to spin the dig wheel (plain Play) |
| 9 | Rising night | 3 | UI / ambient, everywhere | no | In the Play page: one phase per N graves opened (#122) |
| 10 | Churchyard night bed | 4 | bed everywhere; bell 80 m, horse 25 m | ducks under voice | Always on from the first click (plain Play); horse at the wagon, bell from the tower |

"Overlaps voice" means the crew will often be talking over this cue, or the cue and talking
compete for the same listener. See **Proximity voice** below the tiers.

"Hear it in the build" is the short version; **[In the build](#in-the-build)** at the end has the exact
link for each cue, what to do once you're there, and its button in the audio gym.

---

## Tier 1: the restless dead

The three stages of a coffin that "isn't finished" must sound completely different
from each other so a player knows, without looking, which stage they are in:
**scratching under the soil → straining creak and popping nails → limping, wet-breathed gait.**

### Rank 1: Creature hunting

| Field | Value |
|---|---|
| **Rank** | 1 |
| **Cue** | Creature hunting |
| **What the player hears** | A limping gait coming through the grass: one foot planted, the other dragged scraping through grass and gravel, long-short, long-short, under a ragged wet breath that drags in on the step and rattles out on the drag. It quickens as it closes on its target. Signature: the steady limp pulse (step-scrape ... step-scrape); nothing else in the churchyard keeps that uneven rhythm. |
| **Made of** | An uneven dragging gait: one bare foot planted, the other dragged through wet grass and the gravel of the path, and a ragged, wet breath through a throat full of grave soil. |
| **Tells you** | How close it is and how fast it's closing: the breath gets louder and wetter as it nears, and the limp-pulse quickens inside 10 m. Steady pulse = it's on someone; the pulse fading = it's lost interest and is trudging back to its grave. |
| **Decision it drives** | Run. If a mate is down or slow, grab them and drag them toward the wagon. |
| **World or UI** | World-positioned, on the creature. |
| **Where** | On the chaser. In the build it climbs out of the boss's grave (13.5 m north of the gate) and comes straight for the nearest player, so it usually crosses the open ground between the grave and the wagon at the gate. Speeds up within 10 m. |
| **Night phase** | Mid, late (not early: nothing rises in the first minutes; not at dawn: the dead go back down). |
| **Carry distance** | 30 m (heard well before it reaches you; louder and faster within 10 m). |
| **Ducks / ducked by** | Ducks digging, shovel, cart wheels, ambient wind and all lower-rank cues by about half. Ducked by nothing. |
| **File** | [`creature_hunting_loop.ogg`](../../assets/audio/tier1/creature_hunting_loop.ogg) (loop) |

### Rank 3: Creature rising

| Field | Value |
|---|---|
| **Rank** | 3 |
| **Cue** | Creature rising |
| **What the player hears** | One long swell, about 5 seconds: the coffin boards creak under pressure, longer and louder, the nails give one by one (pop ... pop .. pop . pop), the soil walls slump wet into the pit, and a low rattling exhale as it climbs out. Signature: the rising creak with nails popping out of it; it is one event, not a loop. |
| **Made of** | Coffin wood under pressure: a long strained creak of the boards, the nails giving one by one, a wet collapse of the soil walls into the pit, and a low rattling exhale from the thing climbing out. |
| **Tells you** | This coffin held something and it is out now, at this grave. The creak and the nails are the time you have to get clear of the pit: it starts hunting 2 s after the lid comes off, as the rattling exhale begins. |
| **Decision it drives** | Drop the shovel and scatter, away from the open grave. Do not stand in the pit. |
| **World or UI** | World-positioned, at the cracked coffin. |
| **Where** | At the coffin of the grave whose lid just came off and held a creature. In the build: the boss's grave, the marked grave with the orange post 13.5 m north of the gate (restless by default; `?calm` makes it a plain body grave). |
| **Night phase** | Mid, late. |
| **Carry distance** | 40 m (the whole crew should hear it from anywhere in a corner of the churchyard, so the ones away from the grave know to keep clear). |
| **Ducks / ducked by** | Ducks digging, shovel, cart wheels, ambient and Coffin stirring by about half for its 2 seconds. Ducked by Creature hunting and Spotted alarm. |
| **File** | [`creature_rising.ogg`](../../assets/audio/tier1/creature_rising.ogg) |

### Rank 4: Coffin stirring

| Field | Value |
|---|---|
| **Rank** | 4 |
| **Cue** | Coffin stirring |
| **What the player hears** | From under your feet, through the soil: slow, irregular scratching on wood, a pause, one dull knock, then a long silence before it starts again. Gets clearer the deeper the dig. Signature: sparse, dull ticks coming up from below; it is the only cue that comes up through the ground. |
| **Made of** | Fingernails and knuckles on coffin wood, under 1–2 m of soil: slow, irregular scratching and a single muffled knock, dulled by the earth between it and you. |
| **Tells you** | This grave is restless, and how close you are to waking it: the scratching gets faster and clearer as the dig progress rises. Silence after it = you've stopped digging; it doesn't stop on its own. |
| **Decision it drives** | Stop digging. Skip this grave, or decide as a crew to press on and crack it anyway. |
| **World or UI** | World-positioned, from underground at the coffin. |
| **Where** | Under a creature grave once its dig is past halfway, from the coffin 1.45 m down. In the build: the boss's grave (the marked grave with the orange post, 13.5 m north of the gate) unless `?calm` is on. Stops when the lid comes off. (Faint knocking while reading a grave, before digging, is not in yet.) |
| **Night phase** | Early, mid, late (not dawn). |
| **Carry distance** | 8 m (only the diggers and whoever stands at the graveside hear it; the digger has to tell the crew). |
| **Ducks / ducked by** | Ducks ambient wind slightly so the knocks read. Ducked by Creature hunting, Spotted alarm and Creature rising. Not ducked by Watchman approaching (one comes up through the ground, the other from along the path, so both stay readable). Never ducked by digging: the shovel sound ducks itself under the knocks when both play. |
| **File** | [`coffin_stirring.ogg`](../../assets/audio/tier1/coffin_stirring.ogg) |

---

## Tier 2: the night watch

The watchman is a man with a lantern, a wooden rattle and a strong sense of grievance. He is
heard long before he is seen, and when he sees you, everyone knows.
The two watch cues must not be mistaken for the dead: **the watch is metal and gravel
and a human voice; the dead are wood, soil and wheezing.**

### Rank 2: Spotted alarm

| Field | Value |
|---|---|
| **Rank** | 2 |
| **Cue** | Spotted alarm |
| **What the player hears** | The hard wooden clatter of the watchman's rattle sprung all at once, a man's low, flat "Who's there?" across the stones, then the rattle again. No whistle, no comic bark: it sounds like the night has turned on you. Signature: the rattle; it is the only fast, dry, wooden clatter in the churchyard. |
| **Made of** | The watchman's wooden rattle (a ratchet clapper whirled on its handle, the 1820s watch's alarm), and his own voice, low and flat, off the church wall. |
| **Tells you** | You've been seen, and where from: it comes from the watchman's position, so everyone knows which way to run. The rattle in your own ears tells the spotted player it's them. |
| **Decision it drives** | Run, you're about to go down. Get out of the light now; drop what you're dragging if you have to. |
| **World or UI** | World-positioned, on the watchman, so everyone can tell which way to run from. A short burst of the rattle, unpositioned, for the player who was spotted, so they know it's them. |
| **Where** | On the watchman, wherever he is on his patrol route when a player steps into his lantern cone (9 m ahead of him); the rattle sting is only in the spotted player's ears. The route's south leg runs 6 m in front of the wagon gate, so most catches happen between the graves and the wagon. |
| **Night phase** | Mid, late, dawn (the watch wakes after the first graves; at dawn he is at his most alert). |
| **Carry distance** | 60 m (the whole churchyard: every player hears it wherever they are). |
| **Ducks / ducked by** | Ducks everything except Creature hunting, by about half, for its 4 seconds: digging, shovel, cart, ambient, Creature rising, Coffin stirring, Watchman approaching. Ducked by Creature hunting only. |
| **File** | [`spotted_alarm.ogg`](../../assets/audio/tier2/spotted_alarm.ogg) (rattle + shout + rattle); parts for variation: [`spotted_rattle.ogg`](../../assets/audio/tier2/spotted_rattle.ogg) (also the spotted player's sting) · [`spotted_shout.ogg`](../../assets/audio/tier2/spotted_shout.ogg) · [`spotted_shout_2.ogg`](../../assets/audio/tier2/spotted_shout_2.ogg) · [`spotted_shout_3.ogg`](../../assets/audio/tier2/spotted_shout_3.ogg) |

### Rank 5: Watchman approaching

| Field | Value |
|---|---|
| **Rank** | 5 |
| **Cue** | Watchman approaching |
| **What the player hears** | Slow, heavy boots crunching on gravel, the lantern's iron bail creaking on every swing, and close in, the faint hiss and flutter of its flame. Signature: the crunch-creak pair on a slow walking rhythm, steady and unhurried, plainly a man, never wheezy. |
| **Made of** | His boots on the gravel path, and the lantern's iron bail creaking in its hinge on every swing. Close in, the lantern's open flame hissing and fluttering in its glass. |
| **Tells you** | His distance and his facing: the footsteps grow as he nears, and the lantern creak is louder on the side he's facing, so you hear which way the light points. Hearing the flame hiss = he's within 15 m; stop talking. |
| **Decision it drives** | Kill your light, hide the cart, lie down and play dead among the bodies until he's passed. |
| **World or UI** | World-positioned, on the watchman as he walks. |
| **Where** | On the watchman as he walks his patrol route: a loop round the churchyard, east along the path 6 m in front of the wagon gate, north up the east fence, west behind the back row of graves, south down the west fence (about a minute a round). The flame hiss only within 15 m of him. |
| **Night phase** | Mid, late, dawn. |
| **Carry distance** | 35 m: footsteps and creak carry about three times further than his lantern cone (about 12 m), so players always hear him before he can see them. The flame hiss carries only 15 m, so hearing it means he's close. |
| **Ducks / ducked by** | Ducks ambient wind slightly so the footsteps read. Ducked by Creature hunting, Spotted alarm and Creature rising. Does not duck Coffin stirring and is not ducked by it. |
| **File** | [`watchman_footsteps_loop.ogg`](../../assets/audio/tier2/watchman_footsteps_loop.ogg) (loop) · close layer (loop) [`watchman_lantern_hiss.ogg`](../../assets/audio/tier2/watchman_lantern_hiss.ogg) |

---

## Tier 3: survival feedback

Tier 1 and 2 are things that happen *to* the crew. Tier 3 is the crew hearing itself:
the noise they make, a mate in trouble, and how late it's getting. These sounds are
also what the dead and the watch "hear", so each one states who else is listening and
from how far. Hearing radii below are for the game, not the mix: inside the radius,
the watchman turns toward the sound or a restless occupant may stir.

### Rank 6: Crewmate down

Covers: Man down.

| Field | Value |
|---|---|
| **Rank** | 6 |
| **Cue** | Crewmate down |
| **What the player hears** | In the world: a body hitting the dirt hard with a short, choked breath knocked out of it, then a low, muffled, pained breathing that goes on while they lie there, face-down. In everyone's ears: one low, muted bell tone dying away, so the whole crew knows someone is down even across the churchyard. Signature: the low bell; no other cue uses it. |
| **Made of** | A body dropping onto turf and soil, the breath knocked out of him, his own laboured breathing into the dirt while he lies there, and for the whole crew one muted bell note, like a struck bowl or a distant handbell held still. |
| **Tells you** | A mate is down and where: the fall and the pained breathing come from his body, so you can find him in the dark; it keeps repeating until he's dragged to the wagon or gets up. |
| **Decision it drives** | Go and get them: drag the downed mate to the wagon to bring them back. |
| **World or UI** | Both: world-positioned thud and repeating groan at the downed player (so you can find them in the dark), plus a UI bell tone heard by every crew member. |
| **Where** | At the downed crewman's body, wherever they went down: in the build usually by the boss's grave (the chaser catches you there), on the watchman's patrol route, or on the way to the wagon at the gate. The bell tone is flat for everyone. |
| **Night phase** | Early, mid, late, dawn. |
| **Carry distance** | Fall and pained breathing 50 m (findable from anywhere in the churchyard; louder as you close in). The UI sting has no distance: everyone hears it. Hearing radius for others: none (a downed player draws no extra attention; the dead and the watch are already busy). |
| **Ducks / ducked by** | Ducks dig noise, rising night and ambient for the 2 seconds of the bell tone. Ducked by Creature hunting, Spotted alarm and Creature rising. The pained breathing is never fully pushed down, so the downed player can always be found. |
| **File** | [`crewmate_down_thud.ogg`](../../assets/audio/tier3/crewmate_down_thud.ogg) · [`crewmate_down_groan_loop.ogg`](../../assets/audio/tier3/crewmate_down_groan_loop.ogg) · [`crewmate_down_sting_ui.ogg`](../../assets/audio/tier3/crewmate_down_sting_ui.ogg) (UI sting) |

### Rank 7: Lid crack

Covers: Crack the lid.

| Field | Value |
|---|---|
| **Rank** | 7 |
| **Cue** | Lid crack |
| **What the player hears** | While prying: a slow, strained squeal of nails easing out of old wood, rising as the pry goes on. Then a dull, heavy wooden thunk as the lid shifts free, and a puff of dust settling. Signature: the long squeal, then the one heavy thunk; dry and dead, where Creature rising is wet and straining. On a restless coffin, Creature rising follows straight after. |
| **Made of** | Nails squealing out of old coffin wood under a crowbar, the heavy lid shifting and dropping back onto its own edge, and grave dust settling off it. |
| **Tells you** | How close the lid is to coming off: the squeal rises as the pry goes on, so the crew knows when to get ready. The thunk = it's open, and the dead and the watch nearby have heard it. |
| **Decision it drives** | Is everyone ready before we open it? Get the cart close, get mates clear of the pit, decide who runs if it wakes. |
| **World or UI** | World-positioned, at the coffin. |
| **Where** | The grave being opened: in the build, the boss's grave first. |
| **Night phase** | Early, mid, late, dawn. |
| **Carry distance** | 30 m for players. Who else hears it: **the dead**: always wakes a stirring occupant in this coffin, and has a 1 in 3 chance to start stirring in any restless grave within 6 m; **the watch**: hears it from 25 m and turns toward it. |
| **Ducks / ducked by** | Ducks dig noise and ambient briefly on the thunk. Ducked by Creature hunting, Spotted alarm and Creature rising (which plays on top if the occupant wakes). |
| **File** | [`lid_pry_squeal.ogg`](../../assets/audio/tier3/lid_pry_squeal.ogg) · [`lid_crack_thunk.ogg`](../../assets/audio/tier3/lid_crack_thunk.ogg) · both in one: [`lid_crack_full.ogg`](../../assets/audio/tier3/lid_crack_full.ogg) |

### Rank 8: Dig noise

| Field | Value |
|---|---|
| **Rank** | 8 |
| **Cue** | Dig noise |
| **What the player hears** | Each digger, close and dry: the shovel bite into soil, a short gritty scrape on stones, and the earth sliding off the blade, kept low. Under it, restrained breaths through the nose that get heavier the longer they dig, held back, never panting. Each digger has a slightly different rhythm, so two or three diggers fall out of step and plainly sound like more noise. Signature: the bite-scrape-fall of each stroke; more shovels plainly sounds like more noise. |
| **Made of** | A spade biting into wet soil, the blade scraping stone, earth thrown onto the spoil heap, and the digger's breathing through the nose, held back. |
| **Tells you** | How many are digging and how loud the crew is being: one source per digger, out of step with each other, so more diggers plainly sounds like more noise for the watch and the dead to hear. Breathing building up = that digger has been at it a long while. |
| **Decision it drives** | How many of us dig at once? More diggers is faster but louder. |
| **World or UI** | World-positioned, at the grave, one source per digger. |
| **Where** | The grave being dug: in the build, the boss's grave first, then any of the churchyard's graves. |
| **Night phase** | Early, mid, late, dawn. |
| **Carry distance** | 20 m for players. Who else hears it: **the watch**: 15 m for one digger, +8 m for each extra digger (2 = 23 m, 3 = 31 m, cap 40 m); **the dead**: 8 m for one digger, +4 m per extra digger; a restless occupant within that radius may start stirring. |
| **Ducks / ducked by** | Ducks nothing. Ducked by every cue ranked above it. Ducks itself under Coffin stirring so the knocks always read. |
| **File** | [`dig_stroke_1.ogg`](../../assets/audio/tier3/dig_stroke_1.ogg) · [`dig_stroke_2.ogg`](../../assets/audio/tier3/dig_stroke_2.ogg) · [`dig_stroke_3.ogg`](../../assets/audio/tier3/dig_stroke_3.ogg) · [`dig_breathing_loop.ogg`](../../assets/audio/tier3/dig_breathing_loop.ogg) |

### Rank 9: Rising night

Covers: The rising night.

| Field | Value |
|---|---|
| **Rank** | 9 |
| **Cue** | Rising night |
| **What the player hears** | A low ambient layer that steps up in clear stages, each step a noticeable change, not a slow creep; lonely and late, never comic (#122). **Early**: sparse crickets and a distant tawny owl. **Mid**: the crickets thin out to one, the wind picks up through the yews. **Late**: the crickets stop; wind, a far-off dog barking once or twice, the creak of the lychgate. **Dawn warning**: distant first birds and a far cockerel, in tune, mixed as the threat it is. In the Play page the night moves on one stage every N graves opened (N in the M readout; `?phaseEvery=N`). Signature: the crickets going, then the cockerel; you can tell the stage with your eyes closed. |
| **Made of** | The churchyard itself, a little emptier each stage: crickets, wind in the yews, a distant dog, the lychgate on its hinges, and at dawn the first birds and a cockerel from a farm beyond the wall. |
| **Tells you** | How late it is and how much attention you've drawn: each stage change is a clear step, and each grave opened pushes it further within its stage. The cockerel = the last minute before dawn. |
| **Decision it drives** | Press on or bank the cart? A step up is the cue for the crew argument. |
| **World or UI** | UI / ambient: heard everywhere, not from a place. |
| **Where** | Everywhere in the churchyard. |
| **Night phase** | Early, mid, late, dawn (one stage each). |
| **Carry distance** | Everywhere (no distance). Who else hears it: no one; it is for the crew only. |
| **Ducks / ducked by** | Ducks nothing. Ducked by every cue ranked above it. The stage change itself plays at full level for 2 seconds so it's never missed. |
| **File** | [`night_early_loop.ogg`](../../assets/audio/tier3/night_early_loop.ogg) · [`night_mid_loop.ogg`](../../assets/audio/tier3/night_mid_loop.ogg) · [`night_late_loop.ogg`](../../assets/audio/tier3/night_late_loop.ogg) · [`night_dawn_loop.ogg`](../../assets/audio/tier3/night_dawn_loop.ogg) |

---

## Tier 4: churchyard ambience

The bed is what the churchyard sounds like when nothing is happening. Its job is to
make the place feel like a cold, slightly ridiculous 1820s night, and to get out of
the way of everything above it. It carries no threat; two parts of it are landmarks.

### Rank 10: Churchyard night bed

| Field | Value |
|---|---|
| **Rank** | 10 |
| **Cue** | Churchyard night bed |
| **What the player hears** | **The bed** (not from anywhere): a soft, gusty wind through yew trees and over headstones, with leaves skittering now and then, and a distant owl hooting at long, irregular gaps. **Church bell** (world-positioned): one deep, clean strike from the tower (#122: no crack, no buzz). **Wagon horse** (world-positioned): the horse at the wagon, quiet: a hoof shift and a harness clink now and then (#122: no snorts, no sigh). Signature: wind + owl is "nothing is happening"; the bell and the horse are the only sounds that tell you where things are. |
| **Made of** | Wind through the yews and over the headstones, dry leaves, a distant owl, the church bell in the tower, and the wagon horse's breath, hooves and harness at the gate. |
| **Tells you** | Nothing is happening, and where you are: the bell marks the church to the north, the horse marks the wagon at the gate. The bed thins with each grave opened (fewer owls, then only a thin wind), so a quiet churchyard means a late, watchful one. |
| **Decision it drives** | None by itself: it's the quiet that makes every other cue stand out. The bell and horse help with where am I: the bell marks the church and how far through the night it is; the horse marks the wagon in the dark, so the crew can haul toward it by ear. |
| **World or UI** | Wind and owl: the bed, heard everywhere, not from a place. Church bell: world-positioned at the church tower. Wagon horse: world-positioned at the wagon. |
| **Where** | Bed: the whole churchyard. Bell: the church tower, beyond the north fence. Horse: the wagon in the gate (south fence). |
| **Night phase** | Early, mid, late, dawn. The bell tolls the hour (and once at each phase change); the horse is there all night. |
| **Carry distance** | Bed: everywhere. Church bell: 80 m (the whole churchyard and beyond). Wagon horse: 25 m (you hear it as you get near the wagon, not from the far graves). Hearing radius for the dead and the watch: none; the night itself draws no attention. |
| **Ducks / ducked by** | Ducks nothing. Ducked by everything in tiers 1-3 (see the headroom rules below). |
| **File** | wind [`wind_loop.ogg`](../../assets/audio/tier4/wind_loop.ogg) · [`wind_thin_loop.ogg`](../../assets/audio/tier4/wind_thin_loop.ogg) · owl [`owl_hoot_1.ogg`](../../assets/audio/tier4/owl_hoot_1.ogg) · [`owl_hoot_2.ogg`](../../assets/audio/tier4/owl_hoot_2.ogg) · [`owl_hoot_3.ogg`](../../assets/audio/tier4/owl_hoot_3.ogg) · [`owl_hoot_4.ogg`](../../assets/audio/tier4/owl_hoot_4.ogg) · bell [`bell_toll.ogg`](../../assets/audio/tier4/bell_toll.ogg) · horse [`horse_hoof_shift.ogg`](../../assets/audio/tier4/horse_hoof_shift.ogg) · [`horse_harness_1.ogg`](../../assets/audio/tier4/horse_harness_1.ogg) · [`horse_harness_2.ogg`](../../assets/audio/tier4/horse_harness_2.ogg) · lychgate [`lychgate_creak.ogg`](../../assets/audio/tier4/lychgate_creak.ogg) (#122) |

### Headroom rules for the bed

1. **Always below tiers 1-3.** At its normal level the bed is quieter than the quietest tier 1-3 cue at the edge of its carry distance. If a player can hear a cue at all, the bed never covers it. The coffin stirring knock (8 m, the quietest threat) is the yardstick.
2. **Ducks hard under tiers 1 and 2.** While Creature hunting, Spotted alarm, Creature rising, Coffin stirring (for players within its 8 m) or Watchman approaching is playing, the whole bed drops to about a quarter of its level, bell and horse included. It comes back over about 2 seconds after the cue ends, so the threat leaves a silence behind it.
3. **Ducks gently under tier 3.** Under Crewmate down, Lid crack and Dig noise the bed drops to about half. Rising night is designed to sit alongside it and doesn't duck it.
4. **Thins out as the night gets later.** Early: full bed, wind and owl and all. Mid: the owl hoots less often. Late: the owl is gone and the wind drops to a thin whistle, so the churchyard sounds emptier and the crew's own noise sounds louder. Dawn: almost just the horse and the odd gust. The bell stays at full strength all night.
5. **The horse is never silenced.** The horse is ducked like the rest of the bed, but never fully silenced, so a crew hauling the cart can still find the wagon by ear during a chase.

---

## Proximity voice: where talking meets the list

**Design note only.** Nothing here is built yet: ticket #15 builds the voice system later.
This section fixes how voice sits against the ranked list so that ticket has a rule to build to.

Voice is not a ranked cue. It is the crew themselves, and it plays two roles at once:

1. **A channel for the crew.** You hear a mate by distance, from where they stand. Normal
   talk is clear to about 15 m and fades out by 25 m; a shout carries 40 m. Past that you're
   on your own, so a crew that splits up across the churchyard stops being able to argue
   about "one more grave".
2. **Noise the graveyard hears, the same as dig noise.** Talking is treated exactly like
   rank 8, Dig noise: it has a hearing radius for the watch and for the dead, and inside it
   the watchman turns toward you or a restless occupant may start stirring.
   **The watch** hears normal talk from 10 m and a shout from 25 m. **The dead** hear normal
   talk from 4 m and a shout from 10 m. Whispering (talking quietly) is heard by neither.
   Several people talking at once count like several diggers: +4 m to the watch's radius
   for each extra voice, cap 40 m. Talking and digging don't add together; the larger
   radius wins.

### The one rule: voice vs the alarm and the hunt

**Voice is never ducked. The bed always is.**

- Nothing in the list pushes voice down: not the Spotted alarm (rank 2), not Creature
  hunting (rank 1), not anything else. "RUN, IT'S BEHIND YOU" has to get through at the
  exact moment the loudest cues are playing, and in a co-op game the crew shouting is the
  best threat warning there is.
- Voice does not duck the alarm or the hunt either. Both stay at full level alongside it:
  the alarm's rattle is a dry, fast clatter and the hunt is rhythmic, so both read through
  talking without help.
- Voice ducks only the Churchyard night bed (rank 10), by the same amount as tier 3 cues
  (to about half), so talk always sits clearly above the wind.
- Everything else stays exactly where the ranking puts it; voice simply sits on top,
  outside the ranking.

### Entries that overlap with voice

| Rank | Cue | Where they meet | What happens |
|---|---|---|---|
| 1 | Creature hunting | The crew yells warnings while it chases someone. | Both at full level. Shouting during the hunt is safe as far as the dead go (it is already coming), but a shout still carries 25 m to the watch. |
| 4 | Coffin stirring | The knocks are quiet (8 m) and the digger has to tell the crew; talking at the graveside can cover them. | Voice is not ducked, so the knocks can be talked over: that is the price of chatting at the pit. It's also the trap: normal talk within 4 m of a restless coffin can set it stirring, so a crew that wants to listen keeps its voice down. |
| 5 | Watchman approaching | The crew hears his boots and must hush, because his hearing radius for talk (10 m, 25 m shouting) is close to his lantern cone (12 m). | Hearing his lantern hiss (15 m) means stop talking now. Voice is not ducked under his footsteps, so a crew that keeps chatting can miss them. |
| 8 | Dig noise | Diggers talk while they dig; both are crew noise that the watch and the dead hear. | Same hearing rules for both, larger radius wins. Neither ducks the other. |

Rank 2, Spotted alarm, doesn't get a row because it doesn't share a listener problem
with voice: the rule above covers it (neither ducks the other). The other entries
(ranks 3, 6, 7, 9) are short one-off events or UI, and the ranking handles them on its own.

---

## Credits

Every file above is CC0 or CC-BY from free libraries. Which recording each file was made from, its licence, and the exact credit
line the game's credits must carry for the CC-BY ones are in **[sources.md](sources.md)** (credits list at the top).
The placed cues can be heard in the night plot scene: open `index.html?audio`, click, and walk around (keys 1–3 trigger rising, alarm and down).

---

## Ranking rules

- Higher rank always wins the mix when cues overlap. Lower-rank cues are pushed down, never cut, so the player still knows they're there.
- Tier 1 ranks run hunting > rising > stirring: the closer a threat is to catching someone, the louder it is in the mix.
- **Creature vs watch, when both are live:** the dead outrank the watch only when they are actually coming for you. Creature hunting (rank 1) beats everything, including the Spotted alarm, because being caught by the dead is the faster way to go down and the alarm's message ("run") is the same anyway. The Spotted alarm (rank 2) beats every other creature cue: if the watch has seen you, that matters more than a lid splitting or a knock underground. A watchman merely walking past (rank 5) sits below all three creature cues: he is a slow, avoidable threat, and the crew must never miss the dead because of his footsteps.
- **Tier 3 sits below all of tiers 1 and 2.** Feedback about the crew never hides a threat. Inside tier 3, a mate going down beats everything, then the lid, then digging, then the night layer.
- **Tier 4 sits below everything.** The night bed never covers a cue from tiers 1-3; see its headroom rules.
- **Voice sits outside the ranking.** It is never ducked; it ducks only the night bed. See **Proximity voice**.
- In one line: **hunting > spotted > rising > stirring > approaching > crewmate down > lid crack > dig noise > rising night > night bed.**

---

## Which sound wins: moments across one 10-minute night

The night runs **early** (0:00–3:00), **mid** (3:00–6:00), **late** (6:00–9:00) and
**dawn** (9:00–10:00). Each row lists every ranked cue playing at that moment, then the
winner and runner-up. There are no special cases: **the winner is the lowest rank number
playing, and the runner-up is the next lowest.** To check a row, cover the last two columns,
read the ranks in the "Playing" column and pick the two smallest numbers.

Rising night (9) and the night bed (10) are on all night, so they're in every row.
Voice isn't in the table: it sits outside the ranking (see **Proximity voice**).

| Time | Moment | Playing (rank) | Winner | Runner-up |
|---|---|---|---|---|
| 0:30 | Walking in early; nothing dug yet, only the churchyard. | Rising night, early stage (9) · Night bed (10) | **9** Rising night | 10 Night bed |
| 1:30 | One player digs the first grave alone. | Dig noise (8) · Rising night (9) · Night bed (10) | **8** Dig noise | 9 Rising night |
| 2:30 | Halfway down, the coffin starts knocking. | Coffin stirring (4) · Dig noise (8) · Rising night (9) · Night bed (10) | **4** Coffin stirring | 8 Dig noise |
| 4:00 | Three dig one grave while the watchman walks the path toward them. | Watchman approaching (5) · Dig noise ×3 (8) · Rising night (9) · Night bed (10) | **5** Watchman approaching | 8 Dig noise |
| 4:45 | One crew pries a lid while two mates dig the next grave. Nothing wakes. | Lid crack (7) · Dig noise (8) · Rising night (9) · Night bed (10) | **7** Lid crack | 8 Dig noise |
| 5:30 | The lid cracks, a creature rises, and the watchman is in range on the path. | Creature rising (3) · Watchman approaching (5) · Lid crack (7) · Rising night (9) · Night bed (10) | **3** Creature rising | 5 Watchman approaching |
| 6:15 | The watchman spots the crew as the creature is still climbing out. | Spotted alarm (2) · Creature rising (3) · Rising night, late stage (9) · Night bed (10) | **2** Spotted alarm | 3 Creature rising |
| 7:00 | The creature hunts the crew and a mate goes down. | Creature hunting (1) · Crewmate down (6) · Rising night (9) · Night bed (10) | **1** Creature hunting | 6 Crewmate down |
| 7:30 | Still hunted, and the watch spots the crew dragging the downed mate. | Creature hunting (1) · Spotted alarm (2) · Crewmate down (6) · Rising night (9) · Night bed (10) | **1** Creature hunting | 2 Spotted alarm |
| 8:15 | Late, high attention: a mate falls into an open grave as the watchman walks past. | Watchman approaching (5) · Crewmate down (6) · Rising night (9) · Night bed (10) | **5** Watchman approaching | 6 Crewmate down |
| 9:20 | The dawn warning: cockerel crowing while the crew hauls the cart to the wagon. | Rising night, dawn stage (9) · Night bed with the wagon horse (10) | **9** Rising night | 10 Night bed |

## In the build

Every ranked cue, the link that puts you where it plays in the Play page (`index.html`), what to do
once you are there, and the button that plays it on its own in the audio gym (`gyms/audio.html`).
Since #93 plain `index.html` plays every cue in one mix, with no flags: one night bed, one set of ducking
rules, and one **Audio debug (M)** table (key M or the button at top right) ranking everything playing.
Sound is on by default and starts on the first click; the audio line under the controls says whether it is
running and how many files loaded. The boss's grave (the marked grave, 13.5 m north of the gate) is restless
by default and holds a creature; `?calm` makes it a plain body grave. Until the real watchman and creature
reach the Play page they are greybox stand-ins (web/game/threats.js): a grey post with an orange lantern that
walks the patrol loop with his lantern cone drawn on the ground, and a green post that climbs out of the opened
coffin and chases you at 3 m/s; caught, you are down for 8 s. While the M table is open, keys 1 / 2 / 3 / 4 are
debug triggers (lid off / spotted / go down / dig past halfway). `?nowatch` leaves the watchman out.
`&dig=fast` makes the dig wheel's spin much shorter. Digging is the roulette dig wheel (#96): click once at the grave
and it digs while it spins; where it lands is what's in the coffin (`&wheel=chaser` and the other outcomes force it). The same list, with each cue's sound
file and licence, is on the shelf as one card per cue (`.ballast/media/t94/`). Checked by
`tests/cue-links.test.cjs`, which opens every link, does what the table says and checks the cue plays.

| Rank | Cue | Build link | Hear it in the build | Audio gym |
|---|---|---|---|---|
| 1 | Creature hunting | `index.html?dig=fast&wheel=chaser&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | At the boss's grave (the wheel lands on Chaser on this link), dig it out (click once to spin the dig wheel; ?wheel=chaser on this link makes it land on Chaser), and the moment the wheel stops the creature (green post) bursts out of the grave and trots at you carrying the loop; no need to touch the lid. | `gyms/audio.html?rank=1` · button **1 · Creature hunting** |
| 2 | Spotted alarm | `index.html?pos=-4,6&yaw=1.5708&pitch=0` | The link puts you on the watchman's path in front of the gate, facing him. Wait where you are: he walks east toward you and springs his rattle once you are in his lantern cone (9 m, drawn on the ground). With the M table open, key 2 fires it at once. | `gyms/audio.html?rank=2` · button **2 · Spotted alarm** |
| 3 | Creature rising | `index.html?dig=fast&wheel=chaser&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | At the boss's grave (the wheel lands on Chaser on this link), dig it out (click once to spin the dig wheel; ?wheel=chaser on this link makes it land on Chaser), and it plays the moment the wheel stops, as the creature bursts out (#108), before the lid. Dug without the wheel (M table, key 1 once it's dug), it plays as the lid comes off. | `gyms/audio.html?rank=3` · button **3 · Creature rising** |
| 4 | Coffin stirring | `index.html?dig=fast&wheel=chaser&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | At the boss's grave (the wheel lands on Chaser on this link), click once to spin the dig wheel (?wheel=chaser on this link makes it land on Chaser) and let it dig past 50%. The scratching and knock come up from under it until the lid is off; walk 8 m away and it's gone. With the M table open, key 4 jumps the dig past halfway. | `gyms/audio.html?rank=4` · button **4 · Coffin stirring** |
| 5 | Watchman approaching | `index.html?pos=10.5,-11.5&yaw=3.1416&pitch=0` | Always on. The link stands you on the patrol path at the north-east corner: his boots and creaking lantern grow as he walks round towards you (he comes up the east side), and you hear his lantern's flame hiss once he is within 15 m. | `gyms/audio.html?rank=5` · button **5 · Watchman approaching** |
| 6 | Crewmate down | `index.html?audiodebug&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | The link opens the M table (?audiodebug), so key 3 works: you go down at the grave (the fall, the low bell, then the pained breathing at your body for 8 s, and you get back up). Or crack the lid and let the creature catch you. | `gyms/audio.html?rank=6` · button **6 · Crewmate down** |
| 7 | Lid crack | `index.html?calm&nowatch&dig=fast&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | A calm grave with no watchman (?calm&nowatch: the creature and the watchman outrank it and would win the mix). Dig the marked grave out (click once to spin the dig wheel; ?calm makes it land on Body), then hold E on the coffin: the nails squeal while you pry and the lid comes free with a heavy wooden thunk and a puff of dust. | `gyms/audio.html?rank=7` · button **7 · Lid crack** |
| 8 | Dig noise | `index.html?calm&nowatch&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | A calm grave with no watchman (?calm&nowatch: his footsteps and the knocking outrank it). The link stands you at the marked grave: click to spin the dig wheel. A shovel sound every stroke while it spins, and held-back breathing through the nose that builds the longer you dig and runs on for 5 s after. | `gyms/audio.html?rank=8` · button **8 · Dig noise** |
| 9 | Rising night | `index.html?calm&nowatch&audiodebug&dig=fast&pos=1.6,-3&yaw=1.5708&pitch=-0.35` | In the Play page the night moves on one phase for every grave opened (?phaseEvery=N for one every N; the M table shows the phase, graves opened and N). Early: sparse crickets and a far owl. Open the grave (the link digs fast; hold E on the coffin): mid, one cricket thinning out and the wind up. With the M table open, key 5 counts one more grave opened each press: late (no crickets, a far dog, the lychgate creaking at the gate), then dawn (first birds and a far cockerel). | `gyms/audio.html?rank=9` · button **9 · Rising night** |
| 10 | Churchyard night bed | `index.html?nowatch&at=wagon` | Always on in the Play page from the first click: wind everywhere, owls in the early night, one deep strike of the bell from the church tower to the north about once a minute. The link stands you at the wagon in the gate, where the horse shifts a hoof and its harness clinks, with the watchman left out (?nowatch): his footsteps carry 35 m and outrank the bed. In the late night the lychgate creaks at the gate. | `gyms/audio.html?rank=10` · button **10 · Night bed** |
| — | Crew talking (proximity voice, outside the ranking) | none yet | Gym only until proximity voice is built (#15): tick "Crew talking" in the audio gym's mixer. It is never ducked and ducks only the night bed. | `gyms/audio.html?voice` · mixer box **Crew talking** |

The gym links mark the cue's button; browsers only start sound after a click, so the first click anywhere on
the page plays it.

`?mute` turns the Play page's sounds off. **M** (or the Audio debug button) in the Play page opens the "who's winning" table: every cue
playing, its rank, distance and live level, with the winner highlighted.
