// Ragdoll gym: flat floor, open grave pit, fence segment, one grabbable body.
import * as THREE from 'three';
import { initRapier, addStaticBox } from '../web/physics/rapier.js';
import { Ragdoll } from '../web/ragdoll/ragdoll.js';
import { RagdollView } from '../web/ragdoll/ragdollView.js';
import { BodySystem } from '../web/ragdoll/bodySystem.js';
import { FpPlayer } from '../web/gym/fpPlayer.js';

const RAPIER = await initRapier();
const DT = 1 / 60;

// ---------- render ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2b3138);
scene.fog = new THREE.Fog(0x2b3138, 18, 45);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 200);
scene.add(new THREE.HemisphereLight(0xcfd8e8, 0x3a3228, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(6, 12, 5); sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -12; sun.shadow.camera.right = sun.shadow.camera.top = 12;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------- physics world ----------
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = DT;
world.numSolverIterations = 8;

const mats = {
  ground: new THREE.MeshStandardMaterial({ color: 0x6b6f58, roughness: 1 }),
  dirt: new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7d6a55, roughness: 1 }),
};
function box(center, half, mat) {
  addStaticBox(world, center, half);
  const m = new THREE.Mesh(new THREE.BoxGeometry(half.x * 2, half.y * 2, half.z * 2), mat);
  m.position.set(center.x, center.y, center.z); m.receiveShadow = true; m.castShadow = true;
  scene.add(m); return m;
}
// Ground: 30x30 slab, 3 m thick, with a 1.0 x 2.2 m grave hole at the origin, 1.5 m deep.
const PIT = { hx: 0.5, hz: 1.1, depth: 1.5 };
const S = 15, TH = 1.5;
box({ x: (-S - PIT.hx) / 2, y: -TH, z: 0 }, { x: (S - PIT.hx) / 2, y: TH, z: S }, mats.ground);
box({ x: (S + PIT.hx) / 2, y: -TH, z: 0 }, { x: (S - PIT.hx) / 2, y: TH, z: S }, mats.ground);
box({ x: 0, y: -TH, z: (S + PIT.hz) / 2 }, { x: PIT.hx, y: TH, z: (S - PIT.hz) / 2 }, mats.ground);
box({ x: 0, y: -TH, z: (-S - PIT.hz) / 2 }, { x: PIT.hx, y: TH, z: (S - PIT.hz) / 2 }, mats.ground);
box({ x: 0, y: -PIT.depth - (3 - PIT.depth) / 2, z: 0 }, { x: PIT.hx, y: (3 - PIT.depth) / 2, z: PIT.hz }, mats.dirt);
// Grid lines on the ground for reading motion.
const grid = new THREE.GridHelper(30, 30, 0x444a3a, 0x555a45); grid.position.y = 0.002; scene.add(grid);
// Fence segment: 5 posts + 2 rails, 4 m long, at z = -4.
const FENCE_Z = -4;
for (let i = 0; i < 5; i++) box({ x: -2 + i, y: 0.6, z: FENCE_Z }, { x: 0.05, y: 0.6, z: 0.05 }, mats.wood);
for (const y of [0.45, 0.95]) box({ x: 0, y, z: FENCE_Z }, { x: 2.05, y: 0.035, z: 0.025 }, mats.wood);

// ---------- body ----------
const lying = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const POSES = {
  floor: { pos: new THREE.Vector3(1.4, 0.16, 2.6), rot: lying },
  pit: { pos: new THREE.Vector3(0, -PIT.depth + 0.16, 0.8), rot: lying },
  fence: { pos: new THREE.Vector3(-0.5, 0.16, FENCE_Z + 0.35), rot: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).multiply(lying) },
};
const body = new Ragdoll(world, { id: 'body0', position: POSES.floor.pos, rotation: POSES.floor.rot });
const system = new BodySystem(world);
system.add(body);
const view = new RagdollView(scene);

// ---------- player ----------
const player = new FpPlayer(world, camera, renderer.domElement, { x: 0.9, y: 0.86, z: 5.2 });
player.yaw = 0; player.pitch = -0.38;
const PLAYER_ID = 'local';
let dragPenalty = 0.45;
let wantGrab = false;

const dom = renderer.domElement;
const clickHint = document.getElementById('click');
dom.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (document.pointerLockElement !== dom) { dom.requestPointerLock(); return; }
  wantGrab = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) wantGrab = false; });
