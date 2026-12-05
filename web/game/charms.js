// Charms (#109): banking a loot sack at the wagon opens a pick-1-of-3 charm offer. The game pauses, the offer sits in
// the middle of the screen, and keys 1 / 2 / 3 take one. What you take is kept for the night (state.owned).
//
// STAND-IN LIST: the charms themselves (names, what they do) come from the charm ticket. Until it lands these are
// placeholders with no effect in play yet; the offer, the pause and the pick are the real thing. Replace CHARMS (or
// pass `pool`) when the real list arrives; nothing else needs to change.
export const CHARMS = [
  { id: 'rabbit',  name: "Rabbit's Foot",    text: 'The Loot slice on the wheel is a little bigger.' },
  { id: 'nail',    name: 'Coffin Nail',      text: 'Curses on the wheel are a little smaller.' },
  { id: 'tooth',   name: "Dead Man's Tooth", text: 'The Chaser is a step slower.' },
  { id: 'rue',     name: 'Sprig of Rue',     text: 'A Clinger lets go sooner.' },
  { id: 'key',     name: "Sexton's Key",     text: 'Lids crack open quicker.' },
  { id: 'penny',   name: 'Bent Penny',       text: 'One free nudge on every spin.' },
];

/**
 * @param opts.pool charm list (CHARMS)  @param opts.rng () => [0,1)  @param opts.onPick (charm) => void
 * @returns { open, offer(), pick(i), state, el }
 */
export function setupCharms({ pool = CHARMS, rng = Math.random, onPick = null } = {}) {
  const state = { owned: [], offer: null }; // offer: the three on the table while it's open
  const el = document.createElement('div');
  el.id = 'charmoffer'; el.hidden = true;
  el.innerHTML = '<div class="head">The loot is banked. Take a charm</div><div class="row"></div><div class="foot">Press <b>1</b>, <b>2</b> or <b>3</b></div>';
  document.body.append(el);
  const style = document.createElement('style');
  style.textContent = `
  #charmoffer { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: rgba(8,6,4,.62); color: #f0e6d0; font: 15px system-ui, sans-serif; text-align: center; }
  #charmoffer[hidden] { display: none; }
  #charmoffer .head { font: 800 30px system-ui, sans-serif; color: #ffd27a; text-shadow: 0 2px 6px #000; margin-bottom: 18px; }
  #charmoffer .row { display: flex; gap: 16px; flex-wrap: wrap; justify-content: center; max-width: 92vw; }
  #charmoffer .card { width: 200px; padding: 16px 14px; border: 2px solid #c9a227; border-radius: 10px; background: #231c14; }
  #charmoffer .card .k { font: 800 26px system-ui; color: #ffd27a; }
  #charmoffer .card .n { font: 700 18px system-ui; margin: 6px 0; }
  #charmoffer .card .t { color: #cfc4ae; font-size: 14px; }
  #charmoffer .foot { margin-top: 18px; color: #cfc4ae; } #charmoffer .foot b { color: #ffd27a; }`;
  document.head.append(style);

  function offer() {
    const left = pool.filter((c) => !state.owned.some((o) => o.id === c.id));
    const bag = left.length >= 3 ? left : pool.slice(); // all taken: offer from the whole list again
    const three = [];
    while (three.length < 3 && bag.length) three.push(...bag.splice(Math.floor(rng() * bag.length), 1));
    state.offer = three;
    el.querySelector('.row').innerHTML = three.map((c, i) =>
      `<div class="card"><div class="k">${i + 1}</div><div class="n">${c.name}</div><div class="t">${c.text}</div></div>`).join('');
    el.hidden = false;
    document.exitPointerLock?.();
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
  addEventListener('keydown', (e) => {
    if (!state.offer) return;
    const i = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
    e.stopImmediatePropagation(); e.preventDefault(); // paused: nothing else reacts while the offer is up
    if (i !== undefined && !e.repeat) pick(i);
  }, true);
  return { get open() { return !!state.offer; }, offer, pick, state, el };
}
