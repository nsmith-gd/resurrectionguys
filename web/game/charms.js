// Wheel charms (#110): a roguelike loadout that tilts the dig wheel. At the start of the night each player picks 1 of 3
// charms; banked loot offers another pick. The host keeps each player's charms (CharmLoadout) and the night's curses,
// and the wheel's slices are redrawn from base weights + curses + charms (wheelMods) when that player spins.
// Shared with the wheel gym (gyms/digwheel.html), which has a toggle per charm and a curse counter.
import { OUTCOMES } from './digWheel.js';

// weights: multipliers on a slice's size; nudges: extra nudges per spin; salt: curses it cancels; dowse: the slice the
// wheel will land on glows while it spins. icon/colour: the small HUD badge.
export const CHARMS = {
  rabbit:    { name: "Rabbit's Foot",   icon: 'R', colour: '#5f8f4e', text: 'Body slice +50%',                 weights: { body: 1.5 } },
  salt:      { name: 'Salt Pouch',      icon: 'S', colour: '#c9c3ba', text: 'Cancels one curse on the wheel',  salt: 1 },
  shovel:    { name: 'Iron Shovel',     icon: 'I', colour: '#8a96a8', text: '+2 nudges per spin',              nudges: 2 },
  dowsing:   { name: 'Dowsing Rod',     icon: 'D', colour: '#5ab0d8', text: 'The slice it will land on glows while it spins', dowse: true },
  coin:      { name: "Gambler's Coin",  icon: 'G', colour: '#d8a630', text: 'Loot slice x2, Chaser slice +50%', weights: { loot: 2, chaser: 1.5 } },
  horseshoe: { name: 'Lucky Horseshoe', icon: 'H', colour: '#b07a4a', text: 'Empty slice halved',              weights: { empty: 0.5 } },
};
export const CHARM_IDS = Object.keys(CHARMS);
export const CURSE_KINDS = ['chaser', 'clinger', 'mimic'];
export const CURSE_WEIGHT = 8; // each curse on a creature adds this much to its slice

/**
 * The wheel as one player sees it: base weights, plus the night's curses (less the ones Salt Pouches cancel), times the
 * charms' multipliers. Returns { weights, nudges, dowse, curses } (curses: what's left after salt, per creature).
 */
export function wheelMods(base, { charms = [], curses = {} } = {}) {
  const held = charms.map((id) => CHARMS[id]).filter(Boolean);
  const left = {}; for (const k of CURSE_KINDS) left[k] = Math.max(0, curses[k] | 0);
  // Salt: each pouch cancels one curse, the most-stacked creature first.
  let salt = held.reduce((n, c) => n + (c.salt || 0), 0);
  while (salt-- > 0) { const k = CURSE_KINDS.reduce((a, b) => (left[b] > left[a] ? b : a)); if (!left[k]) break; left[k]--; }
  const weights = {};
  for (const id of OUTCOMES) {
    let w = (base[id] || 0) + (left[id] || 0) * CURSE_WEIGHT;
    for (const c of held) if (c.weights?.[id] != null) w *= c.weights[id];
    weights[id] = Math.round(w * 100) / 100;
  }
  return { weights, nudges: held.reduce((n, c) => n + (c.nudges || 0), 0), dowse: held.some((c) => c.dowse), curses: left };
}

/** 3 charms to choose from, none the player already holds. `first`: one that's always offered (if not held). */
export function offerCharms(held = [], { rng = Math.random, first = null, n = 3 } = {}) {
  const pool = CHARM_IDS.filter((id) => !held.includes(id) && id !== first);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = first && CHARMS[first] && !held.includes(first) ? [first] : [];
  return out.concat(pool).slice(0, n);
}

/** Host: each player's charms and the night's curses on the wheel. */
export class CharmLoadout {
  constructor() { this.held = new Map(); this.curses = { chaser: 0, clinger: 0, mimic: 0 }; this.onChange = null; }
  charms(playerId) { return this.held.get(playerId) || []; }
  give(playerId, id) {
    if (!CHARMS[id] || this.charms(playerId).includes(id)) return false;
    this.held.set(playerId, [...this.charms(playerId), id]); this.onChange?.(); return true;
  }
  take(playerId, id) { this.held.set(playerId, this.charms(playerId).filter((c) => c !== id)); this.onChange?.(); }
  /** A curse on the wheel for the night: that creature's slice grows (for punishments, #108). */
  addCurse(kind, n = 1) { if (kind in this.curses) { this.curses[kind] = Math.max(0, this.curses[kind] + n); this.onChange?.(); } }
  get curseCount() { return Object.values(this.curses).reduce((a, b) => a + b, 0); }
  /** The wheel this player spins (pass to DigWheel.mods). */
  mods(playerId, base) { return wheelMods(base, { charms: this.charms(playerId), curses: this.curses }); }
  reset() { this.held.clear(); for (const k in this.curses) this.curses[k] = 0; this.onChange?.(); }
}
