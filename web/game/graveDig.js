// Host-side grave dig: the marked grave's dirt fill, its mound, the spoil heap and the coffin lid.
// Players dig with timed shovel strokes (#67): each click is judged on the client's timing meter (web/game/digTiming.js)
// and sent as stroke(player, 'perfect' | 'good' | 'miss'); a better stroke throws out more dirt. "Pry held" (setPry)
// cracks the lid. setHeld is an auto-dig used only by tests and stand-ins. The host steps the sim, which owns the progress and
// the physics colliders for the current depth. `state` is the replicated part: a view (the local
// one now, clients later) only renders from it, and the walker reads its footing from surfaceAt().
import { addStaticBox, STATIC_GROUPS } from '../physics/rapier.js';

// How long a dig takes, all in one place (#68). The director asked for about a quarter of the old 20 s hold:
// tests/dig.test.cjs measures a full dig for a sharp, an average and a careless player and prints the times.
export const DIG_TUNING = {
  strokes: { perfect: 4, good: 6, miss: 60 }, // strokes of one kind that would dig a whole grave on their own
  sweep: 0.5,        // seconds for the timing marker to cross the track before any streak
  faster: 0.12,      // each hit in a row speeds the marker up by this much (x1.12, x1.24, ...)
  maxSpeed: 2.0,     // fastest the streak gets (x2)
  zone: 0.32,        // width of the gold "good" zone, as a fraction of the track
  perfect: 0.08,     // width of the bright "perfect" strip in its middle
  stumble: 0.8,      // a miss: the shovel glances off and the meter stops for this long (seconds)
  fast: 4,           // ?dig=fast (testing): each stroke digs this many times as much
};

export const DIG_DEFAULTS = {
  seconds: 20,      // auto-dig only (tests and stand-ins): seconds of holding for the whole grave
  prySeconds: 1.5,  // hold time to crack the lid once the coffin is bare
  steps: 7,         // the dirt drops in this many visible steps
  moundH: 0.4,      // the undug grave's mound
  heapH: 0.75,      // the spoil heap beside the grave when it's all out
  coffin: { l: 1.86, h: 0.4, w: 0.72, wall: 0.04 },
  // The shovel timing meter (#67), from DIG_TUNING: a marker sweeps across a track; click while it's in the gold zone.
  timing: {
    sweep: DIG_TUNING.sweep, faster: DIG_TUNING.faster, maxSpeed: DIG_TUNING.maxSpeed,
    zone: DIG_TUNING.zone, perfect: DIG_TUNING.perfect, stumble: DIG_TUNING.stumble,
    gain: Object.fromEntries(Object.entries(DIG_TUNING.strokes).map(([k, n]) => [k, 1 / n])), // fraction of the grave per stroke
    busy: 1.0,         // the player counts as digging (sound, crosshair) for this long after a stroke
  },
};

export class GraveDig {
  /**
   * @param world Rapier world   @param RAPIER the Rapier module
   * @param pit { cx, cz, hx, hz, depth } the hole in the ground (half-extents), floor at -depth
   * @param opts { seconds, steps, done, fast } done: start fully dug (lid off); fast: ?dig=fast strokes
   */
  constructor(world, RAPIER, pit, opts = {}) {
    this.world = world; this.RAPIER = RAPIER; this.pit = pit;
    this.p = { ...DIG_DEFAULTS, ...opts, coffin: { ...DIG_DEFAULTS.coffin, ...(opts.coffin || {}) } };
    const c = this.p.coffin;
    this.coffinTop = -pit.depth + c.h;           // lid top
    this.heap = { cx: pit.cx, cz: pit.cz - pit.hz - 0.95, rx: 1.25, rz: 0.75 }; // far (north) side: the approach from the gate stays clear
    this.mound = { cx: pit.cx, cz: pit.cz, rx: pit.hx + 0.25, rz: pit.hz + 0.2 };
    this.p.timing = { ...DIG_DEFAULTS.timing, ...(opts.timing || {}), gain: { ...DIG_DEFAULTS.timing.gain, ...(opts.timing?.gain || {}) } };
    this.state = { progress: opts.done ? 1 : 0, level: 0, lidOn: !opts.done, digging: false, lid: opts.done ? 1 : 0, prying: false, strokes: 0 };
    this.time = 0; this.lastStroke = -99;
    this.held = new Set();
    this.pry = new Set();
    this.colliders = { fill: null, mound: null, heap: null, lid: null };
    this._buildCoffin();
    this._apply(this.levelFor(this.state.progress));
    this.onStep = null;    // (level, steps) => void
    this.onLidOff = null;  // () => void: the lid came off (the body is freed)
  }

  get steps() { return this.p.steps; }
  get done() { return this.state.level >= this.p.steps; }
  levelFor(progress) { return Math.min(this.p.steps, Math.floor(progress * this.p.steps + 1e-9)); }

  /** Top of the dirt fill at a level (0 = flush with the turf, last = gone, coffin bare). */
  fillTop(level = this.state.level) { return level >= this.p.steps ? null : this.coffinTop * (level / this.p.steps); }
  moundH(level = this.state.level) { return this.p.moundH * Math.max(0, 1 - level / 2); }
  heapH(level = this.state.level) { return this.p.heapH * (level / this.p.steps); }

  /** A player's shovel stroke, judged on their timing meter (host only). Returns the progress it added. */
  stroke(playerId, quality) {
    if (this.done) return 0;
    const add = (this.p.timing.gain[quality] ?? 0) * (this.p.fast ? DIG_TUNING.fast : 1);
    this.state.strokes++; this.lastStroke = this.time;
    this._advance(add);
    return add;
  }

