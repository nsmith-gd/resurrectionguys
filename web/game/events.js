// Game events the night audio listens to (#84). Gameplay fires these; web/game/nightMix.js plays the cues.
// Until the gameplay for a cue lands in index.html, stand-in actors (web/game/threats.js) fire the same events:
// a stand-in watchman on the patrol route, a stand-in chaser out of the restless grave, going down.
//
//   dig:progress   { grave, frac 0..1, pos:[x,y,z] coffin, creature }  digging; knocking starts past frac 0.5 on a creature grave
//   lid:open       { grave, outcome: 'body'|'loot'|'empty'|'creature'|'clinger'|'mimic', kind, burst, pos }  the lid comes off
//                  (after a burst the body is still underneath: outcome 'body', burst true)
//   grave:burst    { grave, kind: 'chaser'|'clinger', outcome: 'creature'|'clinger', pos }  the dig wheel stopped
//                  on a punishment (#108): the creature bursts out at once, before the lid (not the Mimic, #101: it passes for a body)
//   chaser:spawn   { id, kind?, getPos: () => [x,y,z] }  a creature starts hunting (carries Creature hunting); kind 'clinger' (#100), 'mimic' (#101)
//   chaser:gone    { id }
//   watchman:spawn { getPos: () => [x,y,z] }       the real watchman takes over from the stand-in
//   watchman:spotted { local, pos? }               a player stepped into his lantern cone (local = it's me)
//   crew:down      { id, local, getPos }            a crew member goes down (thud, groan at the body, organ sting)
//   crew:up        { id }
//   mimic:twitch   { pos }                        a carried Mimic twitches (#101): a crewmate could spot it from outside
const subs = new Map();
export const gameEvents = {
  on(name, fn) { if (!subs.has(name)) subs.set(name, new Set()); subs.get(name).add(fn); return () => subs.get(name).delete(fn); },
  emit(name, data = {}) { for (const fn of subs.get(name) || []) { try { fn(data); } catch (e) { console.error(`[events] ${name}`, e); } } },
};

// The boss's grave is restless by default (#93): it holds a creature, so digging it knocks past halfway and the lid
// lets it out. ?calm keeps a plain body grave (for checks of the dig and haul on their own).
export const RESTLESS = !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('calm'));
// ?wheel=<outcome> forces what the boss's grave holds (#100: ?wheel=clinger), for checks of one monster at a time,
// until the roulette dig wheel (#96) rolls it for real. A forced outcome wins over ?calm and the restless default.
const WHEEL_NAMES = { chaser: 'creature' }; // ?wheel=chaser is the creature that climbs out and hunts you
const wheelParam = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('wheel')) || null;
export const WHEEL = wheelParam ? WHEEL_NAMES[wheelParam] || wheelParam : null;
/** What a grave holds. Gameplay passes its own roll; a restless boss's grave holds a creature. */
export function graveOutcome(grave, rolled = 'body') { return grave === 'boss' && WHEEL ? WHEEL : RESTLESS && grave === 'boss' ? 'creature' : rolled; }
