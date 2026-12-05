// Host-simulated ragdoll body: jointed boxes/capsules in Rapier.
// Everything here runs on the host only; clients render from snapshot().
import { Quaternion, Vector3 } from 'three';
import { RAPIER, BODY_GROUPS } from '../physics/rapier.js';

// Rest layout: standing, facing +Z, feet at y=0. Mass is a share of total body mass.
// shape: box {hx,hy,hz} | capsule {hh,r} (along Y) | ball {r}
export const PARTS = [
  { name: 'pelvis',    pos: [0, 0.95, 0],      shape: { box: [0.16, 0.10, 0.11] }, mass: 0.15 },
  { name: 'torso',     pos: [0, 1.27, 0],      shape: { box: [0.18, 0.20, 0.11] }, mass: 0.30 },
  { name: 'head',      pos: [0, 1.62, 0],      shape: { ball: 0.11 },              mass: 0.08 },
  { name: 'upperArmL', pos: [-0.25, 1.27, 0],  shape: { capsule: [0.12, 0.05] },   mass: 0.03 },
  { name: 'upperArmR', pos: [0.25, 1.27, 0],   shape: { capsule: [0.12, 0.05] },   mass: 0.03 },
  { name: 'forearmL',  pos: [-0.25, 0.93, 0],  shape: { capsule: [0.11, 0.045] },  mass: 0.025 },
  { name: 'forearmR',  pos: [0.25, 0.93, 0],   shape: { capsule: [0.11, 0.045] },  mass: 0.025 },
  { name: 'thighL',    pos: [-0.1, 0.68, 0],   shape: { capsule: [0.17, 0.07] },   mass: 0.10 },
  { name: 'thighR',    pos: [0.1, 0.68, 0],    shape: { capsule: [0.17, 0.07] },   mass: 0.10 },
  { name: 'shinL',     pos: [-0.1, 0.27, 0],   shape: { capsule: [0.17, 0.06] },   mass: 0.055 },
  { name: 'shinR',     pos: [0.1, 0.27, 0],    shape: { capsule: [0.17, 0.06] },   mass: 0.055 },
];

// Joints: parent, child, world-space anchor in rest pose. hinge => knee/elbow with limits.
// cone: soft swing limit (radians) enforced by extra torque.
export const JOINTS = [
  { a: 'pelvis',    b: 'torso',     at: [0, 1.06, 0],      cone: 0.6 },
  { a: 'torso',     b: 'head',      at: [0, 1.50, 0],      cone: 0.7 },
  { a: 'torso',     b: 'upperArmL', at: [-0.25, 1.43, 0],  cone: 2.2 },
  { a: 'torso',     b: 'upperArmR', at: [0.25, 1.43, 0],   cone: 2.2 },
  { a: 'upperArmL', b: 'forearmL',  at: [-0.25, 1.10, 0],  hinge: [-2.4, 0] },
  { a: 'upperArmR', b: 'forearmR',  at: [0.25, 1.10, 0],   hinge: [-2.4, 0] },
  { a: 'pelvis',    b: 'thighL',    at: [-0.1, 0.88, 0],   cone: 1.5 },
  { a: 'pelvis',    b: 'thighR',    at: [0.1, 0.88, 0],    cone: 1.5 },
  { a: 'thighL',    b: 'shinL',     at: [-0.1, 0.47, 0],   hinge: [0, 2.4] },
  { a: 'thighR',    b: 'shinR',     at: [0.1, 0.47, 0],    hinge: [0, 2.4] },
];

// A loot sack (#109): one heavy box, carried the same way as a body (its part is named 'torso', the carry anchor).
export const SACK_PARTS = [
  { name: 'torso', pos: [0, 0, 0], shape: { box: [0.24, 0.28, 0.2] }, mass: 1 }, // 48 x 56 x 40 cm, centred
];

export const DEFAULT_RAGDOLL_PARAMS = {
  mass: 60,          // kg, whole body
  jointStiffness: 20, // 1/s² pull back toward a straight pose (low = limp). Stable up to ~400.
  jointDamping: 4,    // 1/s
};