  /** Auto-dig (tests and stand-ins only): progress at 1/seconds per second while held. */
  setHeld(playerId, held) { if (held) this.held.add(playerId); else this.held.delete(playerId); }

  /** A player holds or lets go of the pry input (host only). Does nothing until the coffin is bare. */
  setPry(playerId, held) { if (held) this.pry.add(playerId); else this.pry.delete(playerId); }
  get canPry() { return this.done && this.state.lidOn; }

  /** One host step. */
  step(dt) {
    const s = this.state;
    s.prying = this.pry.size > 0 && this.canPry;
    if (s.prying) {
      s.lid = Math.min(1, s.lid + dt / this.p.prySeconds);
      if (s.lid >= 1) { this.removeLid(); s.prying = false; this.onLidOff?.(); }
    }
    this.time += dt;
    s.digging = !this.done && (this.held.size > 0 || this.time - this.lastStroke < this.p.timing.busy);
    if (this.held.size > 0 && !this.done) this._advance(dt / this.p.seconds);
  }
  _advance(d) {
    const s = this.state;
    s.progress = Math.min(1, s.progress + d);
    const level = this.levelFor(s.progress);
    if (level !== s.level) { this._apply(level); this.onStep?.(level, this.p.steps); }
    if (this.done) s.digging = false;
  }

  /** Lid off (used by the crack-the-lid step and ?dug). */
  removeLid() {
    if (!this.state.lidOn) return;
    this.state.lidOn = false; this.state.lid = 1;
    this._drop('lid');
  }

  /** Dig again (#64): the grave filled back in, lid back on the coffin, nobody digging or prying. */
  reset() {
    this.held.clear(); this.pry.clear();
    Object.assign(this.state, { progress: 0, lidOn: true, digging: false, lid: 0, prying: false });
    this.lastStroke = -99;
    if (!this.colliders.lid) this._addLid();
    this._apply(0);
  }

  /** Walker footing inside the pit footprint at the current state (y of the surface you stand on). */
  surfaceAt(x, z) {
    const top = this.fillTop();
    if (top !== null) return top;
    const c = this.p.coffin, pt = this.pit;
    const onCoffin = Math.abs(x - pt.cx) < c.l / 2 && Math.abs(z - pt.cz) < c.w / 2;
    if (!onCoffin) return -pt.depth;
    return this.state.lidOn ? this.coffinTop : -pt.depth + 0.05;
  }

  /** Mounds as half-ellipsoids { cx, cz, rx, rz, h } for the walker and the view. */
  mounds() {
    const out = [];
    const mh = this.moundH(), hh = this.heapH();
    if (mh > 0.01) out.push({ ...this.mound, h: mh });
    if (hh > 0.01) out.push({ ...this.heap, h: hh });
    return out;
  }

  // ---------- physics (host) ----------
  _drop(k) { if (this.colliders[k]) { this.world.removeRigidBody(this.colliders[k].rb); this.colliders[k] = null; } }
  _hull(m) {
    const pts = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j < 12; j++) {
      const v = (i / 6) * Math.PI / 2, u = (j / 12) * Math.PI * 2;
      pts.push(m.cx + Math.cos(u) * Math.cos(v) * m.rx, Math.sin(v) * m.h, m.cz + Math.sin(u) * Math.cos(v) * m.rz);
    }
    const rb = this.world.createRigidBody(this.RAPIER.RigidBodyDesc.fixed());
    const col = this.world.createCollider(this.RAPIER.ColliderDesc.convexHull(new Float32Array(pts)).setFriction(0.8).setCollisionGroups(STATIC_GROUPS), rb);
    return { rb, col };
  }
  _apply(level) {
    this.state.level = level;
    const pt = this.pit, top = this.fillTop(level);
    this._drop('fill'); this._drop('mound'); this._drop('heap');
    if (top !== null) { // dirt from the pit floor up to the current fill line (covers the coffin until the last step)
      const bottom = -pt.depth;
      this.colliders.fill = addStaticBox(this.world, { x: pt.cx, y: (top + bottom) / 2, z: pt.cz }, { x: pt.hx, y: (top - bottom) / 2, z: pt.hz });
    }
    const mh = this.moundH(level), hh = this.heapH(level);
    if (mh > 0.01) this.colliders.mound = this._hull({ ...this.mound, h: mh });
    if (hh > 0.01) this.colliders.heap = this._hull({ ...this.heap, h: hh });
  }
  _buildCoffin() {
    const pt = this.pit, c = this.p.coffin, y0 = -pt.depth, W = c.wall;
    const box = (x, y, z, hx, hy, hz) => addStaticBox(this.world, { x: pt.cx + x, y, z: pt.cz + z }, { x: hx, y: hy, z: hz });
    box(0, y0 + W / 2, 0, c.l / 2, W / 2, c.w / 2);                                     // bottom
    for (const s of [-1, 1]) box(0, y0 + c.h / 2, s * (c.w / 2 - W / 2), c.l / 2, c.h / 2, W / 2); // long sides
    for (const s of [-1, 1]) box(s * (c.l / 2 - W / 2), y0 + c.h / 2, 0, W / 2, c.h / 2, c.w / 2); // head and foot
    if (this.state.lidOn) this._addLid();
  }
  _addLid() {
    const pt = this.pit, c = this.p.coffin, W = c.wall;
    this.colliders.lid = addStaticBox(this.world, { x: pt.cx, y: this.coffinTop - W / 2, z: pt.cz }, { x: c.l / 2, y: W / 2, z: c.w / 2 });
  }
}
