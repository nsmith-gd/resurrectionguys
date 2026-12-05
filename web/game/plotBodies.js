// Bodies in the plot scene: a host-simulated ragdoll in the open grave, hold-left-mouse to drag
// it, and the wagon's load bed that counts deliveries. Physics mirrors the plot's layout.
import * as THREE from 'three';
import { initRapier, addStaticBox, STATIC_GROUPS } from '../physics/rapier.js';
import { Ragdoll, SACK_PARTS } from '../ragdoll/ragdoll.js';
import { RagdollView } from '../ragdoll/ragdollView.js';
import { BodySystem } from '../ragdoll/bodySystem.js';
import { WagonDelivery } from './wagonDelivery.js';
import { GraveDig } from './graveDig.js';

const DT = 1 / 60;

/**
 * @param opts.scene three scene
 * @param opts.layout { PIT, MOUND, WAGON }
 * @param opts.blockers [{x0,x1,z0,z1,top}] static obstacles (stones, wall) — not the wagon
 * @param opts.materials { body, head }
 * @param opts.dom canvas (pointer lock target)
 * @param opts.dig null for the night plot's ready-dug grave, or { seconds, done } to dig the marked grave
 *                 (GraveDig owns the fill, mound, spoil heap and coffin colliders; the body waits in the coffin)
 * @param opts.canDig (eye) => bool: is the local player in place to dig (a click is a shovel stroke there, not a grab)
 * @param opts.canPry () => bool: is the local player at the coffin (rim or pit) to crack the lid with held E
 */
