// The slot machine dig (#111): the second gambling variant (index.html?dig=slots). Click at the grave to pull: the
// dirt comes out while three reels spin, and each reel stops in turn; a click while they spin stops the next reel
// early. The three symbols decide the coffin:
//   three Loot      -> loot, plus a free charm (the jackpot)
//   two of a kind   -> that outcome (three of a kind too)
//   any creature    -> that punishment (the first one, left to right)
//   mixed, no creature -> a body
// Same interface as DigWheel (spin / nudge / step / reset / landing / weights / mods / state.{spinning, nudges, left,
// progress, result}), so GraveDig, the host outcome, the curses and the charms (#110) work unchanged: the reel strips
// are made from the same weights (base + curses + charms), so a curse puts more creature symbols on the reels and
// Rabbit's Foot more Body ones. Like the wheel (#108), a punishment it pays curses it for the rest of the night.
import { OUTCOMES, OUTCOME_INFO, WHEEL_DEFAULTS, wheelWeights } from './digWheel.js';

export const CREATURES = ['chaser', 'clinger', 'mimic'];
const noCurses = () => Object.fromEntries(OUTCOMES.map((id) => [id, 0]));
export const SLOT_DEFAULTS = {
  strip: 24,                 // symbols on each reel strip
  stops: [0.55, 0.78, 1],    // when each reel stops, as a share of the spin time
  early: 0.12,               // a click stops the next reel this many seconds later
  speed: 14,                 // symbols a second while a reel spins
};

/** What three symbols pay: { outcome, jackpot }. */
export function slotResult(syms) {
  if (syms.every((s) => s === 'loot')) return { outcome: 'loot', jackpot: true };
  for (const s of syms) if (syms.filter((x) => x === s).length >= 2) return { outcome: s, jackpot: false };
  const c = syms.find((s) => CREATURES.includes(s));
  return { outcome: c || 'body', jackpot: false };
}

