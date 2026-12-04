// Host-side body system: spring grabs, ground-penetration safety and un-sticking.
// Clients send grab/hand/release intents; the host runs step() and broadcasts snapshots.
import { Vector3 } from 'three';
import { RAPIER } from '../physics/rapier.js';
import { isRagdollCollider } from './ragdoll.js';

export const DEFAULT_GRAB_PARAMS = {
  reach: 3.5,            // m, how far you can grab from the eye (bottom of a grave from its edge)
  holdMin: 0.9,          // m, closest hold distance
  holdMax: 1.8,          // m, furthest hold distance
  spring: 1400,          // N/m, grab spring strength
  damping: 90,           // N·s/m, grab spring damping
  maxForce: 2600,        // N, clamp so a snag can't explode the body
  breakDistance: 3.5,    // m, spring snaps if stretched further (you let go)
};

// Carry mode (#71): once a grabbed body is up out of the grave and near you, it hangs from its chest at a fixed
// point in front of you (flat facing only, so looking up or down doesn't swing it). The spring and damping stay,
// so the head and limbs still sway. Tune the look here.
export const CARRY_PARAMS = {
  ahead: 0.9,            // m in front of the player's feet, along the flat facing direction
  up: 1.1,               // m above the player's feet
  heave: 0.85,           // m: look up while carrying to heave it this much higher (over the wagon's side boards)
  heavePitch: [0.12, 0.5], // view pitch (radians up) where the heave starts and where it's full; level or down: no effect
  engage: 1.4,           // m: a grab switches to carrying once its anchor is this close to the carry point
  anchor: 'torso',       // the part the body hangs from while carried
  anchorUp: 0.1,         // m above that part's centre (upper chest)
  spring: 1600,          // N/m: the chest's spring to the hold point while carried
  damping: 280,          // N·s/m: ...and its damping (more than a drag, so it settles after a stop; limbs still swing)
  lift: 0.55,            // share of the body's weight lifted straight up at the anchor, so the chest doesn't sag
  wallGap: 0.4,          // m: the carry point stops this far short of a wall or fence in front of you (never pushed into it)
  turnRate: 5.0,         // rad/s: when you turn, the carry point swings round your side at most this fast (never through you)
  breakDistance: 5.0,    // m: a carried body only drops if stretched this far (turning or sprinting never drops it)
  playerRadius: 0.45,    // m: carried parts are kept out of this circle around the player (no clipping into them)
  playerHeight: 1.9,     // m: ...from the feet up to this height
};

export const SAFETY = {
  pinnedSeconds: 2.0,    // grabbed, stretched, not moving for this long => nudge
  pinnedStretch: 0.6,    // m
  pinnedSpeed: 0.35,     // m/s
  fallOutY: -20,         // below this the body is definitely lost => respawn at last safe spot
};

const _p = new Vector3(), _v = new Vector3(), _f = new Vector3(), _t = new Vector3();

export class BodySystem {
  constructor(world, { grab = {}, carry = {} } = {}) {
    this.world = world;
    this.bodies = [];
    this.grabs = new Map(); // playerId -> grab
    this.grab = { ...DEFAULT_GRAB_PARAMS, ...grab };
    this.carry = { ...CARRY_PARAMS, ...carry };
    this.stats = { grabs: 0, drops: 0, unstuck: 0, pushedOut: 0, nudged: 0, maxDepth: 0, depth: 0, fellThrough: 0 };
    this.onEvent = null; // (type, data) => void
  }

  add(ragdoll) { this.bodies.push(ragdoll); return ragdoll; }

  /** Try to grab whatever body part the ray hits. Returns grab info or null. */
  tryGrab(playerId, origin, dir) {
    const ray = new RAPIER.Ray(origin, dir);
    const hit = this.world.castRay(ray, this.grab.reach, true, undefined, undefined, undefined, undefined,
      (c) => isRagdollCollider(c) || c.parent()?.isFixed());
    if (!hit || !isRagdollCollider(hit.collider)) return null;
    const { ragdoll, part } = hit.collider.userData;
    if (ragdoll.locked) return null;
    const point = _p.set(origin.x + dir.x * hit.timeOfImpact, origin.y + dir.y * hit.timeOfImpact, origin.z + dir.z * hit.timeOfImpact);
    // store anchor in the part's local frame
    const t = part.rb.translation(), r = part.rb.rotation();
    const local = point.clone().sub(_t.set(t.x, t.y, t.z)).applyQuaternion(new QuatProxy(r).inv());
    const holdDist = Math.min(this.grab.holdMax, Math.max(this.grab.holdMin, hit.timeOfImpact));
    const g = { playerId, ragdoll, part, local, holdDist, target: point.clone(), stretch: 0, pinnedFor: 0, handVel: new Vector3(), carrying: false, player: null };
    this.grabs.set(playerId, g);
    ragdoll.wake();
    this.stats.grabs++;
    this.onEvent?.('grab', { playerId, body: ragdoll.id, part: part.name });
    return g;
  }

