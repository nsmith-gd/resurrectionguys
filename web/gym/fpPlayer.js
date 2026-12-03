// Minimal first-person player for gyms: WASD + mouse look, kinematic capsule.
// (The real crew controller is task #3/#24; this is only so gyms are playable.)
import * as THREE from 'three';
import { RAPIER, PLAYER_GROUPS } from '../physics/rapier.js';

export class FpPlayer {
  constructor(world, camera, dom, spawn = { x: 0, y: 1, z: 4 }) {
    this.world = world;
    this.camera = camera;
    this.dom = dom;
    this.yaw = 0; this.pitch = 0;
    this.eyeHeight = 1.6;
    this.walkSpeed = 4.0;
    this.speedMul = 1;
    this.vy = 0;
    this.keys = {};
    this.velocity = new THREE.Vector3();
    this.rb = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z));
    this.col = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.3).setCollisionGroups(PLAYER_GROUPS), this.rb);
    this.kcc = world.createCharacterController(0.02);
    this.kcc.enableSnapToGround(0.3);
    this.kcc.enableAutostep(0.35, 0.2, false);
    this.kcc.setMaxSlopeClimbAngle(0.9);
    this.kcc.setApplyImpulsesToDynamicBodies(false);
    addEventListener('keydown', (e) => { this.keys[e.code] = true; });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
    dom.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== dom) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.0022));
    });
  }

  /** Scripted input for automated tests. */
  setInput(input) { this.scripted = input; }

  get position() { const t = this.rb.translation(); return new THREE.Vector3(t.x, t.y, t.z); }

  teleport(x, y, z, yaw = this.yaw, pitch = this.pitch) {
    this.rb.setTranslation({ x, y, z }, true); this.rb.setNextKinematicTranslation({ x, y, z });
    this.yaw = yaw; this.pitch = pitch; this.vy = 0;
  }

  update(dt) {
    const k = this.scripted || {
      f: (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0),
      r: (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0),
      jump: !!this.keys.Space,
    };
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const move = fwd.multiplyScalar(k.f || 0).add(right.multiplyScalar(k.r || 0));
    if (move.lengthSq() > 1) move.normalize();
    move.multiplyScalar(this.walkSpeed * this.speedMul * dt);
    const grounded = this.kcc.computedGrounded?.() ?? true;
    if (grounded) { this.vy = k.jump ? 4.5 : -1; } else this.vy -= 9.81 * dt;
    move.y = this.vy * dt;
    this.kcc.computeColliderMovement(this.col, move);
    const m = this.kcc.computedMovement();
    const t = this.rb.translation();
    this.velocity.set(m.x / dt, m.y / dt, m.z / dt);
    this.rb.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
  }

  /** Eye ray for grabbing (after the world step). */
  eye() {
    const t = this.rb.translation();
    const origin = { x: t.x, y: t.y - 0.85 + this.eyeHeight, z: t.z };
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    return { origin, dir };
  }

  syncCamera() {
    const { origin } = this.eye();
    this.camera.position.set(origin.x, origin.y, origin.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