const _q = new Quaternion(), _q2 = new Quaternion(), _qe = new Quaternion();
const _v = new Vector3(), _axis = new Vector3();

/** Smallest radius-like dimension: how far a part's centre sits from its surface. */
export function partRadius(shape) {
  if (shape.box) return Math.min(...shape.box);
  if (shape.capsule) return shape.capsule[1];
  return shape.ball;
}

export class Ragdoll {
  /**
   * @param world Rapier world (host)
   * @param opts {position:{x,y,z}, rotation: three Quaternion (whole body), params}
   */
  constructor(world, opts = {}) {
    this.world = world;
    this.id = opts.id ?? 'body0';
    this.params = { ...DEFAULT_RAGDOLL_PARAMS, ...(opts.params || {}) };
    this.partDefs = opts.parts || PARTS; this.jointDefs = opts.joints || JOINTS; // a sack: SACK_PARTS, no joints
    this.kind = opts.kind || 'body';
    this.parts = [];
    this.byName = {};
    this.joints = [];
    this.locked = false; // e.g. delivered to wagon: cannot be grabbed
    const pos = new Vector3(...(opts.position ? [opts.position.x, opts.position.y, opts.position.z] : [0, 0, 0]));
    const rot = opts.rotation ? opts.rotation.clone() : new Quaternion();
    this._build(pos, rot);
  }