  /** Update the hand target from the player's eye ray (call every tick while held). */
  setHand(playerId, origin, dir, handVel = null) {
    const g = this.grabs.get(playerId);
    if (!g) return;
    g.target.set(origin.x + dir.x * g.holdDist, origin.y + dir.y * g.holdDist, origin.z + dir.z * g.holdDist);
    if (handVel) g.handVel.set(handVel.x, handVel.y, handVel.z);
  }

  /**
   * Update the hand from the player's body as well as the eye (call every tick while held). Until the body is up and
   * near, this is the eye-ray drag (setHand: limb drag, hauling up out of the grave). Once the grab's anchor comes within
   * `engage` of the carry point, the grab re-anchors at the chest and the target pins to the carry point in front of
   * the player's feet, along their flat facing; it stays carried until released.
   * @param feet {x,y,z} the player's feet   @param yaw facing (0 = -z)   @param radius the player's own radius
   */
  setCarry(playerId, origin, dir, handVel, feet, yaw, dt = 1 / 60) {
    const g = this.grabs.get(playerId);
    if (!g) return;
    const C = this.carry;
    const at = (y) => _v.set(feet.x - Math.sin(y) * C.ahead, feet.y + C.up, feet.z - Math.cos(y) * C.ahead);
    g.player = { x: feet.x, y: feet.y, z: feet.z };
    if (!g.carrying && this.anchorWorld(g, _p).distanceTo(at(yaw)) < C.engage) {
      this.startCarry(g);
      const a = this.anchorWorld(g, _p); g.carryYaw = Math.atan2(-(a.x - feet.x), -(a.z - feet.z)); // start from where it is
    }
    if (!g.carrying) { this.setHand(playerId, origin, dir, handVel); return; }
    // Swing the carry point toward the facing at turnRate, the short way round.
    let d = yaw - g.carryYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    g.carryYaw += Math.sign(d) * Math.min(Math.abs(d), C.turnRate * dt);
    // Never push it into a wall: cast from the player's chest toward the carry point and stop short of anything fixed.
    const pitch = Math.asin(Math.max(-1, Math.min(1, dir.y))), [h0, h1] = C.heavePitch;
    const heave = C.heave * Math.max(0, Math.min(1, (pitch - h0) / (h1 - h0)));
    const fx = -Math.sin(g.carryYaw), fz = -Math.cos(g.carryYaw), oy = feet.y + C.up + heave;
    const hit = this.world.castRay(new RAPIER.Ray({ x: feet.x, y: oy, z: feet.z }, { x: fx, y: 0, z: fz }), C.ahead + C.wallGap, true,
      RAPIER.QueryFilterFlags.ONLY_FIXED);
    const reach = hit ? Math.max(0.15, Math.min(C.ahead, hit.timeOfImpact - C.wallGap)) : C.ahead;
    g.target.set(feet.x + fx * reach, oy, feet.z + fz * reach);
    if (handVel) g.handVel.set(handVel.x, handVel.y, handVel.z);
  }

  /** Switch a grab to carrying: re-anchor at the chest. */
  startCarry(g) {
    const part = g.ragdoll.byName?.[this.carry.anchor];
    if (part) { g.part = part; g.local = new Vector3(0, this.carry.anchorUp, 0); }
    g.carrying = true; g.pinnedFor = 0;
    this.onEvent?.('carry', { playerId: g.playerId, body: g.ragdoll.id });
  }

  isCarrying(playerId) { return !!this.grabs.get(playerId)?.carrying; }

  release(playerId) {
    const g = this.grabs.get(playerId);
    if (!g) return;
    this.grabs.delete(playerId);
    this.stats.drops++;
    this.onEvent?.('release', { playerId, body: g.ragdoll.id });
  }

