// The roulette dig wheel (#96). Click at the grave to spin it; while it spins the dirt comes out on its own, and where
// the pointer stops decides what's in the coffin. Clicking again while it spins is a "nudge": it slows the wheel
// sooner, so you get a small say in where it lands.
//
// Host-authoritative: the host's dig sim (GraveDig) owns a DigWheel, rolls the landing when a spin starts and steps
// the wheel; clients send 'spin' / 'nudge' and draw from the replicated state (angle, spinning, result).
// Shared with the wheel gym (gyms/digwheel.html, #97). Tuning: DIG_DEFAULTS.wheel (web/game/graveDig.js).
//
// Curses (#108): every punishment it lands on (Chaser, Clinger, Mimic) curses the wheel for the rest of the night: that
// slice grows by curseAdd (+6) and gets a skull; Empty adds a smaller curse (+3). The count shows at once (state.curses,
// replicated with the rest of the state); the slice grows from the next spin, so the wheel doesn't shift under the
// pointer the moment it stops. reset() (dig again) keeps the curses: only a new night clears them (clearCurses()).

// Segment order round the wheel (clockwise from the pointer at angle 0). Sizes come from the weights.
export const OUTCOMES = ['body', 'chaser', 'loot', 'empty', 'clinger', 'mimic'];
export const OUTCOME_INFO = {
  body:    { label: 'Body',    colour: '#5f8f4e', banner: 'Fresh: Body!',         kind: 'win' },
  loot:    { label: 'Loot',    colour: '#d8a630', banner: 'JACKPOT: Loot!',       kind: 'win' },
  empty:   { label: 'Empty',   colour: '#6d6a66', banner: 'Bust: Empty!',         kind: 'bust' },
  chaser:  { label: 'Chaser',  colour: '#a3332c', banner: 'Punishment: Chaser!',  kind: 'creature' },
  clinger: { label: 'Clinger', colour: '#7a3f8c', banner: 'Punishment: Clinger!', kind: 'creature' },
  mimic:   { label: 'Body?',   colour: '#2f6d86', banner: 'Body?',                kind: 'mimic' }, // #101: it passes for a body (the banner wobbles)
};

export const WHEEL_DEFAULTS = {
  spin: 7,          // seconds of a spin with no nudges; the grave is fully dug when it stops
  turns: 4,         // whole turns a spin makes before the landing (plus the part turn to the landing)
  nudge: 0.3,       // each nudge cuts the time the wheel has left by this fraction
  maxNudges: 3,     // nudges per spin
  strokeEvery: 0.7, // a shovel sound every this many seconds while it spins
  weights: { body: 40, loot: 15, empty: 15, chaser: 12, clinger: 10, mimic: 8 },
  curseAdd: { chaser: 6, clinger: 6, mimic: 6, empty: 3 }, // weight each curse adds to its slice (#108)
};
const noCurses = () => Object.fromEntries(OUTCOMES.map((id) => [id, 0]));

const TAU = Math.PI * 2;
const mod = (a, m = TAU) => ((a % m) + m) % m;

/** Segments [{ id, a0, a1 }] in wheel-local angle (radians), sized by weight; zero-weight outcomes are left out. */
export function segments(weights) {
  const ids = OUTCOMES.filter((id) => (weights[id] || 0) > 0);
  const total = ids.reduce((s, id) => s + weights[id], 0) || 1;
  let a = 0;
  return ids.map((id) => { const a0 = a; a += (weights[id] / total) * TAU; return { id, a0, a1: a }; });
}
/** The outcome under the pointer for a wheel turned by `angle`. */
export function outcomeAt(segs, angle) {
  const p = mod(-angle);
  return (segs.find((s) => p >= s.a0 && p < s.a1) || segs[segs.length - 1])?.id ?? 'body';
}

/**
 * Slice weights: base + curses in force (#108: each curse adds curseAdd[id]; `pending`, the curse that just landed, waits
 * for the next spin) - the curses Salt Pouches cancel (#110, most-stacked first) - then the charms' multipliers (#110).
 */
export function wheelWeights(base, curses = {}, curseAdd = {}, mods = null, pending = null) {
  const n = {};
  for (const id of OUTCOMES) n[id] = Math.max(0, (curses[id] || 0) - (pending === id ? 1 : 0));
  for (let salt = mods?.salt || 0; salt > 0; salt--) {
    const k = OUTCOMES.reduce((x, y) => (n[y] > n[x] ? y : x));
    if (!n[k]) break;
    n[k]--;
  }
  const w = {};
  for (const id of OUTCOMES) {
    let v = (base[id] || 0) + n[id] * (curseAdd[id] || 0);
    if (mods?.mult?.[id] != null) v *= mods.mult[id];
    w[id] = Math.round(v * 100) / 100;
  }
  return w;
}

