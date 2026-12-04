// Host-side grave dig: the marked grave's dirt fill, its mound, the spoil heap and the coffin lid.
// Digging is a timing game (director's note after playtest 1): standing at the grave, a marker sweeps a bar;
// click while it's in the gold zone for a full shovel, anywhere else for half a shovel and a fumble. A run of
// good clicks speeds the marker up, so good diggers finish in about half the time of button-mashers.
// Players send intents: setActive (at the grave), shovel (a click), setPry (E held); setHeld is a scripted
// perfect digger for tests and bots. The host steps the sim, which owns the markers, the progress and
// the physics colliders for the current depth. `state` is the replicated part: a view (the local
// one now, clients later) only renders from it, and the walker reads its footing from surfaceAt().
import { addStaticBox, STATIC_GROUPS } from '../physics/rapier.js';

export const DIG_DEFAULTS = {
  shovels: 12,      // full shovels from untouched to the coffin exposed (?dig=fast: 2)
  sweep: 1.1,       // s for the marker to cross the bar
  zoneW: 0.2,       // the gold zone's width (fraction of the bar); it moves after every click
  goodSwing: 0.3,   // s the shovel swing takes after a good click before the marker runs again
  badSwing: 0.8,    // ...and after a bad click (a fumble)
  streakSpeed: 0.08, streakMax: 5, // each good click in a row makes the marker 8% quicker, up to 40%
  prySeconds: 1.5,  // hold time to crack the lid once the coffin is bare
  steps: 6,         // the dirt drops in this many visible steps (two full shovels each)
  moundH: 0.4,      // the undug grave's mound
  heapH: 0.75,      // the spoil heap beside the grave when it's all out
  coffin: { l: 1.86, h: 0.4, w: 0.72, wall: 0.04 },
};

export class GraveDig {
  /**
   * @param world Rapier world   @param RAPIER the Rapier module
   * @param pit { cx, cz, hx, hz, depth } the hole in the ground (half-extents), floor at -depth
   * @param opts { shovels, steps, done } done: start fully dug (lid off)
   */
  constructor(world, RAPIER, pit, opts = {}) {
    this.world = world; this.RAPIER = RAPIER; this.pit = pit;
    this.p = { ...DIG_DEFAULTS, ...opts, coffin: { ...DIG_DEFAULTS.coffin, ...(opts.coffin || {}) } };
    const c = this.p.coffin;
    this.coffinTop = -pit.depth + c.h;           // lid top
    this.heap = { cx: pit.cx, cz: pit.cz - pit.hz - 0.95, rx: 1.25, rz: 0.75 }; // far (north) side: the approach from the gate stays clear
    this.mound = { cx: pit.cx, cz: pit.cz, rx: pit.hx + 0.25, rz: pit.hz + 0.2 };
    this.state = { progress: opts.done ? 1 : 0, level: 0, lidOn: !opts.done, digging: false, lid: opts.done ? 1 : 0, prying: false };
    this.held = new Set();          // scripted perfect diggers (tests, bots)
    this.pry = new Set();
    this.rigs = new Map();          // playerId -> the timing marker of a player at the grave
    this.state.players = {};        // replicated view of the rigs
    this._seed = 12345;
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

  /** Scripted digger: while held, this player clicks every time the marker is in the gold zone. */
  setHeld(playerId, held) { if (held) this.held.add(playerId); else { this.held.delete(playerId); if (this.rigs.has(playerId)) this.rig(playerId).active = false; } }

  _rand() { this._seed = (this._seed * 16807) % 2147483647; return this._seed / 2147483647; }
  _newZone(r) { r.zone = 0.3 + this._rand() * (0.85 - this.p.zoneW - 0.3); r.t = 0; }
  rig(playerId) {
    let r = this.rigs.get(playerId);
    if (!r) {
      r = { active: false, t: 0, zone: 0.5, swing: 0, streak: 0, last: null, sinceClick: 99, good: 0, bad: 0 };
      this._newZone(r); this.rigs.set(playerId, r); this.state.players[playerId] = r;
    }
    return r;
  }
  /** The player is (or isn't) at the grave, ready to dig: their marker runs only while they are. */
  setActive(playerId, active) {
    const r = this.rig(playerId);
    if (r.active && !active) { r.streak = 0; this._newZone(r); r.swing = 0; }
    r.active = active && !this.done;
  }
  /** Sweep time for this player's marker right now (quicker with a run of good clicks). */
  sweepFor(r) { return this.p.sweep * (1 - this.p.streakSpeed * Math.min(r.streak, this.p.streakMax)); }
  inZone(r) { return r.t >= r.zone && r.t <= r.zone + this.p.zoneW; }
  /** A click. Returns 'good' (full shovel), 'bad' (half), or null if it didn't count (not at the grave, mid-swing). */
  shovel(playerId) {
    const r = this.rig(playerId);
    if (!r.active || r.swing > 0 || this.done) return null;
    const good = this.inZone(r);
    r.last = good ? 'good' : 'bad'; r.sinceClick = 0;
    if (good) { r.streak++; r.good++; } else { r.streak = 0; r.bad++; }
    r.swing = good ? this.p.goodSwing : this.p.badSwing;
    this._add((good ? 1 : 0.5) / this.p.shovels);
    return r.last;
  }
  _add(frac) {
    const s = this.state;
    s.progress = Math.min(1, s.progress + frac + 1e-9);
    const level = this.levelFor(s.progress);
    if (level !== s.level) { this._apply(level); this.onStep?.(level, this.p.steps); }
    if (this.done) for (const r of this.rigs.values()) r.active = false;
  }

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
    for (const id of this.held) this.rig(id).active = !this.done;
    let digging = false;
    for (const [id, r] of this.rigs) {
      r.sinceClick += dt;
      if (!r.active) continue;
      if (r.sinceClick < 1.2) digging = true; // clicked recently: shovel noise, breathing
      if (r.swing > 0) { r.swing -= dt; if (r.swing <= 0) { r.swing = 0; this._newZone(r); } continue; }
      r.t += dt / this.sweepFor(r);
      if (r.t >= 1) { r.last = 'miss'; r.streak = 0; this._newZone(r); continue; } // ran off the end: no shovel
      if (this.held.has(id) && r.t >= r.zone + this.p.zoneW / 2) this.shovel(id);
    }
    s.digging = digging && !this.done;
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
    for (const r of this.rigs.values()) { r.active = false; r.streak = 0; r.swing = 0; r.sinceClick = 99; r.last = null; this._newZone(r); }
    Object.assign(this.state, { progress: 0, lidOn: true, digging: false, lid: 0, prying: false });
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
