// Host-side grave dig: the marked grave's dirt fill, its mound, the spoil heap and the coffin lid.
// Players dig with the roulette wheel (#96, web/game/digWheel.js): a click at the grave sends spin(player), and while
// the wheel spins the dirt comes out on its own; a click while it spins sends nudge(player). Where it stops is the
// coffin's outcome (body, loot, empty, chaser, clinger, mimic), rolled here on the host. "Pry held" (setPry) cracks
// the lid. setHeld is an auto-dig used only by tests and stand-ins. The host steps the sim, which owns the progress and
// the physics colliders for the current depth. `state` is the replicated part: a view (the local
// one now, clients later) only renders from it, and the walker reads its footing from surfaceAt().
import { addStaticBox, STATIC_GROUPS } from '../physics/rapier.js';

import { DigWheel, WHEEL_DEFAULTS } from './digWheel.js';
import { SlotMachine } from './slotMachine.js';

// Kinds of grave (#69): each one's clue, and which dig minigame it gets (web/game/digMinigames.js). Dig again moves
// the marked grave on to the next kind, so passes vary; ?grave=fresh (or plain, pauper) picks one.
export const GRAVE_TYPES = {
  plain:  { minigame: 'wheel',  name: 'Old grave',      clue: 'An old headstone' },
  fresh:  { minigame: 'sweet',  name: 'Fresh grave',    clue: 'Fresh flowers on loose earth' },
  pauper: { minigame: 'layers', name: "Pauper's grave", clue: 'No stone, just packed clay and gravel' },
};
export const GRAVE_ORDER = ['plain', 'fresh', 'pauper'];

export const DIG_DEFAULTS = {
  seconds: 20,      // auto-dig only (tests and stand-ins): seconds of holding for the whole grave
  prySeconds: 1.5,  // hold time to crack the lid once the coffin is bare
  steps: 7,         // the dirt drops in this many visible steps
  moundH: 0.4,      // the undug grave's mound
  heapH: 0.75,      // the spoil heap beside the grave when it's all out
  coffin: { l: 1.86, h: 0.4, w: 0.72, wall: 0.04 },
  // The roulette dig wheel (#96): spin time, nudges and the weight (segment size) of each outcome.
  wheel: { ...WHEEL_DEFAULTS, weights: { ...WHEEL_DEFAULTS.weights } },
  reveal: { spin: 2.0, turns: 2 }, // minigame graves (#69): once dug, a quick spin of the wheel decides the coffin
  fastFactor: 4,    // ?dig=fast (testing): spins are this many times shorter
};