export class DigWheel {
  /** @param p tuning (WHEEL_DEFAULTS)  @param rng () => [0,1)  @param force an outcome to always land on (?wheel=) */
  constructor(p = {}, { rng = Math.random, force = null } = {}) {
    this.p = { ...WHEEL_DEFAULTS, ...p, weights: { ...WHEEL_DEFAULTS.weights, ...(p.weights || {}) },
      curseAdd: { ...WHEEL_DEFAULTS.curseAdd, ...(p.curseAdd || {}) } };
    this.rng = rng; this.force = force && OUTCOMES.includes(force) ? force : null;
    this.state = { angle: 0, vel: 0, spinning: false, result: null, nudges: 0, t: 0, left: 0, progress: 0,
      curses: noCurses(), curseCount: 0, pendingCurse: null };
    this.decel = 0; this.target = 0;
    this.mods = null; // charms and curses (#110, web/game/charms.js wheelMods): { weights, nudges, dowse } or null
  }
  /** Slice weights now: the base weights plus the curses already in force (a curse just landed waits for the next spin),
   *  through the spinner's charms (#110: `mods` from charmMods; Salt Pouch cancels curses, multipliers resize slices). */
  get weights() { return wheelWeights(this.p.weights, this.state.curses, this.p.curseAdd, this.mods, this.state.pendingCurse); }
  get maxNudges() { return this.p.maxNudges + (this.mods?.nudges || 0); }
  get segs() { return segments(this.weights); }
  /** Curse the wheel for the night with this outcome (host). Returns true if it was a cursing outcome. */
  curse(id) {
    if (!this.p.curseAdd[id]) return false;
    const s = this.state; s.curses[id]++; s.curseCount++; s.pendingCurse = id;
    return true;
  }
  clearCurses() { Object.assign(this.state, { curses: noCurses(), curseCount: 0, pendingCurse: null }); }
  /** What it would land on right now (the host's prediction; changes with nudges). */
  get landing() { return outcomeAt(this.segs, this.state.spinning ? this.target : this.state.angle); }

  /** Start a spin (host). Returns false if it's already spinning. */
  spin(spinTime = this.p.spin, turns = this.p.turns) {
    const s = this.state;
    if (s.spinning) return false;
    s.pendingCurse = null; // last landing's curse is in force from this spin
    const segs = this.segs;
    // Where on the wheel it lands: uniform round the rim (so a segment's share is its weight), or inside the forced one.
    const want = this._want(segs);
    const L = want ? want.a0 + (want.a1 - want.a0) * (0.15 + 0.7 * this.rng()) : this.rng() * TAU;
    const D = turns * TAU + mod(-L - s.angle);
    s.vel = 2 * D / spinTime; this.decel = s.vel / spinTime; this.target = s.angle + D;
    Object.assign(s, { spinning: true, result: null, nudges: 0, t: 0, left: spinTime, progress: 0 });
    return true;
  }
  /** A click while it spins (host): it slows down sooner. Returns false if it did nothing. */
  nudge() {
    const s = this.state;
    if (!s.spinning || s.nudges >= this.maxNudges || s.vel <= 0) return false;
    s.nudges++;
    const left = Math.max(0.4, s.left * (1 - this.p.nudge));
    let d = s.vel * left / 2;
    const want = this._want(this.segs);
    if (want) { // forced: the nearest landing inside the forced segment at or before the new stop (else the next one after)
      const c = (want.a0 + want.a1) / 2, first = mod(-c - s.angle);
      const k = Math.floor((d - first) / TAU);
      d = first + Math.max(0, k) * TAU; if (d < 0.05) d += TAU;
    }
    this.target = s.angle + d; this.decel = s.vel * s.vel / (2 * d); s.left = 2 * d / s.vel;
    return true;
  }
  _want(segs) { return this.force ? segs.find((g) => g.id === this.force) || null : null; }

