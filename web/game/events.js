// Game events the night audio listens to (#84). Gameplay fires these; web/audio.js plays the cues.
// Until the gameplay for a cue lands in index.html, ?audio drives the same events from sound-only
// stand-ins (keys 1-4, a stand-in watchman on the patrol route, a stand-in chaser), see audio.js.
//
//   dig:progress   { grave, frac 0..1, pos:[x,y,z] coffin, creature }  digging; knocking starts past frac 0.5 on a creature grave
//   lid:open       { grave, outcome: 'body'|'loot'|'empty'|'creature', pos }  the lid comes off
//   chaser:spawn   { id, getPos: () => [x,y,z] }   a creature starts hunting (carries Creature hunting)
//   chaser:gone    { id }
//   watchman:spawn { getPos: () => [x,y,z] }       the real watchman takes over from the stand-in
//   watchman:spotted { local, pos? }               a player stepped into his lantern cone (local = it's me)
//   crew:down      { id, local, getPos }            a crew member goes down (thud, groan at the body, organ sting)
//   crew:up        { id }
const subs = new Map();
export const gameEvents = {
  on(name, fn) { if (!subs.has(name)) subs.set(name, new Set()); subs.get(name).add(fn); return () => subs.get(name).delete(fn); },
  emit(name, data = {}) { for (const fn of subs.get(name) || []) { try { fn(data); } catch (e) { console.error(`[events] ${name}`, e); } } },
};

// ?restless: the boss's grave always holds a creature, so the creature cues play on the first grave.
export const RESTLESS = typeof location !== 'undefined' && new URLSearchParams(location.search).has('restless');
/** What a grave holds. Gameplay passes its own roll; ?restless overrides the boss's grave. */
export function graveOutcome(grave, rolled = 'body') { return RESTLESS && grave === 'boss' ? 'creature' : rolled; }