export class GraveDig {
  /**
   * @param world Rapier world   @param RAPIER the Rapier module
   * @param pit { cx, cz, hx, hz, depth } the hole in the ground (half-extents), floor at -depth
   * @param opts { seconds, steps, done, fast, wheel, force, rng } done: start fully dug (lid off); fast: ?dig=fast;
   *   force: an outcome the wheel always lands on (?wheel=clinger); rng: random source for the wheel;
   *   variant: 'slots' digs with the slot machine (#111, ?dig=slots) instead of the wheel
   */
  constructor(world, RAPIER, pit, opts = {}) {
    this.world = world; this.RAPIER = RAPIER; this.pit = pit;
    this.p = { ...DIG_DEFAULTS, ...opts, coffin: { ...DIG_DEFAULTS.coffin, ...(opts.coffin || {}) } };
    const c = this.p.coffin;
    this.coffinTop = -pit.depth + c.h;           // lid top
    this.heap = { cx: pit.cx, cz: pit.cz - pit.hz - 0.95, rx: 1.25, rz: 0.75 }; // far (north) side: the approach from the gate stays clear
    this.mound = { cx: pit.cx, cz: pit.cz, rx: pit.hx + 0.25, rz: pit.hz + 0.2 };
    this.p.wheel = { ...DIG_DEFAULTS.wheel, ...(opts.wheel || {}), weights: { ...DIG_DEFAULTS.wheel.weights, ...(opts.wheel?.weights || {}) } };
    // The gambling minigame: the roulette wheel (#96), or the slot machine (#111, variant 'slots'). Same interface.
    this.variant = opts.variant === 'slots' ? 'slots' : 'wheel';
    this.wheel = new (this.variant === 'slots' ? SlotMachine : DigWheel)(this.p.wheel, { rng: opts.rng, force: opts.force });
    this.type = GRAVE_TYPES[opts.type] ? opts.type : 'plain';
    this.state = { type: this.type, progress: opts.done ? 1 : 0, level: 0, lidOn: !opts.done, digging: false, lid: opts.done ? 1 : 0, prying: false, strokes: 0,
      wheel: this.wheel.state, outcome: null };
    this.time = 0; this.lastStroke = -99;
    this.modsFor = null;   // (playerId) => wheel mods (#110 charms + curses) for the player who spins, or null
    this.onResult = null;  // (outcome) => void: the wheel stopped on an outcome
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

  /** The dig minigame of this grave's kind: 'wheel' | 'sweet' | 'layers'. */
  get minigame() { return GRAVE_TYPES[this.type].minigame; }
  /** The next pass is another kind of grave (#69). Call with the grave reset. */
  setType(type) { if (GRAVE_TYPES[type]) { this.type = type; this.state.type = type; } }
  /** Dirt thrown out by a minigame stroke (host): `add` is the fraction of the grave the client's judged click dug.
   *  When that finishes the grave, the wheel gives a quick spin to decide the coffin. Returns the progress added. */
  stroke(playerId, add) {
    if (this.done || this.minigame === 'wheel') return 0;
    const before = this.state.progress;
    this.state.strokes++; this.lastStroke = this.time;
    this._advance(Math.max(0, Math.min(1, +add || 0)));
    if (this.done) { const r = this.p.reveal; if (this.modsFor) this.wheel.mods = this.modsFor(playerId) || null; this.wheel.spin(r.spin / (this.p.fast ? this.p.fastFactor : 1), r.turns); }
    return this.state.progress - before;
  }
  get spinTime() { return this.p.wheel.spin / (this.p.fast ? this.p.fastFactor : 1); }
  /** A click at the grave (host): start the wheel. Returns true if it started. */
  spin(playerId) {
    if (this.done || this.wheel.state.spinning || this.minigame !== 'wheel') return false;
    if (this.modsFor) this.wheel.mods = this.modsFor(playerId) || null; // the spinner's charms tilt the wheel
    this.wheel.spin(this.spinTime); this.lastStroke = this.time; this.state.strokes++;
    return true;
  }
  /** A click while the wheel spins (host): it stops sooner. */
  nudge(playerId) { return this.wheel.nudge(); }
  get spinning() { return this.wheel.state.spinning; }
  /** A click at the grave, either way (host): spin if it's still, nudge if it's spinning. Returns 'spin' | 'nudge' | null. */
  click(playerId) { return this.spinning ? (this.nudge(playerId) ? 'nudge' : null) : this.spin(playerId) ? 'spin' : null; }

  /** Auto-dig (tests and stand-ins only): progress at 1/seconds per second while held. */
  setHeld(playerId, held) { if (held) this.held.add(playerId); else this.held.delete(playerId); }

  /** A player holds or lets go of the pry input (host only). Does nothing until the coffin is bare. */
  setPry(playerId, held) { if (held) this.pry.add(playerId); else this.pry.delete(playerId); }
  get canPry() { return this.done && this.state.lidOn && !this.wheel.state.spinning; }

  /** One host step. */
  step(dt) {
    const s = this.state;
    s.prying = this.pry.size > 0 && this.canPry;
    if (s.prying) {
      s.lid = Math.min(1, s.lid + dt / this.p.prySeconds);
      if (s.lid >= 1) { this.removeLid(); s.prying = false; this.onLidOff?.(); }
    }
    this.time += dt;
    const w = this.wheel.state;
    if (w.spinning) {
      const res = this.wheel.step(dt);
      if (this.time - this.lastStroke >= this.p.wheel.strokeEvery) { s.strokes++; this.lastStroke = this.time; } // shovel sounds
      this._advance(Math.max(0, w.progress - s.progress));
      if (res) { s.outcome = res; this._advance(1); this.onResult?.(res); }
    }
    s.digging = !this.done && (this.held.size > 0 || w.spinning || this.time - this.lastStroke < 1.0);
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
    Object.assign(this.state, { progress: 0, lidOn: true, digging: false, lid: 0, prying: false, outcome: null });
    this.wheel.reset();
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