  /** Step (host). Returns the result on the step it stops, else null. */
  step(dt) {
    const s = this.state;
    if (!s.spinning) return null;
    s.t += dt;
    s.vel = Math.max(0, s.vel - this.decel * dt);
    s.angle = Math.min(this.target, s.angle + s.vel * dt);
    s.left = s.vel / (this.decel || 1);
    s.progress = Math.max(s.progress, Math.min(1, s.t / (s.t + s.left)));
    if (s.vel <= 1e-4 || s.angle >= this.target - 1e-6) {
      s.angle = mod(this.target); s.vel = 0; s.spinning = false; s.progress = 1; s.left = 0;
      s.result = this.force || outcomeAt(this.segs, s.angle);
      this.curse(s.result);
      return s.result;
    }
    return null;
  }
  reset() { Object.assign(this.state, { vel: 0, spinning: false, result: null, nudges: 0, t: 0, left: 0, progress: 0, pendingCurse: null }); }
}

/** Draw the wheel into a 2D canvas: coloured, labelled segments, the pointer at the top. `glow`: an outcome whose slice
 *  glows (the Dowsing Rod charm, #110: where it will land, while it spins). `curses`: a skull per curse on a slice (#108). */
export function drawWheel(ctx, { angle = 0, weights, result = null, spinning = false, curses = null, glow = null }) {
  const { width: W, height: H } = ctx.canvas, r = Math.min(W, H) / 2 - 10, cx = W / 2, cy = H / 2 + 6;
  ctx.clearRect(0, 0, W, H);
  const segs = segments(weights);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
  for (const g of segs) {
    // Wheel-local angle 0 is at the top, clockwise; canvas angle 0 is +x, so shift by -90°.
    const a0 = g.a0 - Math.PI / 2, a1 = g.a1 - Math.PI / 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, a0, a1); ctx.closePath();
    ctx.fillStyle = OUTCOME_INFO[g.id].colour; ctx.globalAlpha = !spinning && result && result !== g.id ? 0.45 : 1; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = '#1a1612'; ctx.lineWidth = 2; ctx.stroke();
    if (glow === g.id) {
      const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 110);
      ctx.save(); ctx.globalAlpha = 0.35 + 0.35 * pulse; ctx.fillStyle = '#fff6c0'; ctx.fill();
      ctx.globalAlpha = 1; ctx.shadowColor = '#fff0a0'; ctx.shadowBlur = 18; ctx.strokeStyle = '#fff0a0'; ctx.lineWidth = 5; ctx.stroke(); ctx.restore();
    }
    if (g.a1 - g.a0 > 0.18) {
      ctx.save(); ctx.rotate((a0 + a1) / 2); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(r * 0.13)}px system-ui, sans-serif`;
      ctx.shadowColor = '#000'; ctx.shadowBlur = 3; ctx.fillText(OUTCOME_INFO[g.id].label, r - 8, 0); ctx.restore();
    }
    const n = curses?.[g.id] || 0; // a skull per curse on this slice (#108), stepping in from the rim
    if (n > 0) {
      const mid = (a0 + a1) / 2, fs = Math.round(r * 0.15);
      ctx.save(); ctx.font = `${fs}px system-ui, "Segoe UI Emoji", "Noto Color Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let i = 0; i < Math.min(n, 4); i++) {
        const rr = r * 0.36, aa = mid + (i - (Math.min(n, 4) - 1) / 2) * Math.min(0.16, (a1 - a0) / (Math.min(n, 4) + 1));
        ctx.save(); ctx.translate(Math.cos(aa) * rr, Math.sin(aa) * rr); ctx.rotate(-angle);
        ctx.fillStyle = '#f3ead8'; ctx.shadowColor = '#000'; ctx.shadowBlur = 4; ctx.fillText('\u2620', 0, 0); ctx.restore();
      }
      if (n > 4) { ctx.save(); ctx.translate(Math.cos(mid) * r * 0.22, Math.sin(mid) * r * 0.22); ctx.rotate(-angle); ctx.fillStyle = '#f3ead8'; ctx.font = `bold ${Math.round(fs * 0.8)}px system-ui`; ctx.fillText(`x${n}`, 0, 0); ctx.restore(); }
      ctx.restore();
    }
  }
  ctx.beginPath(); ctx.arc(0, 0, r * 0.12, 0, TAU); ctx.fillStyle = '#2a2420'; ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3; ctx.stroke();
  // Pointer at the top
  ctx.beginPath(); ctx.moveTo(cx - 11, cy - r - 9); ctx.lineTo(cx + 11, cy - r - 9); ctx.lineTo(cx, cy - r + 14); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
}
