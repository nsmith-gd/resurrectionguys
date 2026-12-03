# Audio priorities: the threats of a churchyard night

Status: L0 Greybox. This is the ranked list of what the player must be able to hear
over everything else on a night in the churchyard, and which decision each sound
drives. It is a design contract for the mix, not a sound list: if two cues fight,
the higher rank wins.

Tone rule for every cue: **absurd, not dreadful.** Horror is seasoning. Every threat
should be readable in under a second and a little bit funny the third time you hear it.
No drones, no stingers built to make the player's stomach drop.

## Entry format

Every entry uses exactly these fields, in this order. No field may be left blank;
write "none" if something genuinely does not apply.

| Field | What goes here |
|---|---|
| **Rank** | Mix priority, 1 = most important. Unique across the whole doc. |
| **Cue** | Short name used in conversation and in the build. |
| **What the player hears** | The sound itself, in plain words, plus its signature (what makes it unmistakable). |
| **Decision it drives** | The one thing the player should do when they hear it. |
| **World or UI** | World-positioned (comes from a place in the churchyard) or UI (heard flat, not from anywhere). |
| **Where** | Which grave, route or the wagon the sound comes from. |
| **Night phase** | When it can play: early / mid / late / dawn. |
| **Carry distance** | How far away a player can still pick it out, in metres. |
| **Ducks / ducked by** | What it pushes down in the mix while it plays, and what pushes it down. |

Tiers group ranks by threat type. Tier 1 is the restless dead.

---

## Tier 1: the restless dead

The three stages of a coffin that "isn't finished" must sound completely different
from each other so a player knows, without looking, which stage they are in:
**knocking under the soil → splintering groan → wheezing trot.**

### Rank 1: Creature hunting

| Field | Value |
|---|---|
| **Rank** | 1 |
| **Cue** | Creature hunting |
| **What the player hears** | A rhythmic, slightly asthmatic wheeze-honk on every other step ("hhhee-HONK ... hhhee-HONK"), over a lopsided flappy footfall, like a man in one boot and one bare foot. It speeds up as it closes on its target. Signature: the steady two-beat rhythm and the honk; nothing else in the churchyard is rhythmic. |
| **Decision it drives** | Run. If a mate is down or slow, grab them and drag them toward the wagon. |
| **World or UI** | World-positioned, on the creature. |
| **Where** | Follows the creature from the grave it rose from toward the nearest player; often across the route to the wagon. |
| **Night phase** | Mid, late (not early: nothing rises in the first minutes; not at dawn: the dead go back down). |
| **Carry distance** | 30 m (heard well before it reaches you; louder and faster within 10 m). |
| **Ducks / ducked by** | Ducks digging, shovel, cart wheels, ambient wind and all lower-rank cues by about half. Ducked by nothing. |

### Rank 2: Creature rising

| Field | Value |
|---|---|
| **Rank** | 2 |
| **Cue** | Creature rising |
| **What the player hears** | The lid splits with a long wet-wood splinter, then a big, theatrical, yawning groan, like an old man getting out of a very low armchair, ending in a joint-pop and an indignant "hmph". Signature: wood splintering plus the long rising yawn; it is one event, about 2 seconds, not a loop. |
| **Decision it drives** | Drop the shovel and scatter, away from the open grave. Do not stand in the pit. |
| **World or UI** | World-positioned, at the cracked coffin. |
| **Where** | The grave whose lid was just cracked. |
| **Night phase** | Mid, late. |
| **Carry distance** | 40 m (the whole crew should hear it from anywhere in a corner of the churchyard, so the ones away from the grave know to keep clear). |
| **Ducks / ducked by** | Ducks digging, shovel, cart wheels, ambient and Coffin stirring by about half for its 2 seconds. Ducked by Creature hunting. |

### Rank 3: Coffin stirring

| Field | Value |
|---|---|
| **Rank** | 3 |
| **Cue** | Coffin stirring |
| **What the player hears** | Muffled knocking from under the soil, polite and irregular, like someone knocking on a door they suspect is the wrong door ("tok ... tok-tok ... tok?"). Occasionally a muffled cough. Gets clearer the deeper the dig. Signature: dull, low, muffled knocks coming from below the player's feet; it is the only cue that comes up through the ground. |
| **Decision it drives** | Stop digging. Skip this grave, or decide as a crew to press on and crack it anyway. |
| **World or UI** | World-positioned, from underground at the coffin. |
| **Where** | A grave being dug whose occupant is restless. Can be faintly heard when reading the grave, before the first shovel goes in. |
| **Night phase** | Early, mid, late (not dawn). |
| **Carry distance** | 8 m (only the diggers and whoever stands at the graveside hear it; the digger has to tell the crew). |
| **Ducks / ducked by** | Ducks ambient wind slightly so the knocks read. Ducked by Creature rising and Creature hunting. Never ducked by digging: the shovel sound ducks itself under the knocks when both play. |

---

## Ranking rules

- Higher rank always wins the mix when cues overlap. Lower-rank cues are pushed down, never cut, so the player still knows they're there.
- Tier 1 ranks run hunting > rising > stirring: the closer a threat is to catching someone, the louder it is in the mix.
