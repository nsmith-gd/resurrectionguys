// Dig minigame variants (#69), picked by the kind of grave (GRAVE_TYPES in web/game/graveDig.js):
//   plain grave (an old headstone)      -> the roulette wheel (#96): one click spins it and it digs while it turns
//   fresh grave (flowers, loose earth)  -> Sweet spot: a marker sweeps a bar; click while it's in the gold patch, which
//                                          jumps somewhere new after every hit
//   pauper's grave (no stone, clay)     -> Layers: three stacked bars (topsoil, clay, gravel), one per layer, each
//                                          faster than the last; stop the marker in the gold to break through
// Each is short (a few seconds) and all feed the same dig progress: the client judges a click and sends the dirt it
// throws out (a fraction of the grave) to the host's dig sim, GraveDig.stroke(). When the grave's dug the wheel still
// gives a quick spin to decide what's in the coffin.

export const MINIGAME_DEFAULTS = {
  sweet: { hits: 5, sweep: 0.75, zone: 0.24, shrink: 0.02, faster: 0.08, stumble: 0.4 },
  layers: { names: ['Topsoil', 'Clay', 'Gravel'], sweep: [0.8, 0.62, 0.5], zone: [0.3, 0.26, 0.22], chip: 1 / 3, stumble: 0.3 },
};

class Sweeper {
  constructor() { this.x = 0; this.dir = 1; this.lock = 0; this.last = null; }
  get locked() { return this.lock > 0; }
  _sweep(dt, sweep) {
    if (this.lock > 0) { this.lock = Math.max(0, this.lock - dt); return; }
    this.x += this.dir * dt / sweep;
    if (this.x > 1) { this.x = 2 - this.x; this.dir = -1; }
    if (this.x < 0) { this.x = -this.x; this.dir = 1; }
  }
}

/** Sweet spot: hit the gold patch; it moves (and narrows a little) after every hit. */
export class SweetSpot extends Sweeper {
  constructor(p = {}, rng = Math.random) { super(); this.p = { ...MINIGAME_DEFAULTS.sweet, ...p }; this.rng = rng; this.reset(); }
  get id() { return 'sweet'; }
  reset() { this.x = 0; this.dir = 1; this.lock = 0; this.last = null; this.hitsDone = 0; this.width = this.p.zone; this._place(); }
  _place() { const w = this.width; let c; do { c = w / 2 + this.rng() * (1 - w); } while (this.center !== undefined && Math.abs(c - this.center) < 0.25); this.center = c; }
  get zone() { return [this.center - this.width / 2, this.center + this.width / 2]; }
  judge(x = this.x) { const [a, b] = this.zone; return x >= a && x <= b ? 'hit' : 'miss'; }
  update(dt) { this._sweep(dt, this.p.sweep / (1 + this.p.faster * this.hitsDone)); }
  /** A click: { q: 'hit'|'miss', add: fraction of the grave } or null while stumbling. */
  click() {
    if (this.lock > 0) return null;
    const q = this.judge(); let add = 0;
    if (q === 'hit') { add = 1 / this.p.hits; this.hitsDone++; this.width = Math.max(0.12, this.width - this.p.shrink); this._place(); }
    else this.lock = this.p.stumble;
    this.last = { q, add, at: performance.now() };
    return { q, add };
  }
  label(pct) { return this.locked ? `Missed! (${pct}%)` : `Click in the gold patch: it moves after every hit (${pct}%)`; }
  draw(ctx) {
    const { width: W, height: H } = ctx.canvas; ctx.clearRect(0, 0, W, H);
    const y = H / 2 - 14, h = 28, x0 = 10, w = W - 20, [a, b] = this.zone;
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x0, y, w, h);
    ctx.fillStyle = '#f2a144'; ctx.fillRect(x0 + a * w, y, (b - a) * w, h);
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2; ctx.strokeRect(x0, y, w, h);
    ctx.fillStyle = this.locked ? '#c0504a' : this.judge() === 'hit' ? '#fff' : '#e2d9c2';
    ctx.fillRect(x0 + this.x * w - 3, y - 6, 6, h + 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`Sweet spot · ${this.hitsDone}/${this.p.hits}`, W / 2, y - 12);
  }
}

/** Layers: three stacked bars; stop each one's marker in its gold to break through that layer. */
export class Layers extends Sweeper {
  constructor(p = {}, rng = Math.random) { super(); this.p = { ...MINIGAME_DEFAULTS.layers, ...p }; this.rng = rng; this.reset(); }
  get id() { return 'layers'; }
  reset() {
    this.x = 0; this.dir = 1; this.lock = 0; this.last = null; this.layer = 0; this.dug = 0; // dug: 0..1 of the current layer
    this.centers = this.p.zone.map((z) => z / 2 + this.rng() * (1 - z));
  }
  get count() { return this.p.names.length; }
  get zone() { const z = this.p.zone[this.layer] ?? 0.2, c = this.centers[this.layer] ?? 0.5; return [c - z / 2, c + z / 2]; }
  judge(x = this.x) { const [a, b] = this.zone; return x >= a && x <= b ? 'hit' : 'miss'; }
  update(dt) { if (this.layer < this.count) this._sweep(dt, this.p.sweep[this.layer]); }
  click() {
    if (this.lock > 0 || this.layer >= this.count) return null;
    const q = this.judge(), part = q === 'hit' ? 1 - this.dug : Math.min(this.p.chip, 1 - this.dug);
    this.dug += part;
    if (q === 'miss') this.lock = this.p.stumble;
    if (this.dug >= 1 - 1e-9) { this.layer++; this.dug = 0; this.x = 0; this.dir = 1; }
    const add = part / this.count;
    this.last = { q, add, at: performance.now() };
    return { q, add };
  }
  label(pct) { const n = this.p.names[Math.min(this.layer, this.count - 1)]; return this.locked ? `Chipped it. (${pct}%)` : `${n}: stop the marker in the gold to break through (${pct}%)`; }
  draw(ctx) {
    const { width: W, height: H } = ctx.canvas; ctx.clearRect(0, 0, W, H);
    const x0 = 10, w = W - 20, h = 26, gap = 10, top = (H - (this.count * h + (this.count - 1) * gap)) / 2;
    for (let i = 0; i < this.count; i++) {
      const y = top + i * (h + gap), z = this.p.zone[i], c = this.centers[i], done = i < this.layer, active = i === this.layer;
      ctx.globalAlpha = done ? 0.35 : active ? 1 : 0.6;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x0, y, w, h);
      if (active && this.dug > 0) { ctx.fillStyle = 'rgba(160,120,80,.6)'; ctx.fillRect(x0, y, w * this.dug, h); }
      ctx.fillStyle = done ? '#5f8f4e' : '#f2a144'; ctx.fillRect(x0 + (c - z / 2) * w, y, z * w, h);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = active ? 2 : 1; ctx.strokeRect(x0, y, w, h);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(this.p.names[i] + (done ? ' ✓' : ''), x0 + 5, y + 17);
      if (active) { ctx.fillStyle = this.locked ? '#c0504a' : this.judge() === 'hit' ? '#fff' : '#e2d9c2'; ctx.fillRect(x0 + this.x * w - 3, y - 4, 6, h + 8); }
    }
    ctx.globalAlpha = 1;
  }
}

/** The client-side minigame for a grave's minigame id ('wheel' has none: the wheel is the dig). */
export function makeMinigame(id, p = {}, rng) {
  if (id === 'sweet') return new SweetSpot(p.sweet, rng);
  if (id === 'layers') return new Layers(p.layers, rng);
  return null;
}
