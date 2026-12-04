// Wheel charms (#110): a roguelike loadout that tilts the dig wheel. At the start of the night each player picks 1 of 3
// charms; banked loot offers another pick. The host keeps each player's charms (CharmLoadout); when that player spins,
// the wheel's slices are redrawn from base weights + the night's curses (#108, on the wheel) + charms (charmMods).
// Shared with the wheel gym (gyms/digwheel.html), which has a toggle per charm and a curse counter.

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
/**
 * What a set of charms does to the wheel: { mult: { outcome: x }, nudges, dowse, salt } (DigWheel.mods). The wheel's
 * weights come from wheelWeights (web/game/digWheel.js): base + the night's curses (#108) less the ones Salt cancels,
 * times the multipliers.
 */
export function charmMods(charms = []) {
  const held = charms.map((id) => CHARMS[id]).filter(Boolean), mult = {};
  for (const c of held) for (const [id, x] of Object.entries(c.weights || {})) mult[id] = (mult[id] ?? 1) * x;
  return { mult, nudges: held.reduce((n, c) => n + (c.nudges || 0), 0), dowse: held.some((c) => c.dowse), salt: held.reduce((n, c) => n + (c.salt || 0), 0) };
}

/** 3 charms to choose from, none the player already holds. `first`: one that's always offered (if not held). */
export function offerCharms(held = [], { rng = Math.random, first = null, n = 3 } = {}) {
  const pool = CHARM_IDS.filter((id) => !held.includes(id) && id !== first);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = first && CHARMS[first] && !held.includes(first) ? [first] : [];
  return out.concat(pool).slice(0, n);
}

/** Host: each player's charms. (The night's curses live on the wheel itself, #108: DigWheel.state.curses.) */
export class CharmLoadout {
  constructor() { this.held = new Map(); this.onChange = null; }
  charms(playerId) { return this.held.get(playerId) || []; }
  give(playerId, id) {
    if (!CHARMS[id] || this.charms(playerId).includes(id)) return false;
    this.held.set(playerId, [...this.charms(playerId), id]); this.onChange?.(); return true;
  }
  take(playerId, id) { this.held.set(playerId, this.charms(playerId).filter((c) => c !== id)); this.onChange?.(); }
  /** What this player's charms do to the wheel they spin (DigWheel.mods). */
  mods(playerId) { return charmMods(this.charms(playerId)); }
  reset() { this.held.clear(); this.onChange?.(); }
}
