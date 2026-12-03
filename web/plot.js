// Plot scene: one open grave plot at night + a placeholder crew body.
// WASD walk, Shift sprint, Space jump, mouse look, V toggles first person / over-the-shoulder.
// ?cam=ots starts in the over-the-shoulder view.
import * as THREE from 'three';
import { hex } from './palette.js';

// ---------- tunables ----------
const BODY = { radius: 0.28, height: 1.8, eye: 1.64 };
const MOVE = { walk: 3.2, sprint: 5.8, accelGround: 28, accelAir: 5, gravity: 20, jump: 5.4 };
const PIT = { cx: 0, cz: 0, hx: 0.55, hz: 1.15, depth: 1.5 }; // half-extents, metres
const MOUND = { cx: 1.75, cz: 0, rx: 0.85, rz: 1.35, h: 0.55 };
const OTS = { right: 0.7, up: 0.1, back: 2.5 };
const LOW_RES_HEIGHT = 400; // internal render height, upscaled with hard pixels

const params = new URLSearchParams(location.search);
let camMode = params.get('cam') === 'ots' ? 'ots' : 'fp';

// ---------- renderer: low-res target + ordered-dither blit ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
rt.texture.colorSpace = THREE.SRGBColorSpace;
const blitScene = new THREE.Scene();
const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const blitMat = new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: rt.texture }, res: { value: new THREE.Vector2(4, 4) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 res; varying vec2 vUv;
    float bayer(vec2 p){ int x=int(mod(p.x,4.0)); int y=int(mod(p.y,4.0)); int i=x+y*4;
      float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;
      m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
      for(int k=0;k<16;k++){ if(k==i) return m[k]/16.0-0.5; } return 0.0; }
    void main(){
      vec2 px = floor(vUv*res);
      vec3 c = texture2D(tDiffuse, (px+0.5)/res).rgb;
      float levels = 24.0;                       // ~5-bit colour, PS1-era banding
      c = floor(c*levels + bayer(px) + 0.5)/levels;
      gl_FragColor = vec4(clamp(c,0.0,1.0), 1.0);
    }`,
  depthTest: false, depthWrite: false,
});
blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));

// ---------- scene ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(hex('VOID'));
scene.fog = new THREE.FogExp2(hex('VOID'), 0.028);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);

const mat = (k, extra = {}) => new THREE.MeshLambertMaterial({ color: hex(k), flatShading: true, ...extra });
const M = { turf: mat('TURF'), dirt: mat('DIRT'), wood: mat('WOOD'), stone: mat('STONE'), cloth: mat('CLOTH'),
            flame: new THREE.MeshBasicMaterial({ color: hex('LANTERN') }) };
const collidables = []; // meshes the OTS camera won't pass through
function add(mesh, { collide = true, cast = true, receive = true } = {}) {
  mesh.castShadow = cast; mesh.receiveShadow = receive; scene.add(mesh);
  if (collide) collidables.push(mesh);
  return mesh;
}
function box(w, h, d, m, x, y, z, ry = 0, opts) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z); b.rotation.y = ry; return add(b, opts);
}

// Ground: four slabs around the pit so the hole is real geometry.
const G = 30, T = 1;
const px0 = PIT.cx - PIT.hx, px1 = PIT.cx + PIT.hx, pz0 = PIT.cz - PIT.hz, pz1 = PIT.cz + PIT.hz;
function slab(x0, x1, z0, z1, m) { box(x1 - x0, T, z1 - z0, m, (x0 + x1) / 2, -T / 2, (z0 + z1) / 2, 0, { cast: false }); }
slab(-G / 2, G / 2, -G / 2, pz0, M.turf);
slab(-G / 2, G / 2, pz1, G / 2, M.turf);
slab(-G / 2, px0, pz0, pz1, M.turf);
slab(px1, G / 2, pz0, pz1, M.turf);
// Pit walls (dirt liners) and floor.
const D = PIT.depth;
box(PIT.hx * 2, D, 0.02, M.dirt, PIT.cx, -D / 2, pz0 - 0.01, 0, { cast: false });
box(PIT.hx * 2, D, 0.02, M.dirt, PIT.cx, -D / 2, pz1 + 0.01, 0, { cast: false });
box(0.02, D, PIT.hz * 2, M.dirt, px0 - 0.01, -D / 2, PIT.cz, 0, { cast: false });
box(0.02, D, PIT.hz * 2, M.dirt, px1 + 0.01, -D / 2, PIT.cz, 0, { cast: false });
box(PIT.hx * 2, 0.1, PIT.hz * 2, M.dirt, PIT.cx, -D - 0.05, PIT.cz, 0, { cast: false });
// Dirt rim around the hole so the cut reads at night.
box(PIT.hx * 2 + 0.5, 0.03, 0.25, M.dirt, PIT.cx, 0.015, pz0 - 0.125, 0, { cast: false, collide: false });
box(PIT.hx * 2 + 0.5, 0.03, 0.25, M.dirt, PIT.cx, 0.015, pz1 + 0.125, 0, { cast: false, collide: false });
box(0.25, 0.03, PIT.hz * 2, M.dirt, px0 - 0.125, 0.015, PIT.cz, 0, { cast: false, collide: false });
// Coffin lid peeking out of the floor.
box(0.62, 0.12, 1.9, M.wood, PIT.cx, -D + 0.06, PIT.cz, 0.03, { collide: false });

// Spoil heap: squashed hemisphere; collision uses the same ellipsoid.
const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.dirt);
mound.scale.set(MOUND.rx, MOUND.h, MOUND.rz); mound.position.set(MOUND.cx, 0, MOUND.cz); add(mound);
// Shovel stuck in the heap.
box(0.04, 1.1, 0.04, M.wood, MOUND.cx - 0.1, 0.75, MOUND.cz + 0.3, 0, { collide: false }).rotation.z = 0.25;
box(0.22, 0.28, 0.03, M.stone, MOUND.cx - 0.02, 0.18, MOUND.cz + 0.3, 0, { collide: false }).rotation.z = 0.25;

// Headstones: AABB colliders in xz.
const stones = [];
function headstone(x, z, w = 0.6, h = 0.9, d = 0.14, lean = 0, ry = 0) {
  const s = box(w, h, d, M.stone, x, h / 2 - 0.05, z, ry);
  s.rotation.x = lean;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, d, 8, 1, false, Math.PI / 2, Math.PI), M.stone);
  const holder = new THREE.Group(); holder.position.set(x, -0.05, z); holder.rotation.set(lean, ry, 0);
  top.rotation.x = Math.PI / 2; top.position.y = h; holder.add(top); top.castShadow = true; scene.add(holder);
  s.rotation.set(0, 0, 0); s.position.set(0, h / 2, 0); holder.add(s); top.receiveShadow = true;
  stones.push({ x, z, hw: w / 2 + 0.02, hd: d / 2 + 0.02, top: h + w / 2 });
}
headstone(PIT.cx, pz0 - 0.45, 0.62, 0.85, 0.14, -0.06);         // this plot's stone, at the head end
// Neighbouring plots: a row either side, some sunken, some leaning.
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
for (let i = -3; i <= 3; i++) {
  for (const row of [-1, 0, 1]) {
    if (i === 0 && row === 0) continue;
    const x = i * 3.0 + (rnd() - 0.5) * 0.5, z = row * 5.5 + (rnd() - 0.5) * 0.6;
    headstone(x, z - 1.6, 0.45 + rnd() * 0.3, 0.6 + rnd() * 0.6, 0.12 + rnd() * 0.06, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.2);
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 1.9), M.turf);
    g.position.set(x, 0.04, z); add(g, { collide: false, cast: false });
  }
}
// Boundary wall and church bulk for silhouette against the sky.
box(G, 1.1, 0.5, M.stone, 0, 0.55, -13, 0);
box(0.5, 1.1, G, M.stone, -13, 0.55, 0, 0);
box(9, 7, 6, M.stone, -6, 3.5, -19, 0);
box(3, 13, 3, M.stone, -11, 6.5, -18, 0);
const roof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 3.2, 4), M.stone);
roof.position.set(-6, 8.6, -19); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.72; add(roof);
const spire = new THREE.Mesh(new THREE.ConeGeometry(2.1, 6, 4), M.stone);
spire.position.set(-11, 16, -18); spire.rotation.y = Math.PI / 4; add(spire);
// Yews: dark turf-coloured cones.
for (const [x, z, s] of [[7, -9, 1.3], [-9, 6, 1.1], [9, 7, 1.5], [4, -12, 1.0]]) {
  const y = new THREE.Mesh(new THREE.ConeGeometry(1.4 * s, 4.5 * s, 7), M.turf);
  y.position.set(x, 2.25 * s, z); add(y);
}

// Lantern on a post by the grave: the warm pool.
const LANT = new THREE.Vector3(-1.0, 0, 1.6);
box(0.07, 1.5, 0.07, M.wood, LANT.x, 0.75, LANT.z, 0, { collide: false });
box(0.45, 0.06, 0.06, M.wood, LANT.x + 0.2, 1.48, LANT.z, 0, { collide: false });
const flame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), M.flame);
flame.position.set(LANT.x + 0.4, 1.3, LANT.z); scene.add(flame);
// Lantern housing: cap, base and four corner bars around the flame.
box(0.24, 0.04, 0.24, M.wood, LANT.x + 0.4, 1.43, LANT.z, 0, { collide: false, cast: false });
box(0.22, 0.04, 0.22, M.wood, LANT.x + 0.4, 1.17, LANT.z, 0, { collide: false, cast: false });
for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.02, 0.26, 0.02, M.wood, LANT.x + 0.4 + ox * 0.1, 1.3, LANT.z + oz * 0.1, 0, { collide: false, cast: false });
const lantern = new THREE.PointLight(hex('LANTERN'), 26, 14, 1.25);
lantern.position.copy(flame.position); lantern.castShadow = true;
lantern.shadow.mapSize.set(512, 512); lantern.shadow.bias = -0.004;
scene.add(lantern);

// Moon: cold key light, plus a faint sky fill.
const moon = new THREE.DirectionalLight(hex('MOON'), 2.6);
moon.position.set(-14, 22, -10); moon.castShadow = true;
moon.shadow.mapSize.set(1024, 1024);
Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
moon.shadow.bias = -0.002;
scene.add(moon);
scene.add(new THREE.HemisphereLight(hex('MOON'), hex('DIRT'), 1.6));
const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20), new THREE.MeshBasicMaterial({ color: hex('MOON'), fog: false }));
moonDisc.position.set(-50, 62, -60); moonDisc.lookAt(0, 0, 0); scene.add(moonDisc);
// Sky dome: void overhead, fading to a moonlit haze at the horizon (both palette colours).
{
  const g = new THREE.SphereGeometry(150, 24, 12), c = [], top = new THREE.Color(hex('VOID')), low = new THREE.Color(hex('VOID')).lerp(new THREE.Color(hex('MOON')), 0.32);
  const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) { const t = THREE.MathUtils.clamp(pa.getY(i) / 150, 0, 1); const k = Math.pow(1 - t, 3); const col = top.clone().lerp(low, k); c.push(col.r, col.g, col.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
}
// Stars.
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rnd() * Math.PI * 2, v = 0.08 + rnd() * 0.9;
    pos.set([Math.cos(u) * Math.cos(v) * 120, Math.sin(v) * 120, Math.sin(u) * Math.cos(v) * 120], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: hex('MOON'), size: 1.3, sizeAttenuation: false, fog: false })));
}

// ---------- placeholder crew body ----------
const bodyGroup = new THREE.Group();
{
  const capsuleH = 1.5;
  const cap = new THREE.Mesh(new THREE.CapsuleGeometry(BODY.radius, capsuleH - BODY.radius * 2, 4, 8), M.cloth);
  cap.position.y = capsuleH / 2; cap.castShadow = true; bodyGroup.add(cap);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), M.stone);
  head.position.y = 1.64; head.castShadow = true; bodyGroup.add(head);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.14), M.wood);
  nose.position.set(0, 1.62, -0.19); bodyGroup.add(nose);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.5), M.wood);
  arm.position.set(0.3, 1.1, -0.18); arm.castShadow = true; bodyGroup.add(arm);
}
scene.add(bodyGroup);

const player = {
  pos: new THREE.Vector3(1.0, 0, 4.2), vel: new THREE.Vector3(), yaw: 0.25, pitch: -0.12,
  grounded: true, mantle: null,
};

// ---------- terrain & collision ----------
const inPitXZ = (x, z, inset) => Math.abs(x - PIT.cx) < PIT.hx - inset && Math.abs(z - PIT.cz) < PIT.hz - inset;
function groundHeight(x, z) {
  if (inPitXZ(x, z, BODY.radius * 0.9)) return -PIT.depth;
  const dx = (x - MOUND.cx) / MOUND.rx, dz = (z - MOUND.cz) / MOUND.rz, r2 = dx * dx + dz * dz;
  if (r2 < 1) return MOUND.h * Math.sqrt(1 - r2);
  return 0;
}
function collide(p) {
  // Inside the pit (below the rim): walls box you in.
  if (p.y < -0.05) {
    const lx = PIT.hx - BODY.radius, lz = PIT.hz - BODY.radius;
    p.x = THREE.MathUtils.clamp(p.x, PIT.cx - lx, PIT.cx + lx);
    p.z = THREE.MathUtils.clamp(p.z, PIT.cz - lz, PIT.cz + lz);
  }
  for (const s of stones) {
    if (p.y > s.top) continue;
    const cx = THREE.MathUtils.clamp(p.x, s.x - s.hw, s.x + s.hw), cz = THREE.MathUtils.clamp(p.z, s.z - s.hd, s.z + s.hd);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < BODY.radius * BODY.radius) {
      if (d2 < 1e-8) { p.z = s.z + (p.z >= s.z ? 1 : -1) * (s.hd + BODY.radius); continue; }
      const d = Math.sqrt(d2), push = (BODY.radius - d) / d; p.x += dx * push; p.z += dz * push;
    }
  }
  const lim = G / 2 - 3; // stay inside the wall
  p.x = THREE.MathUtils.clamp(p.x, -lim, lim); p.z = THREE.MathUtils.clamp(p.z, -lim + 0.5, lim);
}

// ---------- input ----------
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyV' && !e.repeat) setCam(camMode === 'fp' ? 'ots' : 'fp');
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
renderer.domElement.addEventListener('click', () => renderer.domElement.requestPointerLock?.());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.45, 1.35);
});
function setCam(m) {
  camMode = m;
  document.getElementById('cam').textContent = m === 'fp' ? 'first person' : 'over the shoulder';
  bodyGroup.visible = m === 'ots';
}
setCam(camMode);

// ---------- simulation ----------
const tmp = new THREE.Vector3();
function step(dt) {
  const p = player.pos, v = player.vel;
  if (player.mantle) { // short scripted climb out of the pit
    const m = player.mantle; m.t += dt / 0.3;
    const k = Math.min(1, m.t);
    p.lerpVectors(m.from, m.to, k); p.y = m.from.y + (m.to.y - m.from.y) * Math.sin(k * Math.PI / 2);
    if (k >= 1) { player.mantle = null; v.set(0, 0, 0); player.grounded = true; player.jumped = false; }
    return;
  }
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const fwd = tmp.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const wish = new THREE.Vector3(fwd.x * f + -fwd.z * r, 0, fwd.z * f + fwd.x * r);
  if (wish.lengthSq() > 1) wish.normalize();
  wish.multiplyScalar(sprint ? MOVE.sprint : MOVE.walk);
  const a = (player.grounded ? MOVE.accelGround : MOVE.accelAir) * dt;
  const dvx = wish.x - v.x, dvz = wish.z - v.z, dl = Math.hypot(dvx, dvz);
  if (dl > 0) { const s = Math.min(1, a / dl); v.x += dvx * s; v.z += dvz * s; }

  if (player.grounded && keys.has('Space')) { v.y = MOVE.jump; player.grounded = false; player.jumped = true; }
  v.y -= MOVE.gravity * dt;

  // Climb out: in the pit, off the floor after a jump, pushing into a wall.
  if (player.jumped && p.y < -0.05 && p.y > -PIT.depth + 0.3 && wish.lengthSq() > 0.1) {
    const lx = PIT.hx - BODY.radius, lz = PIT.hz - BODY.radius, ahead = wish.clone().normalize().multiplyScalar(0.25);
    const nx = p.x + ahead.x, nz = p.z + ahead.z;
    if (Math.abs(nx - PIT.cx) > lx || Math.abs(nz - PIT.cz) > lz) {
      const to = new THREE.Vector3(p.x, 0, p.z);
      if (Math.abs(nx - PIT.cx) > lx) to.x = PIT.cx + Math.sign(nx - PIT.cx) * (PIT.hx + BODY.radius + 0.1);
      if (Math.abs(nz - PIT.cz) > lz) to.z = PIT.cz + Math.sign(nz - PIT.cz) * (PIT.hz + BODY.radius + 0.1);
      to.y = groundHeight(to.x, to.z);
      player.mantle = { from: p.clone(), to, t: 0 }; return;
    }
  }

  p.x += v.x * dt; p.z += v.z * dt; p.y += v.y * dt;
  collide(p);
  const gh = groundHeight(p.x, p.z);
  if (p.y <= gh) { // land, or step up small rises (spoil heap)
    p.y = gh; if (v.y < 0) v.y = 0; player.grounded = true; player.jumped = false;
  } else if (player.grounded && p.y - gh < 0.15 && v.y <= 0) {
    p.y = gh; v.y = 0; // stick to gentle slopes going down
  } else player.grounded = false;
}

// ---------- camera ----------
const ray = new THREE.Raycaster();
function updateCamera() {
  const p = player.pos;
  bodyGroup.position.copy(p); bodyGroup.rotation.y = player.yaw;
  const look = new THREE.Vector3(-Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), -Math.cos(player.yaw) * Math.cos(player.pitch));
  if (camMode === 'fp') {
    camera.position.set(p.x, p.y + BODY.eye, p.z);
  } else {
    const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const pivot = new THREE.Vector3(p.x, p.y + BODY.eye + OTS.up, p.z).addScaledVector(right, OTS.right);
    const back = look.clone().negate();
    const cast = () => { ray.set(pivot, back); ray.far = OTS.back; const h = ray.intersectObjects(collidables, false)[0]; return h ? Math.max(0.3, h.distance - 0.2) : OTS.back; };
    let dist = cast();
    if (dist < 1.2) { pivot.y += 1.2; dist = cast(); } // boxed in (e.g. down in the pit): lift the camera over the rim
    camera.position.copy(pivot).addScaledVector(back, dist);
  }
  camera.lookAt(tmp.copy(camera.position).add(look));
}

// ---------- loop ----------
function resize() {
  const h = Math.min(LOW_RES_HEIGHT, innerHeight), w = Math.round(h * innerWidth / innerHeight);
  renderer.setSize(innerWidth, innerHeight, true);
  rt.setSize(w, h); blitMat.uniforms.res.value.set(w, h);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  while (dt > 0) { const h = Math.min(dt, 1 / 120); step(h); dt -= h; }
  flame.scale.y = 1 + Math.sin(now * 0.02) * 0.08;
  lantern.intensity = 26 + Math.sin(now * 0.013) * 0.6 + Math.sin(now * 0.037) * 0.4;
  updateCamera();
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(blitScene, blitCam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for automated captures / quick checks in the console.
window.rg = { player, keys, setCam, get camMode() { return camMode; }, groundHeight };