/** A reel strip of n symbols, each outcome's count in proportion to its weight (at least 1 if it has any), shuffled. */
export function makeStrip(weights, n, rng = Math.random) {
  const ids = OUTCOMES.filter((id) => (weights[id] || 0) > 0);
  const total = ids.reduce((s, id) => s + weights[id], 0) || 1;
  const out = [];
  for (const id of ids) for (let k = Math.max(1, Math.round(weights[id] / total * n)); k > 0; k--) out.push(id);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export class SlotMachine {
  /** @param p tuning (the wheel's: spin, maxNudges, weights)  @param force an outcome to always land on, or 'jackpot' */
  constructor(p = {}, { rng = Math.random, force = null } = {}) {
    this.p = p; this.s = { ...SLOT_DEFAULTS, ...(p.slots || {}) };
    this.rng = rng; this.force = force && (OUTCOMES.includes(force) || force === 'jackpot') ? force : null;
    this.mods = null;
    this.curseAdd = { ...WHEEL_DEFAULTS.curseAdd, ...(p.curseAdd || {}) };
    this.state = { spinning: false, result: null, jackpot: false, nudges: 0, t: 0, left: 0, progress: 0, angle: 0,
      curses: noCurses(), curseCount: 0, pendingCurse: null,
      strips: [], pos: [0, 0, 0], stopped: [true, true, true], targets: [0, 0, 0], stopAt: [0, 0, 0], symbols: [null, null, null] };
    this.state.strips = [0, 1, 2].map(() => makeStrip(this.weights, this.s.strip, rng));
  }
  /** Symbol shares: base + the night's curses (#108) + the spinner's charms (#110), as the wheel's slices. */
  get weights() { return wheelWeights(this.p.weights, this.state.curses, this.curseAdd, this.mods, this.state.pendingCurse); }
  /** Curse it for the night with this outcome (host, #108): more of that symbol on the reels from the next pull. */
  curse(id) {
    if (!this.curseAdd[id]) return false;
    const s = this.state; s.curses[id]++; s.curseCount++; s.pendingCurse = id;
    return true;
  }
  clearCurses() { Object.assign(this.state, { curses: noCurses(), curseCount: 0, pendingCurse: null }); }
  get maxNudges() { return 3; } // one per reel
  /** What it will pay (the host's prediction). */
  get landing() { return slotResult(this.state.targets.map((t, i) => this.state.strips[i][t])).outcome; }

  /** Pull (host): new strips from the current weights, the three stops rolled now. */
  spin(spinTime = this.p.spin) {
    const s = this.state;
    if (s.spinning) return false;
    s.pendingCurse = null; // the last pull's curse is in force from this one
    s.strips = [0, 1, 2].map(() => makeStrip(this.weights, this.s.strip, this.rng));
    const want = this._forced();
    s.targets = s.strips.map((strip, i) => {
      if (!want) return Math.floor(this.rng() * strip.length);
      let k = strip.indexOf(want[i]);
      if (k < 0) { k = Math.floor(this.rng() * strip.length); strip[k] = want[i]; }
      return k;
    });
    Object.assign(s, { spinning: true, result: null, jackpot: false, nudges: 0, t: 0, left: spinTime, progress: 0,
      stopped: [false, false, false], stopAt: this.s.stops.map((f) => f * spinTime), symbols: [null, null, null] });
    return true;
  }
  _forced() {
    const f = this.force;
    if (!f) return null;
    if (f === 'jackpot') return ['loot', 'loot', 'loot'];
    if (f === 'loot') return ['loot', 'loot', 'empty'];
    if (f === 'body') return ['body', 'loot', 'empty'];
    return [f, f, f];
  }
  /** A click while it spins (host): the next reel stops early. */
  nudge() {
    const s = this.state;
    if (!s.spinning) return false;
    const i = s.stopped.indexOf(false);
    if (i < 0) return false;
    const at = s.t + this.s.early;
    if (s.stopAt[i] <= at) return false;
    s.stopAt[i] = at; s.nudges++;
    for (let j = i + 1; j < 3; j++) s.stopAt[j] = Math.max(s.stopAt[j], s.stopAt[j - 1] + this.s.early); // still in turn
    return true;
  }
  /** Step (host). Returns the outcome on the step the last reel stops, else null. */
  step(dt) {
    const s = this.state;
    if (!s.spinning) return null;
    s.t += dt;
    for (let i = 0; i < 3; i++) {
      if (s.stopped[i]) continue;
      if (s.t >= s.stopAt[i]) { s.stopped[i] = true; s.pos[i] = s.targets[i]; s.symbols[i] = s.strips[i][s.targets[i]]; }
      else s.pos[i] = (s.pos[i] + this.s.speed * dt) % s.strips[i].length;
    }
    const end = s.stopAt[2];
    s.left = Math.max(0, end - s.t);
    s.progress = Math.max(s.progress, Math.min(0.99, s.t / end)); // the grave's last dirt comes out with the last reel
    if (s.stopped.every(Boolean)) {
      const r = slotResult(s.symbols);
      Object.assign(s, { spinning: false, progress: 1, left: 0, result: r.outcome, jackpot: r.jackpot });
      this.curse(r.outcome);
      return r.outcome;
    }
    return null;
  }
  reset() { Object.assign(this.state, { spinning: false, result: null, jackpot: false, nudges: 0, t: 0, left: 0, progress: 0, stopped: [true, true, true], pendingCurse: null }); }
}

/** Draw the machine into a 2D canvas: three reels in a cabinet, the pay line across the middle. */
export function drawSlots(ctx, { state, result = null, spinning = false, jackpot = false }) {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  const pad = 12, top = 34, rowH = (H - top - pad * 2) / 3, reelW = (W - pad * 2 - 8 * 2) / 3;
  ctx.fillStyle = '#3a2416'; ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(2, 2, W - 4, H - 4, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = jackpot && !spinning ? '#ffd27a' : '#e8dcc0'; ctx.font = 'bold 17px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(jackpot && !spinning ? 'JACKPOT' : 'GRAVE SLOTS', W / 2, 19);
  for (let i = 0; i < 3; i++) {
    const x = pad + i * (reelW + 8), y = top + pad / 2, strip = state.strips[i], n = strip.length;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, reelW, rowH * 3); ctx.clip();
    ctx.fillStyle = '#16110d'; ctx.fillRect(x, y, reelW, rowH * 3);
    const pos = state.pos[i], base = Math.floor(pos), frac = pos - base;
    for (let r = -2; r <= 2; r++) {
      const id = strip[((base + r) % n + n) % n], cy = y + rowH * (1.5 + r - frac);
      const dim = !spinning && result && state.stopped[i] && r !== 0;
      ctx.globalAlpha = dim ? 0.4 : 1;
      ctx.fillStyle = OUTCOME_INFO[id].colour; ctx.fillRect(x + 4, cy - rowH / 2 + 3, reelW - 8, rowH - 6);
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(Math.min(rowH * 0.32, reelW * 0.2))}px system-ui, sans-serif`;
      ctx.shadowColor = '#000'; ctx.shadowBlur = 3; ctx.fillText(OUTCOME_INFO[id].label, x + reelW / 2, cy); ctx.shadowBlur = 0;
    }
    ctx.restore(); ctx.globalAlpha = 1;
    ctx.strokeStyle = state.stopped[i] ? '#ffd27a' : '#6d6a66'; ctx.lineWidth = state.stopped[i] ? 3 : 2; ctx.strokeRect(x, y, reelW, rowH * 3);
  }
  // Pay line
  const ly = top + pad / 2 + rowH * 1.5;
  ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(pad - 6, ly - rowH / 2); ctx.lineTo(W - pad + 6, ly - rowH / 2); ctx.moveTo(pad - 6, ly + rowH / 2); ctx.lineTo(W - pad + 6, ly + rowH / 2); ctx.stroke();
  ctx.setLineDash([]);
}