document.addEventListener('pointerlockchange', () => {
  clickHint.style.display = document.pointerLockElement === dom ? 'none' : 'flex';
  if (document.pointerLockElement !== dom) wantGrab = false;
});

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
function slider(id, get, set, fmt = (v) => v) {
  const el = $(id), out = $('v-' + id);
  el.value = get(); out.textContent = fmt(+el.value);
  el.addEventListener('input', () => { set(+el.value); out.textContent = fmt(+el.value); });
}
slider('stiff', () => body.params.jointStiffness, (v) => { body.params.jointStiffness = v; body.wake(); });
slider('spring', () => system.grab.spring, (v) => { system.grab.spring = v; system.grab.maxForce = Math.max(2600, v * 1.8); });
slider('damp', () => system.grab.damping, (v) => { system.grab.damping = v; });
slider('pen', () => dragPenalty, (v) => { dragPenalty = v; }, (v) => Math.round(v * 100) + '%');
slider('mass', () => body.params.mass, (v) => { body.setMass(v); body.wake(); });
slider('grav', () => 9.81, (v) => { world.gravity = { x: 0, y: -v, z: 0 }; body.wake(); }, (v) => v.toFixed(1));
function pose(name) { system.release(PLAYER_ID); body.reset(POSES[name].pos, POSES[name].rot); }
$('b-reset').onclick = () => pose('floor');
$('b-pit').onclick = () => pose('pit');
$('b-fence').onclick = () => pose('fence');
$('b-stats').onclick = () => system.resetStats();
for (const b of document.querySelectorAll('button')) b.addEventListener('mouseup', () => b.blur());

// ---------- sim loop (host) ----------
function step() {
  const dragging = system.isDragging(PLAYER_ID);
  player.speedMul = dragging ? 1 - dragPenalty : 1;
  player.update(DT);
  const { origin, dir } = player.eye();
  if (wantGrab && !dragging) system.tryGrab(PLAYER_ID, origin, dir);
  else if (!wantGrab && dragging) system.release(PLAYER_ID);
  if (system.isDragging(PLAYER_ID)) system.setHand(PLAYER_ID, origin, dir, player.velocity);
  system.preStep(DT);
  world.step();
  system.postStep(DT);
}

const cross = $('cross');
const r = {};
for (const k of ['state', 'speed', 'depth', 'maxdepth', 'unstuck', 'grabs', 'fell', 'pspeed']) r[k] = $('r-' + k);
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
function render() {
  player.syncCamera();
  view.apply(body.snapshot());
  // crosshair: can grab?
  const dragging = system.isDragging(PLAYER_ID);
  let can = false;
  if (!dragging) {
    const { origin, dir } = player.eye();
    ray.origin = origin; ray.dir = dir;
    const hit = world.castRay(ray, system.grab.reach, true);
    can = !!(hit && hit.collider.userData?.ragdoll && !hit.collider.userData.ragdoll.locked);
  }
  cross.className = dragging ? 'hold' : can ? 'can' : '';
  const s = system.stats;
  r.state.textContent = dragging ? 'dragging' : body.parts[0].rb.isSleeping() ? 'at rest' : 'limp';
  r.speed.textContent = body.speed().toFixed(2) + ' m/s';
  r.depth.textContent = (s.depth * 100).toFixed(1) + ' cm';
  r.depth.className = s.depth > 0.05 ? 'bad' : '';
  r.maxdepth.textContent = (s.maxDepth * 100).toFixed(1) + ' cm';
  r.unstuck.textContent = s.unstuck + ` (${s.pushedOut} push, ${s.nudged} nudge)`;
  r.grabs.textContent = `${s.grabs} / ${s.drops}`;
  r.fell.textContent = s.fellThrough; r.fell.className = s.fellThrough ? 'bad' : '';
  const pv = player.velocity; r.pspeed.textContent = Math.hypot(pv.x, pv.z).toFixed(2) + ' m/s';
  renderer.render(scene, camera);
}

let acc = 0, last = performance.now();
const gym = { manual: false, world, body, system, player, PLAYER_ID, POSES, PIT, FENCE_Z,
  setGrab(v) { wantGrab = v; },
  step(n = 1, draw = true) { for (let i = 0; i < n; i++) step(); if (draw) render(); },
  render,
};
window.gym = gym;
function frame(now) {
  requestAnimationFrame(frame);
  if (gym.manual) return;
  acc = Math.min(acc + (now - last) / 1000, 0.25); last = now;
  while (acc >= DT) { step(); acc -= DT; }
  render();
}
requestAnimationFrame(frame);
gym.ready = true;