  _build(origin, rot) {
    const world = this.world;
    for (const p of this.partDefs) {
      const wp = new Vector3(...p.pos).applyQuaternion(rot).add(origin);
      const rb = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(wp.x, wp.y, wp.z)
          .setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
          .setCcdEnabled(true)
          .setLinearDamping(0.15)
          .setAngularDamping(0.6)
          .setCanSleep(true),
      );
      let cd;
      if (p.shape.box) cd = RAPIER.ColliderDesc.cuboid(...p.shape.box);
      else if (p.shape.capsule) cd = RAPIER.ColliderDesc.capsule(p.shape.capsule[0], p.shape.capsule[1]);
      else cd = RAPIER.ColliderDesc.ball(p.shape.ball);
      cd.setMass(p.mass * this.params.mass).setFriction(0.7).setRestitution(0.05).setCollisionGroups(BODY_GROUPS);
      const col = world.createCollider(cd, rb);
      const part = { def: p, name: p.name, rb, col, radius: partRadius(p.shape), lastSafe: wp.clone() };
      col.userData = { ragdoll: this, part };
      this.parts.push(part);
      this.byName[p.name] = part;
    }
    // Rest relative rotations are identity for this layout (all parts built axis-aligned).
    for (const j of this.jointDefs) {
      const A = this.byName[j.a], B = this.byName[j.b];
      const at = new Vector3(...j.at);
      const la = at.clone().sub(new Vector3(...A.def.pos));
      const lb = at.clone().sub(new Vector3(...B.def.pos));
      let data;
      if (j.hinge) {
        data = RAPIER.JointData.revolute(la, lb, { x: 1, y: 0, z: 0 });
        data.limitsEnabled = true;
        data.limits = j.hinge;
      } else {
        data = RAPIER.JointData.spherical(la, lb);
      }
      const joint = world.createImpulseJoint(data, A.rb, B.rb, true);
      joint.setContactsEnabled(false);
      this.joints.push({ def: j, A, B, joint });
    }
    this._cacheInertia();
  }

  setMass(total) {
    this.params.mass = total;
    for (const p of this.parts) p.col.setMass(p.def.mass * total);
    this._cacheInertia();
  }

  _cacheInertia() {
    for (const p of this.parts) {
      const i = p.rb.principalInertia();
      p.inertia = (i.x + i.y + i.z) / 3 || 0.01;
      p.mass = p.rb.mass();
    }
  }

  /** Per-step soft joint springs (stiffness toward the straight pose) + soft cone limits. */
  applyJointTorques() {
    const k = this.params.jointStiffness, c = this.params.jointDamping;
    for (const p of this.parts) p.rb.resetTorques(false);
    for (const { def, A, B } of this.joints) {
      const qa = A.rb.rotation(), qb = B.rb.rotation();
      _q.set(qa.x, qa.y, qa.z, qa.w);       // desired child orientation = parent (rest rel = identity)
      _q2.set(qb.x, qb.y, qb.z, qb.w);
      _qe.copy(_q).multiply(_q2.invert());   // rotation taking child to desired
      if (_qe.w < 0) { _qe.x = -_qe.x; _qe.y = -_qe.y; _qe.z = -_qe.z; _qe.w = -_qe.w; }
      const s = Math.sqrt(1 - Math.min(1, _qe.w * _qe.w));
      const angle = 2 * Math.acos(Math.min(1, _qe.w));
      if (s < 1e-5) _axis.set(0, 0, 0); else _axis.set(_qe.x / s, _qe.y / s, _qe.z / s);
      // Gains are in acceleration units (1/s², 1/s) times the pair's effective inertia, so light
      // limbs stay stable with an explicit torque at 60 Hz.
      let mag = k * angle;
      let damp = c;
      if (def.cone && angle > def.cone) { mag += 500 * (angle - def.cone); damp += 6; } // soft limit
      const ia = A.inertia, ib = B.inertia, I = (ia * ib) / (ia + ib);
      const wa = A.rb.angvel(), wb = B.rb.angvel();
      const tx = (_axis.x * mag - damp * (wb.x - wa.x)) * I;
      const ty = (_axis.y * mag - damp * (wb.y - wa.y)) * I;
      const tz = (_axis.z * mag - damp * (wb.z - wa.z)) * I;
      if (Math.abs(tx) + Math.abs(ty) + Math.abs(tz) < 1e-6) continue;
      B.rb.addTorque({ x: tx, y: ty, z: tz }, false);
      A.rb.addTorque({ x: -tx, y: -ty, z: -tz }, false);
    }
  }

  /** Average linear speed of the parts, m/s. */
  speed() {
    let s = 0;
    for (const p of this.parts) { const v = p.rb.linvel(); s += Math.hypot(v.x, v.y, v.z); }
    return s / this.parts.length;
  }

  centre(out = new Vector3()) {
    const t = (this.byName.pelvis || this.parts[0]).rb.translation();
    return out.set(t.x, t.y, t.z);
  }

  wake() { for (const p of this.parts) p.rb.wakeUp(); }

  /** Move the whole body rigidly by an offset (used by the un-stick nudge). */
  translate(dx, dy, dz) {
    for (const p of this.parts) {
      const t = p.rb.translation();
      p.rb.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, true);
    }
  }

  /** Teleport to a fresh pose. */
  reset(position, rotation = new Quaternion()) {
    for (const p of this.parts) {
      const wp = new Vector3(...p.def.pos).applyQuaternion(rotation).add(position);
      p.rb.setTranslation(wp, true);
      p.rb.setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, true);
      p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      p.lastSafe.copy(wp);
    }
  }

  /** Freeze in place (delivered); parts become kinematic-free fixed bodies. */
  lock() {
    this.locked = true;
    for (const p of this.parts) p.rb.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  }

  /** Back to a free, simulated body (e.g. out of the closed coffin). */
  unlock() {
    this.locked = false;
    for (const p of this.parts) p.rb.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.wake();
  }

  /** Network snapshot: compact transforms per part. */
  snapshot() {
    return {
      id: this.id,
      locked: this.locked,
      parts: this.parts.map((p) => {
        const t = p.rb.translation(), r = p.rb.rotation();
        return [t.x, t.y, t.z, r.x, r.y, r.z, r.w];
      }),
    };
  }

  dispose() {
    for (const j of this.joints) this.world.removeImpulseJoint(j.joint, true);
    for (const p of this.parts) this.world.removeRigidBody(p.rb);
    this.parts = []; this.joints = [];
  }
}

export function isRagdollCollider(col) {
  return !!(col && col.userData && col.userData.ragdoll);
}

export { _v as _scratch };