  isDragging(playerId) { return this.grabs.has(playerId); }

  anchorWorld(g, out = new Vector3()) {
    const t = g.part.rb.translation(), r = g.part.rb.rotation();
    return out.copy(g.local).applyQuaternion(new QuatProxy(r)).add(_t.set(t.x, t.y, t.z));
  }

  /** Call once per fixed step BEFORE world.step(). */
  preStep(dt) {
    for (const b of this.bodies) {
      for (const p of b.parts) p.rb.resetForces(false);
      if (!b.locked) b.applyJointTorques();
    }
    for (const g of [...this.grabs.values()]) {
      if (g.ragdoll.locked) { this.release(g.playerId); continue; }
      const a = this.anchorWorld(g, _p);
      const rb = g.part.rb;
      const lv = rb.linvel(), av = rb.angvel(), com = rb.worldCom();
      // velocity of the anchor point = v + w x (p - com)
      const rx = a.x - com.x, ry = a.y - com.y, rz = a.z - com.z;
      _v.set(lv.x + av.y * rz - av.z * ry, lv.y + av.z * rx - av.x * rz, lv.z + av.x * ry - av.y * rx);
      _f.copy(g.target).sub(a);
      g.stretch = _f.length();
      if (g.stretch > (g.carrying ? this.carry.breakDistance : this.grab.breakDistance)) { this.release(g.playerId); continue; }
      // Explicit spring: keep it stable for the effective mass being pulled (a limb drags the rest).
      const m = Math.max(g.part.mass || 1, 0.3 * g.ragdoll.params.mass);
      const k = Math.min(g.carrying ? this.carry.spring : this.grab.spring, 0.25 * m / (dt * dt));
      const c = Math.min(g.carrying ? this.carry.damping : this.grab.damping, 0.8 * m / dt);
      _f.multiplyScalar(k);
      _f.addScaledVector(_v.sub(g.handVel), -c);
      const fl = _f.length();
      if (fl > this.grab.maxForce) _f.multiplyScalar(this.grab.maxForce / fl);
      if (g.carrying) _f.y += this.carry.lift * g.ragdoll.params.mass * 9.81; // hold the chest up; limbs still swing
      rb.addForceAtPoint({ x: _f.x, y: _f.y, z: _f.z }, { x: a.x, y: a.y, z: a.z }, true);
    }
  }

  /** Call once per fixed step AFTER world.step(): penetration push-out and pin nudges. */
  postStep(dt) {
    let depthNow = 0;
    for (const b of this.bodies) {
      if (b.locked) continue;
      for (const p of b.parts) depthNow = Math.max(depthNow, this._depenetrate(b, p));
    }
    this.stats.depth = depthNow;
    this.stats.maxDepth = Math.max(this.stats.maxDepth, depthNow);

    for (const g of this.grabs.values()) if (g.carrying && g.player) this._keepOffPlayer(g);
    for (const g of this.grabs.values()) {
      const pinned = g.stretch > SAFETY.pinnedStretch && g.ragdoll.speed() < SAFETY.pinnedSpeed;
      g.pinnedFor = pinned ? g.pinnedFor + dt : 0;
      if (g.pinnedFor >= SAFETY.pinnedSeconds) { this._nudge(g); g.pinnedFor = 0; }
    }
  }

