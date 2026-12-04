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
  { ticket: 67, change: 'Digging is a timing minigame: click in time with the marker to shovel. Good timing digs faster; a miss pulls out less.', note: 'Hold a button and wait for ages; add a little timing minigame, casino-style.' },
  { ticket: 70, change: 'Running over or standing on a body no longer launches you into the air (Windows game; the browser version never had this bug).', note: 'Cart/body physics launching the player.' },
  { ticket: 73, change: 'Dig from wherever you stand at the grave: on top of it, either side, either end or the spoil heap, looking ahead. No more aiming the crosshair down at the dirt.',
    note: 'Digging only worked from the dirt pile; standing over the grave did nothing.' },
  // { ticket: 68, change: 'Digging a grave takes about a quarter of the time it did.', note: 'Digging the grave is really, really long, and super boring.' },
  // { ticket: 71, change: 'You carry the body in front of you instead of dragging it behind.', note: 'The body drags behind the player.' },
];