export async function setupBodies({ scene, layout, blockers, materials, dom, dig: digOpts = null, canDig = () => false, canPry = () => false }) {
  const RAPIER = await initRapier();
  const { PIT, MOUND, WAGON } = layout;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.numSolverIterations = 8;

  // --- static world: ground with the grave hole, grave floor, stones, wall, spoil heap, wagon ---
  const S = 30, TH = 1.5; // half-size and half-thickness of the ground slabs
  const px0 = PIT.cx - PIT.hx, px1 = PIT.cx + PIT.hx, pz0 = PIT.cz - PIT.hz, pz1 = PIT.cz + PIT.hz;
  const slab = (x0, x1, z0, z1, top, bottom) => addStaticBox(world,
    { x: (x0 + x1) / 2, y: (top + bottom) / 2, z: (z0 + z1) / 2 }, { x: (x1 - x0) / 2, y: (top - bottom) / 2, z: (z1 - z0) / 2 });
  if (layout.terrain) { // night plot (#114): the terrain as a trimesh, and level slabs round the hole inside its cut
    const { trimesh, cut: [cx0, cx1, cz0, cz1] } = layout.terrain;
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(RAPIER.ColliderDesc.trimesh(trimesh.vertices, trimesh.indices).setFriction(0.8).setCollisionGroups(STATIC_GROUPS), rb);
    slab(cx0, px0, cz0, cz1, 0, -2 * TH); slab(px1, cx1, cz0, cz1, 0, -2 * TH);
    slab(px0, px1, cz0, pz0, 0, -2 * TH); slab(px0, px1, pz1, cz1, 0, -2 * TH);
  } else {
    slab(-S, px0, -S, S, 0, -2 * TH);
    slab(px1, S, -S, S, 0, -2 * TH);
    slab(px0, px1, -S, pz0, 0, -2 * TH);
    slab(px0, px1, pz1, S, 0, -2 * TH);
  }
  slab(px0, px1, pz0, pz1, -PIT.depth, -PIT.depth - 2 * TH);
  for (const b of blockers) slab(b.x0, b.x1, b.z0, b.z1, b.top, 0);
  const dig = digOpts ? new GraveDig(world, RAPIER, PIT, digOpts) : null;
  if (!dig) { // spoil heap: half-ellipsoid hull
    const pts = [];
    for (let i = 0; i <= 6; i++) for (let j = 0; j < 12; j++) {
      const v = (i / 6) * Math.PI / 2, u = (j / 12) * Math.PI * 2;
      pts.push(MOUND.cx + Math.cos(u) * Math.cos(v) * MOUND.rx, Math.sin(v) * MOUND.h, MOUND.cz + Math.sin(u) * Math.cos(v) * MOUND.rz);
    }
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(pts)).setFriction(0.8).setCollisionGroups(STATIC_GROUPS), rb);
  }
  // Wagon: solid under the deck, deck, side boards, head and tail boards.
  const { bedW: bw, bedL: bl, bedH: h } = WAGON;
  const W = (x, y, z, hx, hy, hz) => addStaticBox(world, { x: WAGON.cx + x, y, z: WAGON.cz + z }, { x: hx, y: hy, z: hz });
  W(0, (h - 0.04) / 2, 0, bw / 2, (h - 0.04) / 2, bl / 2 - 0.25); // flush with the deck: no lip for a lifted body to snag under
  W(0, h, 0, bw / 2, 0.04, bl / 2);
  for (const sx of [-1, 1]) W(sx * (bw / 2 - 0.025), h + 0.24, 0, 0.025, 0.2, bl / 2);
  W(0, h + 0.31, bl / 2 - 0.025, bw / 2, 0.275, 0.025);
  W(0, h + 0.24, -bl / 2 + 0.025, bw / 2, 0.2, 0.025);

  // --- the body, lying face up on the coffin lid, head at the headstone (west) end ---
  const lying = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
  const spawn = { pos: new THREE.Vector3(PIT.cx + 0.86, -PIT.depth + 0.13, PIT.cz), rot: lying };
  const system = new BodySystem(world);
  const body = system.add(new Ragdoll(world, { id: 'body1', position: spawn.pos, rotation: spawn.rot }));
  const view = new RagdollView(scene, { material: materials.body, headMaterial: materials.head });
  for (const m of view.meshes) { m.castShadow = true; m.receiveShadow = true; }
  // The loot sack (#109): on a Loot landing the coffin holds a gold sack instead of a body. One heavy box, grabbed and
  // carried exactly like a body (BodySystem), banked in the wagon on its own count (state.lootDelivered).
  const sackSpawn = { pos: new THREE.Vector3(PIT.cx + 0.2, -PIT.depth + 0.04 + 0.29, PIT.cz), rot: new THREE.Quaternion() };
  const sack = system.add(new Ragdoll(world, { id: 'loot1', kind: 'loot', parts: SACK_PARTS, joints: [], position: sackSpawn.pos, params: { mass: 25 } }));
  const sackView = new RagdollView(scene, { parts: SACK_PARTS, material: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.6, metalness: 0.3 }) });
  const showSack = (v) => { for (const m of sackView.meshes) m.visible = v; };
  // Stowed (not this coffin's prize): parked well under the plot, so the hidden, fixed sack never blocks the body or a grab ray.
  const sackParked = new THREE.Vector3(PIT.cx, -40, PIT.cz);
  const stowSack = () => { sack.reset(sackParked, sackSpawn.rot); sack.lock(); showSack(false); };
  stowSack();
  // Still buried: frozen and hidden in the closed coffin until the lid comes off.
  let buried = !!(dig && dig.state.lidOn);
  if (buried) { body.lock(); for (const m of view.meshes) m.visible = false; }
  // Lid off: the body is there, lying in the coffin, free and ready to grab (or the sack, on Loot).
  if (dig) dig.onLidOff = () => {
    buried = false;
    if (dig.state.outcome === 'empty') return; // the wheel landed on Empty (#96): nothing in the coffin
    if (dig.state.outcome === 'loot') { sack.reset(sackSpawn.pos, sackSpawn.rot); sack.unlock(); showSack(true); return; }
    body.reset(spawn.pos, spawn.rot); body.unlock();
    for (const m of view.meshes) m.visible = true;
  };

  // --- wagon load bed (inside the boards, above the deck) ---
  const delivery = new WagonDelivery(system, {
    cx: WAGON.cx, cz: WAGON.cz, floorY: h + 0.04, hx: bw / 2 - 0.05, hz: bl / 2 - 0.05, height: 0.6,
  });

  // --- input: hold left mouse to grab what you're looking at ---
  let wantGrab = false, wantPry = false;
  dom.addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === dom) wantGrab = true; });
  addEventListener('mouseup', (e) => { if (e.button === 0) wantGrab = false; });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== dom) wantGrab = false; });

  const ME = 'local';
  const hand = new THREE.Vector3();
  let acc = 0;
  const api = {
    world, system, body, sack, delivery, spawn, sackSpawn, dig, dragPenalty: 0.45,
    get buried() { return buried && body.locked && !body.delivered; },
    get state() { return delivery.state; },
    isDragging: () => system.isDragging(ME),
    isCarrying: () => system.isCarrying(ME),
    isDigging: () => !!dig?.state.digging,
    get wantGrab() { return wantGrab; },
    setGrab(v) { wantGrab = v; },
    setPry(v) { wantPry = v; },
    /** Let go of what you carry (#100: the Clinger makes you drop it). noGrab: you can't pick anything up. */
    drop() { system.release(ME); wantGrab = false; },
    noGrab: false,
    /** Show or hide the body (#101: the Mimic swaps it for its awake stand-in). */
    setBodyVisible(v) { for (const m of view.meshes) m.visible = v; },
    isPrying: () => !!dig?.state.prying,
    /** Host step(s) for real time dt. eye: { origin, dir, vel } of the local player. */
    tick(dt, eye) {
      acc = Math.min(acc + Math.max(0, dt), 0.25);
      while (acc >= DT - 1e-6) { api.step(eye); acc -= DT; }
      view.apply(body.snapshot()); sackView.apply(sack.snapshot());
    },
    step(eye) {
      const dragging = system.isDragging(ME);
      // At the grave a click spins (or nudges) the dig wheel (web/game/digWheel.js), never a grab.
      const atGrave = !!dig && !dragging && !dig.done && canDig(eye);
      dig?.setPry(ME, wantPry && !!dig?.canPry && canPry());
      dig?.step(DT);
      if (atGrave) { /* the mouse is for the shovel here */ }
      else if (wantGrab && !dragging && !api.noGrab) system.tryGrab(ME, eye.origin, eye.dir);
      else if (!wantGrab && dragging) system.release(ME);
      // Carry (#71): with the player's feet and facing, a body that's up and near hangs from its chest in front of
      // them (CARRY_PARAMS in bodySystem.js); until then (in the grave, hauling it up the wall) it's the eye-ray drag.
      if (system.isDragging(ME)) {
        if (eye.feet) system.setCarry(ME, eye.origin, eye.dir, eye.vel, eye.feet, eye.yaw);
        else system.setHand(ME, eye.origin, eye.dir, eye.vel);
      }
      system.preStep(DT);
      world.step();
      system.postStep(DT);
      delivery.step();
    },
    /** Is the crosshair on something grabbable? */
    canGrab(eye) {
      if (system.isDragging(ME)) return false;
      const hit = world.castRay(new RAPIER.Ray(eye.origin, eye.dir), system.grab.reach, true);
      return !!(hit && hit.collider.userData?.ragdoll && !hit.collider.userData.ragdoll.locked);
    },
    /** The body is gone (#96 Mimic: it got up and walked off): dropped, frozen and hidden until the next pass. */
    hideBody() { system.release(ME); wantGrab = false; body.lock(); for (const m of view.meshes) m.visible = false; },
    resetBody() { system.release(ME); body.reset(spawn.pos, spawn.rot); },
    /** Another pass: the body back on the coffin lid in the grave, delivered count kept. */
    resetPass() {
      system.release(ME); wantGrab = false; wantPry = false;
      delivery.undeliver(body); delivery.undeliver(sack); stowSack();
      body.reset(spawn.pos, spawn.rot);
      if (dig) { // the yard's grave: fill it in, lid on, the body back in the closed coffin
        dig.reset();
        buried = true; body.lock();
        for (const m of view.meshes) m.visible = false;
      } else body.wake();
    },
  };
  return api;
}
