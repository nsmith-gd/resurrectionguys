// "What's new this build" (#85): shown on the start screen and the Esc pause screen of index.html.
// Plain script (not a module), so the list shows even if the game's modules fail to load.
//
// ADD YOUR LINE WHEN YOUR TICKET MERGES. One entry per ticket, newest at the top:
//   ticket: the Ballast ticket number
//   change: what the player will notice, in plain words
//   note:   the director note it answers (short quote or paraphrase)
// Anything not in this list is not in the build. Lines waiting for their ticket are kept
// commented out below; uncomment yours (and fix the wording) in the same PR as the change.
window.RG_WHATSNEW = [
  { ticket: 109, change: 'Loot is a real thing now: when the wheel lands on Loot, a gold sack lies in the coffin instead of a body. Grab it and haul it to the wagon like a body; it counts on its own line, "Loot banked", under "Bodies delivered". Banking it pauses the night and offers three charms in the middle of the screen: press 1, 2 or 3 to take one (the charms are placeholders for now, with no effect yet).',
    note: 'Loot is a real sack you haul to the wagon, and it wins a charm.' },
  { ticket: 115, change: 'Monster look-dev: open index.html?night&lineup to see the ghoul (hunched, long arms, low), the zombie (upright in ragged burial linen, crew height) and the ghost (pale, see-through, a faint cold glow) standing in a row beside a crewman by the open grave. They are still statues for now. Press 6, 7 or 8 to look at each one.',
    note: 'Monster look-dev line-up: ghoul, zombie, ghost next to the crew.' },
  { ticket: 117, change: 'Look-dev gym with the VR budget, in the browser build: open gyms/lookdev.html next to the game. It shows fps, frame time against the 90 fps line (scene drawn twice, once per eye), draw calls and triangles, with Desktop / VR-light, terrain / trees / monster switches, the layout picker and lantern and moon sliders.',
    note: 'I couldn\'t find the VR budget view.' },
  { ticket: 114, change: 'The night churchyard (index.html?night) is no longer a flat board: the ground rises gently toward the church, banks up under the wall, and the turf is lumpy. A worn dirt path runs from the wagon side to the foot of the grave, and bare, gnarled trees and a dark yew stand against the moonlit sky. You walk up and down the slope; the grave, stones and wagon stay level.',
    note: 'Gentle terrain and a few trees in the night plot.' },
  { ticket: 108, change: 'Punishments strike the moment the wheel stops: a Chaser or Clinger bursts out before you touch the lid (a Mimic doesn\'t: it lies there as "Body?", #101), and the body is still in the coffin underneath if you dare go in for it. Each punishment also curses the wheel for the rest of the night: its slice grows and gets a skull, and the HUD counts Curses: N. Empty adds a smaller curse.',
    note: 'I got Mimic, why would I ever open the lid? Losing should hurt at once and make the rest of the run harder.' },
  { ticket: 123, change: 'The churchyard sounds like a place now: sounds come from where they are all round you (best on headphones), get duller the further off they are, and ring off the church and the walls with a soft outdoor echo. M shows the reverb at your spot. The audio gym has an Old pass / New pass switch to compare.',
    note: 'Give the churchyard a space: reverb, distance, 3D.' },
  { ticket: 122, change: 'The churchyard night now gets later as you work: every grave opened moves it on a phase. Early: a few crickets and a far owl. Then one cricket thinning out and the wind rising in the yews. Late: no crickets, wind, a far-off dog and the lychgate creaking. Dawn: the first birds and a far cockerel, your cue to leave. The bell is one deep strike, and the horse only shifts a hoof and clinks its harness. M shows the phase.',
    note: 'The night should sound lonely and late, not comic.' },
  { ticket: 116, change: 'Three full 20-grave churchyard layouts at night, walkable: A tight rows round the church, B an old yard on a slope with yews and bare trees, C a walled square with a lychgate and the wagon out on the lane. Open the night plot (?night) and click the layout buttons at the bottom left (Esc frees the mouse), or open ?night&layout=a, b or c. Keys 1-4 jump to the stills.',
    note: 'More of the yard itself: three layout options to choose from.' },
  { ticket: 107, change: 'No voice when a body comes out of the coffin: the old lid clatter, which rang like someone saying "twenty-six", is gone for good. Cracking the lid now plays only the nail squeal and then a heavy wooden thunk, and the build checks that sound for anything voice-like.',
    note: 'Remove the voice-like "26" sound when a body comes out of the coffin.' },
  { ticket: 69, change: 'Each kind of grave digs differently. An old grave (headstone) has the roulette wheel. A fresh grave (flowers) has Sweet spot: click while the marker is in the gold patch, which jumps after every hit. A pauper\'s grave (no stone) has Layers: stop the marker in the gold on topsoil, clay, then gravel. Minigame graves end with a quick wheel spin for what\'s in the coffin. Dig again moves on to the next kind of grave.',
    note: 'Dig minigames that vary from grave to grave.' },
  { ticket: 113, change: 'The browser night plot has the look-dev art: painted pixel-art turf, dirt, stone, wall, wood and linen; a gravedigger with a hat instead of a capsule; a church with a spire past the west edge; yews and a far skyline; and the moon is in the sky (look west, or press 4). The whole night was also rendering too dark, which is fixed.',
    note: 'Bring the cycle-3 look into the browser; I couldn\'t see the church or the moon.' },
  { ticket: 112, change: 'Mouse look works in the night plot (Play \u2192 "Look-dev: night plot"): click to look, Esc frees the mouse, click again carries on. Down in a grave, hold Space and push into any wall to climb out, in first person or over the shoulder.',
    note: 'The mouse didn\'t work in look-dev; getting out of the grave.' },
  { ticket: 101, change: 'New monster, the Mimic: a grave can hold what looks like a body ("Body?"). Carry it and now and then it twitches (the body jolts, your view jerks); after 10-15 s in your arms it wakes and grabs you: mash Space to throw it down or it bites and you\'re down. Dropping it in the wagon before it\'s dead is a bust: it climbs out and chases. Two shovel swings put it down for good, and then it counts +1. See it with ?wheel=mimic.',
    note: 'A body that wakes when you carry it; watch your mate\'s load for twitches.' },
  { ticket: 105, change: 'The look-dev night plot is in this same Play build: the start screen has a "Look-dev: night plot (with Enter VR)" button (and one back to Play). In the night plot, the Enter VR button at the bottom puts you in a VR headset at the crew\'s eye height: left stick walks where you look, right stick snap-turns, and fps shows on your left wrist. No headset: the button and a message say so, and the flat plot works as usual.',
    note: 'Put the night plot and Enter VR in the browser game, all in the same place.' },
  { ticket: 96, change: 'Digging is a roulette wheel: click at the marked grave to spin it, and the dirt comes out while it spins (about 7 s). Where it stops is what\'s in the coffin: Body, Loot, Empty, or a punishment (Chaser, Clinger, or a "Body?" that is really a Mimic). Click again while it spins to nudge it to a stop sooner.',
    note: 'Roulette dig wheel: the spin digs the grave and its landing decides the coffin.' },
  { ticket: 100, change: 'New monster, the Clinger: a grave can hold a small hunched thing that leaps onto your back. While it clings you walk at half speed, your steering drifts, you drop any body and it drains you (20 s and you\'re down). Mash Space, swing the shovel (right-click or F), or back hard into a headstone or wall to get it off; it comes back after 8 s unless you\'re in the wagon light. See it with ?wheel=clinger.',
    note: 'A social monster: alone you shake it off, with a mate they just pull it off you.' },
  { ticket: 99, change: 'Escape: the creature runs a little slower than your sprint. Break its line of sight (a headstone, the wall or the wagon between you) for 4 s and it loses you: a ? shows over it while it searches, then it sinks back. Or run to the ring of lantern light round the wagon: it won\'t step in, and gives up after 6 s.',
    note: 'A way to escape the monsters.' },
  { ticket: 98, change: 'Fight back: right-click (or F) swings your shovel. Hit the creature and it flies back about 3 m and lies stunned for 3 s; the third hit sends it back into the soil for good. A prompt shows while a monster is up.',
    note: 'A way to combat the monsters.' },
  { ticket: 93, change: 'The night has threats you can hear: the marked grave knocks once you dig past halfway, cracking the lid lets a creature out that hunts you, a watchman walks his rounds with a lantern (step into its light and he raises the alarm), and getting caught knocks you down for 8 s. Add ?calm for a plain body grave.',
    note: 'Creature, watchman and man-down cues in the normal Play page.' },
  { ticket: 92, change: 'Sound is on by default. A line under the controls says whether it is running and how many sound files loaded (red if something is wrong), and an Audio debug (M) button shows what is playing.',
    note: 'I can\'t hear anything / is the sound on?' },
  { ticket: 88, change: 'The Windows game\'s props have real shapes: rounded and cross headstones, a coursed stone wall, a plank wagon with spoked wheels, a framed lantern, a lumpy spoil heap.', note: 'Low-poly shape pass on the props.' },
  { ticket: 67, change: 'Digging was a timing minigame (click in time with the marker); the roulette wheel (#96) replaces it.', note: 'Hold a button and wait for ages; add a little timing minigame, casino-style.' },
  { ticket: 70, change: 'Running over or standing on a body no longer launches you into the air (Windows game; the browser version never had this bug).', note: 'Cart/body physics launching the player.' },
  { ticket: 73, change: 'Dig from wherever you stand at the grave: on top of it, either side, either end or the spoil heap, looking ahead. No more aiming the crosshair down at the dirt.',
    note: 'Digging only worked from the dirt pile; standing over the grave did nothing.' },
  // { ticket: 68, change: 'Digging a grave takes about a quarter of the time it did.', note: 'Digging the grave is really, really long, and super boring.' },
  { ticket: 71, change: 'In the Windows game you carry the body in front of you, across your arms, its head and legs swinging, instead of dragging it behind.', note: 'The body drags behind the player.' },
];
