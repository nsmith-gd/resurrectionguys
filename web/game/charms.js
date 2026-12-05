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

// ---------- the offer on screen (#109): pick 1 of 3 with keys 1 / 2 / 3 ----------
// Banking a loot sack at the wagon pauses the night and puts up three charms; the start-of-night pick (#110) uses the
// same cards but doesn't pause (nothing's happening yet, and you can walk while you choose).
export const CHARM_LIST = CHARM_IDS.map((id) => ({ id, ...CHARMS[id] }));

/**
 * @param opts.held () => ids the player holds already (left out of the offer)  @param opts.rng () => [0,1)
 * @param opts.onPick (charm) => void
 * @returns { open, paused, offer({ head, first, pause }), pick(i), state, el }
 */
export function setupCharms({ held = () => [], rng = Math.random, onPick = null } = {}) {
  const state = { owned: [], offer: null, pause: false }; // offer: the three on the table while it's open
  const el = document.createElement('div');
  el.id = 'charmoffer'; el.hidden = true;
  el.innerHTML = '<div class="head"></div><div class="row"></div><div class="foot">Press <b>1</b>, <b>2</b> or <b>3</b>. Charms tilt the dig wheel for the rest of the night.</div>';
  document.body.append(el);
  const style = document.createElement('style');
  style.textContent = `
  #charmoffer { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: rgba(8,6,4,.62); color: #f0e6d0; font: 15px system-ui, sans-serif; text-align: center; }
  #charmoffer.nopause { background: rgba(8,6,4,.35); pointer-events: none; }
  #charmoffer[hidden] { display: none; }
  #charmoffer .head { font: 800 30px system-ui, sans-serif; color: #ffd27a; text-shadow: 0 2px 6px #000; margin-bottom: 18px; }
  #charmoffer .row { display: flex; gap: 16px; flex-wrap: wrap; justify-content: center; max-width: 92vw; }
  #charmoffer .card { width: 200px; padding: 16px 14px; border: 2px solid #c9a227; border-radius: 10px; background: #231c14; }
  #charmoffer .card .k { font: 800 26px system-ui; color: #ffd27a; }
  #charmoffer .card i { display: inline-block; width: 26px; height: 26px; line-height: 26px; border-radius: 50%; color: #111; font: 800 15px system-ui; font-style: normal; margin-top: 6px; }
  #charmoffer .card .n { font: 700 18px system-ui; margin: 6px 0; }
  #charmoffer .card .t { color: #cfc4ae; font-size: 14px; }
  #charmoffer .foot { margin-top: 18px; color: #cfc4ae; } #charmoffer .foot b { color: #ffd27a; }`;
  document.head.append(style);

  /** Three charms the player doesn't hold (`first` always among them). Returns the three, or [] if none are left. */
  function offer({ head = 'The loot is banked. Take a charm', first = null, pause = true } = {}) {
    const ids = offerCharms(held(), { rng, first });
    if (!ids.length) return [];
    const three = ids.map((id) => CHARM_LIST.find((c) => c.id === id));
    state.offer = three; state.pause = pause;
    el.querySelector('.head').textContent = head;
    el.querySelector('.row').innerHTML = three.map((c, i) =>
      `<div class="card" data-id="${c.id}"><div class="k">${i + 1}</div><i style="background:${c.colour}">${c.icon}</i><div class="n">${c.name}</div><div class="t">${c.text}</div></div>`).join('');
    el.classList.toggle('nopause', !pause);
    el.hidden = false;
    if (pause) document.exitPointerLock?.();
    return three;
  }
  function pick(i) {
    const c = state.offer?.[i];
    if (!c) return null;
    state.owned.push(c); state.offer = null; el.hidden = true;
    onPick?.(c);
    return c;
  }
  // Keys 1-3 take a charm while the offer is open; caught before the game's own keys (1-4 are stills/debug there).
  // While it pauses the night nothing else reacts to a key.
  addEventListener('keydown', (e) => {
    if (!state.offer) return;
    const i = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
    if (i === undefined && !state.pause) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (i !== undefined && !e.repeat) pick(i);
  }, true);
  return { get open() { return !!state.offer; }, get paused() { return !!state.offer && state.pause; }, offer, pick, state, el };
}