  /**
   * Ground-penetration safety. If a part's centre is inside static geometry, push it back out
   * along the shortest way and kill the inward velocity. Returns penetration depth (m).
   */
  _depenetrate(b, p) {
    const t = p.rb.translation();
    if (t.y < SAFETY.fallOutY) {
      this.stats.fellThrough++;
      b.translate(p.lastSafe.x - t.x, p.lastSafe.y + 0.3 - t.y, p.lastSafe.z - t.z);
      for (const q of b.parts) { q.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); q.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); }
      this._countUnstuck('fell-out', b);
      return 0;
    }
    const proj = this.world.projectPoint(t, false, RAPIER.QueryFilterFlags.ONLY_FIXED);
    if (!proj) { p.lastSafe.set(t.x, t.y, t.z); return 0; }
    const dx = proj.point.x - t.x, dy = proj.point.y - t.y, dz = proj.point.z - t.z;
    const dist = Math.hypot(dx, dy, dz);
    if (!proj.isInside) {
      if (dist > p.radius * 0.5) p.lastSafe.set(t.x, t.y, t.z);
      return Math.max(0, p.radius - dist);
    }
    // Centre is inside solid ground: deep penetration. Push out to the surface + radius.
    const depth = dist + p.radius;
    let nx = 0, ny = 1, nz = 0;
    if (dist > 1e-4) { nx = dx / dist; ny = dy / dist; nz = dz / dist; }
    let ox = proj.point.x + nx * p.radius, oy = proj.point.y + ny * p.radius, oz = proj.point.z + nz * p.radius;
    // If still inside something after the push (seam between blocks), fall back to the last safe spot.
    const check = this.world.projectPoint({ x: ox, y: oy, z: oz }, false, RAPIER.QueryFilterFlags.ONLY_FIXED);
    if (check && check.isInside) { ox = p.lastSafe.x; oy = p.lastSafe.y + 0.05; oz = p.lastSafe.z; nx = 0; ny = 1; nz = 0; }
    p.rb.setTranslation({ x: ox, y: oy, z: oz }, true);
    const v = p.rb.linvel();
    const vn = v.x * nx + v.y * ny + v.z * nz;
    if (vn < 0) p.rb.setLinvel({ x: v.x - vn * nx, y: v.y - vn * ny, z: v.z - vn * nz }, true);
    this.stats.pushedOut++;
    this._countUnstuck('pushed-out', b, p);
    return depth;
  }

  /** A carried body never swings into its carrier: push parts out of a vertical cylinder round the player. */
  _keepOffPlayer(g) {
    const C = this.carry, P = g.player;
    for (const p of g.ragdoll.parts) {
      const t = p.rb.translation();
      if (t.y < P.y - 0.1 || t.y > P.y + C.playerHeight) continue;
      const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz), min = C.playerRadius + p.radius;
      if (d >= min) continue;
      // Out the shortest way (or straight ahead of the player if right on top of them).
      const nx = d > 1e-4 ? dx / d : 0, nz = d > 1e-4 ? dz / d : 1;
      // ...but never through a wall or fence: stop the push at anything fixed (squeezed against a wall, it stays put).
      let push = min - d;
      const hit = this.world.castRay(new RAPIER.Ray(t, { x: nx, y: 0, z: nz }), push + p.radius, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
      if (hit) push = Math.max(0, hit.timeOfImpact - p.radius);
      if (push <= 1e-4) continue;
      p.rb.setTranslation({ x: t.x + nx * push, y: t.y, z: t.z + nz * push }, true);
      const v = p.rb.linvel(), vn = v.x * nx + v.z * nz;
      if (vn < 0) p.rb.setLinvel({ x: v.x - vn * nx, y: v.y, z: v.z - vn * nz }, true);
      this.stats.keptOff = (this.stats.keptOff || 0) + 1;
    }
  }

  _countUnstuck(kind, b, p) {
    // Count one "un-stuck" per body per 0.5 s burst so a single snag isn't counted every frame.
    const now = performance.now();
    if (!b._lastUnstuck || now - b._lastUnstuck > 500) this.stats.unstuck++;
    b._lastUnstuck = now;
    this.onEvent?.('unstuck', { kind, body: b.id, part: p?.name });
  }

  /** Pinned while dragged: lift the body a bit and hop it toward the hand. */
  _nudge(g) {
    const a = this.anchorWorld(g, _p);
    const dir = _f.copy(g.target).sub(a);
    dir.y = 0;
    const len = dir.length();
    if (len > 1e-3) dir.multiplyScalar(Math.min(0.35, len) / len);
    g.ragdoll.translate(dir.x, 0.25, dir.z);
    for (const p of g.ragdoll.parts) {
      const v = p.rb.linvel();
      p.rb.setLinvel({ x: v.x * 0.2, y: Math.max(v.y, 0.8), z: v.z * 0.2 }, true);
    }
    // If the hop put anything inside geometry, the next postStep pushes it out.
    this.stats.nudged++;
    this._countUnstuck('nudged', g.ragdoll);
  }

  resetStats() { for (const k in this.stats) this.stats[k] = 0; }
}

// Minimal quaternion wrapper for applyQuaternion with Rapier rotations.
class QuatProxy {
  constructor(r) { this.x = r.x; this.y = r.y; this.z = r.z; this.w = r.w; }
  inv() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
}
