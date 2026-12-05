// index.html's scene. Default: the greybox churchyard (#61), a flat 30 x 30 m yard, bright flat light,
// grey box headstones, a fence with the wagon at the gate and one marked grave (orange post) as an
// undug mound. ?dug opens the marked grave with the body in it.
// ?night: the look-dev night plot (one open grave, lantern, moon); ?still, ?grey and ?audio imply it,
// and gyms/lighting.html sets window.RG_SCENE = 'night'. ?audio&restless keeps the churchyard: since #93 the threat
// cues play there by default (web/game/nightMix.js + web/game/threats.js), so it is the plain churchyard.
// WASD walk, Shift sprint, Space jump, mouse look, V toggles first person / over-the-shoulder.
// ?cam=ots starts in the over-the-shoulder view.
// Photo mode: P saves a PNG of the gameplay camera (debug text hidden); 1-4 jump to the look-dev
// still presets; ?still=1..4 opens on a preset with the HUD hidden; ?grey=1 renders greyscale.
import * as THREE from 'three';
import { hex } from './palette.js';
import { setupBodies } from './game/plotBodies.js';
import { gameEvents, graveOutcome } from './game/events.js';
import { buildTerrain } from './night/terrain.js';
import { bareTree, yewTree } from './night/trees.js';
import { ghoul, zombie, ghost } from './night/monsters.js';
import { OUTCOMES, OUTCOME_INFO, drawWheel } from './game/digWheel.js';
import { CHARMS, CharmLoadout, setupCharms } from './game/charms.js';
import { drawSlots } from './game/slotMachine.js';
import { LAYOUT, buildLayout, terrainHeight, distances } from './layouts.js';
import { makeMinigame } from './game/digMinigames.js';
import { GRAVE_TYPES, GRAVE_ORDER } from './game/graveDig.js';
import { setupVR } from './xr.js';

const params = new URLSearchParams(location.search);
export const NIGHT = ['night', 'still', 'grey'].some((k) => params.has(k)) || !!LAYOUT || (params.has('audio') && !params.has('restless')) || globalThis.RG_SCENE === 'night';
// The yard's marked grave is dug in play (#62): hold left mouse at it. ?dug starts it dug out with the lid off,
// ?dig=fast digs it in about 3 s. The night plot's grave is simply open.
const DUG = !NIGHT && params.has('dug');
// ?wheel=clinger (or body, loot, empty, chaser, mimic) forces where the dig wheel lands (#96); ?calm forces a plain body.
const WHEEL_FORCE = (() => { const w = (params.get('wheel') || '').toLowerCase(); return w && (OUTCOMES.includes(w) || w === 'jackpot') ? w : params.has('calm') ? 'body' : null; })();
// ?dig=slots digs with the slot machine (#111) instead of the wheel; ?dig=fast shortens the dig; ?dig=slots,fast both.
const DIG_MODES = (params.get('dig') || '').toLowerCase().split(',');
// ?charms=rabbit,coin starts the night holding those charms (#110) with no pick; ?charms=none skips the pick.
const CHARMS_PARAM = params.has('charms') ? (params.get('charms') || '').toLowerCase().split(',').map((c) => c.trim()).filter((c) => c in CHARMS) : null;
// ?grave=fresh (or plain, pauper) picks the kind of grave the marked one starts as (#69); Dig again moves on to the next.
const GRAVE_TYPE = GRAVE_TYPES[params.get('grave')] ? params.get('grave') : 'plain';
const DIG_SECONDS = DIG_MODES.includes('fast') ? 3 : 20;

// ---------- tunables ----------
const BODY = { radius: 0.28, height: 1.8, eye: 1.64, shoulder: 1.45 };
const MOVE = { walk: 3.2, sprint: 5.8, accelGround: 28, accelAir: 5, gravity: 20, jump: 5.4 };
// Reference plot, all in metres. +X runs from the grave toward the wagon; the wall is the -Z edge.
// Greybox yard: the gate is in the middle of the south (+Z) fence, the marked grave 13.5 m north of the spawn.
// ?layout=a|b|c (#116): one of three full 20-grave churchyard layouts in the night look (web/layouts.js).
const PLOT = LAYOUT ? LAYOUT.plot : NIGHT ? { w: 14, d: 10 } : { w: 30, d: 30 };
// The marked grave: one body-length long, shoulder-deep on the crew body; lies along X, head to the west.
const GRAVE = { length: 1.9, width: 0.8, depth: BODY.shoulder, cx: LAYOUT ? LAYOUT.grave.cx : NIGHT ? -3.2 : 0, cz: LAYOUT ? LAYOUT.grave.cz : NIGHT ? 0.3 : -3, rim: 0.16 };
// Walk from the grave's foot (east end) to the wagon's near side: about two graves' walk.
export const WAGON_WALK = 6.0;
const WAGON = { bedW: 1.4, bedL: 2.4, bedH: 0.95, cz: -0.5 };
WAGON.cx = GRAVE.cx + GRAVE.length / 2 + WAGON_WALK + WAGON.bedW / 2;
if (!NIGHT) Object.assign(WAGON, { cx: 0, cz: PLOT.d / 2 - 0.6 - WAGON.bedL / 2 }); // just inside the gate, shafts out through it
if (LAYOUT) Object.assign(WAGON, LAYOUT.wagon); // the wagon spot, outside the gate
const GATE = { hw: 1.1 };                     // half-width of the gate gap in the south fence (yard)
// Closed graves in the yard (x, z of the grave's centre; headstone at the west end). Row 1 has a gap for the marked grave.
const YARD_GRAVES = NIGHT ? [] : [[-10, GRAVE.cz], [-5, GRAVE.cz], [5, GRAVE.cz], [10, GRAVE.cz], [-7.5, GRAVE.cz - 6], [0, GRAVE.cz - 6], [7.5, GRAVE.cz - 6]];
const SPAWN = LAYOUT ? LAYOUT.spawn : NIGHT ? [-6.2, 2.4, -1.2] : [0, GRAVE.cz + 13.5, 0]; // x, z, yaw (0 looks -Z, at the marked grave)
const PIT = { cx: GRAVE.cx, cz: GRAVE.cz, hx: GRAVE.length / 2, hz: GRAVE.width / 2, depth: GRAVE.depth }; // half-extents
// Night plot: the spoil heap beside its open grave. (In the yard the dig sim owns the mound and the heap.)
const MOUND = { cx: GRAVE.cx, cz: GRAVE.cz + GRAVE.width / 2 + 0.95, rx: 1.25, rz: 0.75, h: 0.75 };
const OTS = { right: 0.7, up: 0.1, back: 2.5 };
const LOW_RES_HEIGHT = 400; // internal render height, upscaled with hard pixels

let camMode = params.get('cam') === 'ots' ? 'ots' : 'fp';
const VIEW = params.get('view'); // capture views: 'top' (orthographic plan) or 'hero'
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
  uniforms: { tDiffuse: { value: rt.texture }, res: { value: new THREE.Vector2(4, 4) },
              exposure: { value: 1 }, grey: { value: 0 }, encode: { value: NIGHT ? 1 : 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 res; uniform float exposure; uniform float grey; uniform float encode; varying vec2 vUv;
    float bayer(vec2 p){ int x=int(mod(p.x,4.0)); int y=int(mod(p.y,4.0)); int i=x+y*4;
      float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;
      m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
      for(int k=0;k<16;k++){ if(k==i) return m[k]/16.0-0.5; } return 0.0; }
    void main(){
      vec2 px = floor(vUv*res);
      vec3 c = texture2D(tDiffuse, (px+0.5)/res).rgb * exposure;
      // Night plot (#113): the render target reads back linear; encode to sRGB for the screen (the yard keeps its old look).
      c = mix(c, mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), c)), encode);
      c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), grey); // value check: greyscale
      float levels = 24.0;                       // ~5-bit colour, PS1-era banding
      c = floor(c*levels + bayer(px) + 0.5)/levels;
      gl_FragColor = vec4(clamp(c,0.0,1.0), 1.0);
    }`,
  depthTest: false, depthWrite: false,
});
blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));

// ---------- scene ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(NIGHT ? hex('VOID') : 0xb8bcc4);
if (NIGHT) scene.fog = new THREE.FogExp2(hex('VOID'), LAYOUT ? 0.02 : 0.045);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);

// Palette colours only. A material may use a lighter or darker shade of its own colour
// (cut earth is lighter dirt, the grave's inside is darker dirt), as on the swatch sheet.
const shade = (k, f) => { const c = new THREE.Color(hex(k)); return f >= 1 ? c.lerp(new THREE.Color(1, 1, 1), f - 1) : c.multiplyScalar(f); };
const mat = (k, extra = {}, f = 1) => new THREE.MeshLambertMaterial({ color: shade(k, f), flatShading: true, ...extra });
const grey = (v) => new THREE.MeshLambertMaterial({ color: new THREE.Color(v, v, v), flatShading: true });
// Night plot (#113): the cycle-3 look from the Godot look-dev, per docs/art/style.md. The painted pixel-art swatch
// textures (web/swatches/tex-*.png, palette ramps) at about 32 texels per metre, nearest filtering, laid on a
// world-aligned planar grid (planarUV) so neighbouring boxes share one pixel size. Ground textures are 64 px over 2 m,
// props 32 px over 1 m.
const TEX = {};
if (NIGHT) {
  const loader = new THREE.TextureLoader();
  await Promise.all(['dirt', 'turf', 'stone', 'wall', 'wood', 'cloth'].map(async (k) => {
    const t = await loader.loadAsync(new URL(`./swatches/tex-${k}.png`, import.meta.url).href).catch(() => null);
    if (!t) return; // a missing swatch falls back to the flat palette colour
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    TEX[k] = t;
  }));
}
const TILE = { dirt: 2, turf: 2, stone: 1, wall: 1, wood: 1, cloth: 1 }; // metres per texture repeat (32 texels / m)
// UVs from object-space position, per face, on the axis plane the face is closest to: u, v in metres / tile.
function planarUV(geo, tile) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y];
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// A textured palette material: the swatch carries the colour ramp, f darkens or lightens it as shade() does.
const tmat = (tex, f = 1, extra = {}) => {
  if (!TEX[tex]) return mat({ dirt: 'DIRT', turf: 'TURF', stone: 'STONE', wall: 'STONE', wood: 'WOOD', cloth: 'CLOTH' }[tex], extra, f);
  const m = new THREE.MeshLambertMaterial({ map: TEX[tex], color: new THREE.Color(1, 1, 1).multiplyScalar(Math.min(f, 1)), flatShading: true, ...extra });
  m.userData.tile = TILE[tex];
  return m;
};
const M = !NIGHT ? { // greybox: flat greys, one value per kind of thing, so every shape reads (no art pass)
  turf: grey(0.42), dirt: grey(0.5), pile: grey(0.6), cut: grey(0.62), graveDark: grey(0.28), coffin: grey(0.5), lid: grey(0.74), wood: grey(0.56), woodDark: grey(0.38),
  stone: grey(0.78), cloth: grey(0.3), tarp: grey(0.66), iron: grey(0.25), fence: grey(0.34), plot: grey(0.47),
  marker: new THREE.MeshLambertMaterial({ color: 0xff6a1a, flatShading: true }), flame: new THREE.MeshBasicMaterial({ color: 0xffffff }),
} : { turf: tmat('turf'), dirt: tmat('dirt'), pile: tmat('dirt'), cut: mat('DIRT', {}, 1.1),
            graveDark: tmat('dirt', 0.42), wood: tmat('wood'), woodDark: tmat('wood', 0.6), stone: tmat('stone'), wall: tmat('wall'),
            cloth: tmat('cloth'), tarp: tmat('cloth', 0.7), iron: mat('VOID', {}, 1.25),
            flame: new THREE.MeshBasicMaterial({ color: hex('LANTERN') }) };
const collidables = []; // meshes the OTS camera won't pass through
function add(mesh, { collide = true, cast = true, receive = true } = {}, parent = scene) {
  const tile = mesh.material?.userData?.tile;
  if (tile && !mesh.geometry.userData.planar) { planarUV(mesh.geometry, tile); mesh.geometry.userData.planar = true; }
  mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh);
  if (collide) collidables.push(mesh);
  return mesh;
}
function box(w, h, d, m, x, y, z, ry = 0, opts, parent) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z); b.rotation.y = ry; return add(b, opts, parent);
}
function cyl(rt, rb, h, m, x, y, z, segs = 12, opts, parent) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), m);
  c.position.set(x, y, z); return add(c, opts, parent);
}
// Axis-aligned obstacles in xz for the walker: { x0, x1, z0, z1, top }.
const blockers = [];
const block = (x0, x1, z0, z1, top) => blockers.push({ x0, x1, z0, z1, top });

// ---------- ground: a 14 x 10 m dirt plot with a real hole, in a field of turf ----------
const G = NIGHT ? 240 : 40, T = 1; // night: the turf runs out to the backdrop
const HX = PLOT.w / 2, HZ = PLOT.d / 2;
const px0 = PIT.cx - PIT.hx, px1 = PIT.cx + PIT.hx, pz0 = PIT.cz - PIT.hz, pz1 = PIT.cz + PIT.hz;
function slab(x0, x1, z0, z1, m) { box(x1 - x0, T, z1 - z0, m, (x0 + x1) / 2, -T / 2, (z0 + z1) / 2, 0, { cast: false }); }
// Night plot (#114): gentle terrain instead of a flat board: a slope up toward the church, a bank under the wall,
// a worn path in from the south edge to the grave's foot, uneven turf, and level pads under the graves and the wagon.
let terrain = null;
const trees = []; // night plot (#114)
if (NIGHT && !LAYOUT) { // (not in a #116 layout: those bring their own ground)
  const wallZ = -HZ + 0.25;
  const pads = [
    { r: [px0 - 0.75, px1 + 0.35, pz0 - 0.55, MOUND.cz + MOUND.rz * 1.3 + 0.1], level: 0 }, // the open grave, its heap and headstone
    { r: [WAGON.cx - WAGON.bedW / 2 - 0.5, WAGON.cx + WAGON.bedW / 2 + 0.5, WAGON.cz - WAGON.bedL / 2 - 0.4, WAGON.cz + WAGON.bedL / 2 + 2.5], level: 0 }, // wagon + shafts
    { r: [-5.0, -2.2, -3.05, -2.15] },  // settled grave and its cross
    { r: [-6.5, -5.5, -4.0, -3.0] },    // obelisk
    { r: [-0.9, 1.6, 2.25, 3.15] },     // settled grave and its leaning slab
  ];
  terrain = buildTerrain({ pads, hole: [px0, px1, pz0, pz1], wallZ, tex: TEX.turf && { map: TEX.turf, tile: TILE.turf }, dirtTex: TEX.dirt && { map: TEX.dirt },
    colors: { turf: shade('TURF', 1), dirt: shade('DIRT', 1.12) } });
  add(terrain.mesh, { collide: true, cast: false });
  // The grave's own pad round the hole: level trodden-dirt slabs (#113's apron), the terrain's dirt apron runs on round it.
  const [cx0, cx1, cz0, cz1] = terrain.cut, worn = M.dirt;
  slab(cx0, px0, cz0, cz1, worn); slab(px1, cx1, cz0, cz1, worn); slab(px0, px1, cz0, pz0, worn); slab(px0, px1, pz1, cz1, worn);
  // turf beyond the terrain (#113's far field), flat at 0 where the terrain has eased down to meet it
  const far = (x0, x1, z0, z1) => { const t = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), M.turf);
    t.rotation.x = -Math.PI / 2; t.position.set((x0 + x1) / 2, -0.01, (z0 + z1) / 2); add(t, { collide: false, cast: false }); };
  const S = terrain.span;
  far(-G / 2, G / 2, -G / 2, -S); far(-G / 2, G / 2, S, G / 2); far(-G / 2, -S, -S, S); far(S, G / 2, -S, S);
} else if (!LAYOUT) { // the yard's ground, with the grave's hole cut out (the hole is filled by the dig sim's dirt)
  const m = M.plot;
  slab(-HX, px0, -HZ, HZ, m); slab(px1, HX, -HZ, HZ, m); slab(px0, px1, -HZ, pz0, m); slab(px0, px1, pz1, HZ, m);
}
if (!NIGHT) { // faint 2 m grid on the yard floor, for judging distance in the greybox
  const grid = new THREE.GridHelper(PLOT.w, PLOT.w / 2, 0x6c6c6c, 0x6c6c6c);
  grid.position.y = 0.005; grid.material.transparent = true; grid.material.opacity = 0.35; scene.add(grid);
}

// ---------- the grave hole ----------
const D = PIT.depth;
{
// Dark inside: liners just inside the cut, and the floor.
for (const [w, d, x, z] of [[PIT.hx * 2, 0.02, PIT.cx, pz0 + 0.01], [PIT.hx * 2, 0.02, PIT.cx, pz1 - 0.01],
                            [0.02, PIT.hz * 2, px0 + 0.01, PIT.cz], [0.02, PIT.hz * 2, px1 - 0.01, PIT.cz]])
  box(w, D, d, M.graveDark, x, -D / 2, z, 0, { cast: false });
box(PIT.hx * 2, 0.1, PIT.hz * 2, M.graveDark, PIT.cx, -D - 0.1, PIT.cz, 0, { cast: false });
// Night plot: coffin lid at the bottom; its top is the floor you stand on.
if (NIGHT) box(1.75, 0.05, 0.55, M.woodDark, PIT.cx, -D - 0.025, PIT.cz, 0, { collide: false });
// Lighter cut-earth rim round the mouth.
{
  const r = GRAVE.rim, h = 0.03;
  box(PIT.hx * 2 + 2 * r, h, r, M.cut, PIT.cx, h / 2, pz0 - r / 2, 0, { cast: false, collide: false });
  box(PIT.hx * 2 + 2 * r, h, r, M.cut, PIT.cx, h / 2, pz1 + r / 2, 0, { cast: false, collide: false });
  box(r, h, PIT.hz * 2, M.cut, px0 - r / 2, h / 2, PIT.cz, 0, { cast: false, collide: false });
  box(r, h, PIT.hz * 2, M.cut, px1 + r / 2, h / 2, PIT.cz, 0, { cast: false, collide: false });
}

}
// Night plot: spoil heap beside the grave (south side): squashed dome on a low skirt; collision uses the dome.
if (NIGHT) {
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.pile);
  mound.scale.set(MOUND.rx, MOUND.h, MOUND.rz); mound.position.set(MOUND.cx, 0, MOUND.cz); add(mound);
  const skirt = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2), M.dirt);
  skirt.scale.set(MOUND.rx * 1.3, 0.16, MOUND.rz * 1.3); skirt.position.set(MOUND.cx, 0, MOUND.cz); add(skirt, { collide: false });
}
// Shovel stuck in the heap, leaning toward the grave: wood handle and T-grip, iron blade half buried.
if (NIGHT) {
  const sh = new THREE.Group(); sh.position.set(MOUND.cx + 0.45, 0.55, MOUND.cz - 0.05); sh.rotation.set(-0.3, 0.4, 0.15); scene.add(sh);
  cyl(0.018, 0.022, 1.0, M.wood, 0, 0.45, 0, 6, { collide: false }, sh);
  box(0.15, 0.035, 0.035, M.wood, 0, 0.96, 0, 0, { collide: false }, sh);
  box(0.24, 0.3, 0.015, M.iron, 0, -0.12, 0, 0, { collide: false }, sh);
}

// Lantern on the grave's north lip, near the foot: the warm pool (night plot only).
const LANT = new THREE.Vector3(PIT.cx + 0.45, 0.03, pz0 - 0.2);
let flame = null, lantern = null;
if (NIGHT) {
flame = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.18, 0.13), M.flame);
flame.position.set(LANT.x, LANT.y + 0.13, LANT.z); scene.add(flame);
box(0.2, 0.03, 0.2, M.iron, LANT.x, LANT.y + 0.015, LANT.z, 0, { collide: false, cast: false });
box(0.2, 0.03, 0.2, M.iron, LANT.x, LANT.y + 0.24, LANT.z, 0, { collide: false, cast: false });
for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.02, 0.24, 0.02, M.iron, LANT.x + ox * 0.085, LANT.y + 0.13, LANT.z + oz * 0.085, 0, { collide: false, cast: false });
{
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.09, 4), M.iron);
  cap.position.set(LANT.x, LANT.y + 0.3, LANT.z); cap.rotation.y = Math.PI / 4; add(cap, { collide: false, cast: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 4, 10), M.iron);
  ring.position.set(LANT.x, LANT.y + 0.4, LANT.z); add(ring, { collide: false, cast: false });
}
lantern = new THREE.PointLight(hex('LANTERN'), 1, 4, 1.3); // low decay: soft, wide falloff
lantern.position.set(LANT.x, LANT.y + 0.4, LANT.z); lantern.castShadow = true;
lantern.shadow.mapSize.set(512, 512); lantern.shadow.bias = -0.004; lantern.shadow.radius = 4;
lantern.shadow.camera.near = 0.05;
scene.add(lantern);
}

let layoutWorld = null;
if (LAYOUT) layoutWorld = buildLayout(LAYOUT, { scene, M, mat, tmat, shade, box, cyl, add, block, PIT });
else if (NIGHT) {
// ---------- headstones: four, mixed shapes ----------
function stoneGroup(x, z, ry = 0, lean = 0) {
  const g = new THREE.Group(); g.position.set(x, terrain.levelAt(x, z), z); g.rotation.set(0, ry, 0); // on its level pad (#114)
  const inner = new THREE.Group(); inner.rotation.x = lean; g.add(inner); scene.add(g); return inner;
}
{ // 1. Round-topped slab at the head (west end) of the open grave, facing east.
  const x = px0 - 0.35, z = PIT.cz, g = stoneGroup(x, z, Math.PI / 2, -0.04);
  box(0.7, 0.75, 0.14, M.stone, 0, 0.375, 0, 0, {}, g);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.14, 12, 1, false, Math.PI / 2, Math.PI), M.stone);
  top.rotation.x = Math.PI / 2; top.position.y = 0.75; add(top, {}, g);
  box(0.85, 0.12, 0.3, M.stone, 0, 0.06, 0, 0, { collide: false }, g);
  block(x - 0.15, x + 0.15, z - 0.43, z + 0.43, 1.1 + terrain.levelAt(x, z));
}
{ // 2. Cross on the settled grave to the north.
  const x = -4.45, z = -2.6, g = stoneGroup(x, z, Math.PI / 2);
  box(0.16, 1.25, 0.14, M.stone, 0, 0.625, 0, 0, {}, g);
  box(0.62, 0.15, 0.14, M.stone, 0, 0.95, 0, 0, {}, g);
  box(0.4, 0.2, 0.3, M.stone, 0, 0.1, 0, 0, { collide: false }, g);
  block(x - 0.15, x + 0.15, z - 0.31, z + 0.31, 1.25 + terrain.levelAt(x, z));
}
{ // 3. Squat obelisk in the corner by the wall.
  const x = -6.0, z = -3.5, g = stoneGroup(x, z, Math.PI / 4);
  box(0.6, 0.3, 0.6, M.stone, 0, 0.15, 0, 0, {}, g);
  cyl(0.12 * Math.SQRT2, 0.26 * Math.SQRT2, 1.5, M.stone, 0, 1.05, 0, 4, {}, g);
  cyl(0, 0.17 * Math.SQRT2, 0.25, M.stone, 0, 1.92, 0, 4, {}, g);
  block(x - 0.42, x + 0.42, z - 0.42, z + 0.42, 2.0 + terrain.levelAt(x, z));
}
{ // 4. Thin slab on the settled grave to the south-east, leaning back.
  const x = -0.55, z = 2.7, g = stoneGroup(x, z, Math.PI / 2, -0.21);
  box(0.6, 0.95, 0.1, M.stone, 0, 0.45, 0, 0, {}, g);
  block(x - 0.25, x + 0.1, z - 0.32, z + 0.32, 0.95 + terrain.levelAt(x, z));
}
// Two old, settled graves as low mounds so the open one reads as one of a row.
for (const [x, z] of [[-3.2, -2.6], [0.6, 2.7]]) box(1.8, 0.1, 0.75, M.dirt, x, 0.04 + terrain.levelAt(x, z), z, 0, { collide: false, cast: false });

{ // churchyard wall along the north edge, standing on its bank (#114), in the wall texture (#113): footed a little into the turf
  const z = -HZ + 0.25, y = terrain.heightAt(0, z) - 0.1;
  box(PLOT.w, 1.2, 0.5, M.wall, 0, y + 0.6, z);
  box(PLOT.w, 0.12, 0.62, M.stone, 0, y + 1.26, z, 0, { collide: false });
  for (const x of [-4.5, 2.5]) {
    box(0.6, 1.6, 0.7, M.wall, x, y + 0.8, z);
    box(0.7, 0.1, 0.8, M.stone, x, y + 1.65, z, 0, { collide: false });
  }
  block(-HX, HX, -HZ, -HZ + 0.6, y + 1.7);
}
// Trees (#114): a yew by the church beyond the wall, two gnarled bare trees by the wall, one out past the wagon.
{
  const bark = mat('WOOD', {}, 0.32), needles = mat('TURF', {}, 0.5);
  const plant = (t, x, z, ry = 0) => { t.position.set(x, terrain.heightAt(x, z), z); t.rotation.y = ry; t.name = 'tree'; scene.add(t); trees.push(t); return t; };
  plant(yewTree({ height: 6.5, seed: 11, trunkMat: bark, crownMat: needles }), 1.2, -8.6);
  plant(bareTree({ height: 5.2, lean: 0.22, seed: 5, mat: bark }), -6.3, -6.2, 0.4);
  plant(bareTree({ height: 4.4, lean: -0.18, seed: 9, mat: bark }), 5.9, -6.0, 2.1);
  plant(bareTree({ height: 4.8, lean: 0.12, seed: 23, mat: bark }), 9.0, 3.6, 1.0);
}

// ---------- backdrop (#113): the church past the plot's west edge, yews, and a far skyline against the haze ----------
{ // Church: nave along Z with a pitched roof, a west tower and spire. Same coursed wall stone, darkened by distance and fog.
  const cx = -17, cz = -3, sm = tmat('wall', 0.75), roofM = tmat('stone', 0.45);
  box(6, 7, 12, sm, cx, 3.5, cz, 0, { collide: false });
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 12.4, 3, 1), roofM);
  // a 3-sided prism along Z, apex up (local z becomes world up), flattened to a 4.3 m pitch
  roof.rotation.x = -Math.PI / 2; roof.scale.set(1, 1, 0.75); roof.position.set(cx, 7 + 0.375 * 3.8, cz); add(roof, { collide: false });
  box(3.6, 14, 3.6, sm, cx + 0.4, 7, cz + 7.6, 0, { collide: false });                 // tower at the south-west
  box(4.0, 0.5, 4.0, roofM, cx + 0.4, 14.25, cz + 7.6, 0, { collide: false });          // parapet
  const spire = new THREE.Mesh(new THREE.ConeGeometry(1.9, 7, 4), roofM); spire.rotation.y = Math.PI / 4; spire.position.set(cx + 0.4, 18, cz + 7.6); add(spire, { collide: false });
  // A pair of narrow lancet windows on the east wall (toward the plot), dark glass.
  for (const z of [cz - 3, cz, cz + 3]) box(0.08, 2.2, 0.7, mat('VOID', {}, 1.6), cx + 3.02, 3.6, z, 0, { collide: false, cast: false });
}
{ // Yews round the churchyard edge: dark low-poly cones (turf green, shaded), clear of the plot and the church.
  const yewM = tmat('turf', 0.8), trunkM = tmat('wood', 0.5);
  const rnd = (() => { let q = 11; return () => (q = (q * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.2, r = 21 + rnd() * 12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.85;
    if (x < -10 && Math.abs(z + 1) < 11) continue; // keep the church clear
    const h = 3.2 + rnd() * 2.2;
    const t = new THREE.Mesh(new THREE.ConeGeometry(h * 0.33, h, 6), yewM); t.position.set(x, 0.6 + h / 2, z); t.rotation.y = rnd() * 3; add(t, { collide: false });
    box(0.35, 0.8, 0.35, trunkM, x, 0.4, z, 0, { collide: false });
  }
}
{ // Far skyline: hills and treetops as a silhouette band at 110 m, unfogged, a shade darker than the horizon haze.
  const n = 96, R = 110, pos = [], idx = [];
  const sky = new THREE.Color(hex('VOID')).lerp(new THREE.Color(hex('MOON')), 0.13);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, h = 4 + 3 * Math.sin(a * 3 + 1) + 2 * Math.sin(a * 7) + (i % 3 === 0 ? 2.5 : 0) * (0.5 + 0.5 * Math.sin(a * 11));
    pos.push(Math.cos(a) * R, -2, Math.sin(a) * R, Math.cos(a) * R, h, Math.sin(a) * R);
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const band = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: sky, fog: false, side: THREE.DoubleSide }));
  band.renderOrder = -1; scene.add(band);
}

} else buildYard();

// ---------- greybox yard: fence with a gate gap, rows of closed graves with box headstones, the marked grave ----------
function buildYard() {
  const H = 1.2, T = 0.12, phys = 3.0; // fence height and thickness; the ragdoll's colliders go higher so it can't be flung over
  const rail = (x0, x1, z0, z1) => {
    box(x1 - x0, H, z1 - z0, M.fence, (x0 + x1) / 2, H / 2, (z0 + z1) / 2);
    blockers.push({ x0, x1, z0, z1, top: H, physTop: phys });
  };
  rail(-HX, HX, -HZ, -HZ + T);                       // north
  rail(-HX, -HX + T, -HZ, HZ); rail(HX - T, HX, -HZ, HZ); // west, east
  rail(-HX, -GATE.hw, HZ - T, HZ); rail(GATE.hw, HX, HZ - T, HZ); // south, either side of the gate gap
  for (const sx of [-1, 1]) box(0.3, 1.8, 0.3, M.fence, sx * (GATE.hw + 0.15), 0.9, HZ - T / 2); // gate posts
  // The gap itself: the wagon stands in it; an unseen barrier on the fence line stops anything slipping past.
  blockers.push({ x0: -GATE.hw, x1: GATE.hw, z0: HZ - T, z1: HZ, top: phys, physTop: phys, hidden: true });
  // Closed graves: low mound + a grey box headstone at the head (west) end. The marked grave is the gap in row 1.
  for (const [x, z] of YARD_GRAVES) {
    box(1.9, 0.12, 0.8, M.dirt, x, 0.06, z, 0, { collide: false, cast: false });
    const hx = x - 0.95 - 0.12;
    box(0.2, 1.0, 0.7, M.stone, hx, 0.5, z);
    block(hx - 0.1, hx + 0.1, z - 0.35, z + 0.35, 1.0);
  }
  // The marked grave: a tall orange post with a flag at its head, over the undug mound.
  const mx = GRAVE.cx - GRAVE.length / 2 - 0.25;
  box(0.14, 2.6, 0.14, M.marker, mx, 1.3, GRAVE.cz);
  box(0.04, 0.45, 0.7, M.marker, mx, 2.35, GRAVE.cz + 0.38, 0, { collide: false });
  block(mx - 0.07, mx + 0.07, GRAVE.cz - 0.07, GRAVE.cz + 0.07, 2.6);
}

// ---------- the wagon: side-on at the far (east) edge, shafts to the south ----------
{
  const g = new THREE.Group(); g.position.set(WAGON.cx, 0, WAGON.cz); scene.add(g);
  const { bedW: bw, bedL: bl, bedH: h } = WAGON;
  box(bw, 0.08, bl, M.wood, 0, h, 0, 0, {}, g);                                   // bed
  for (const sx of [-1, 1]) box(0.05, 0.4, bl, M.wood, sx * (bw / 2 - 0.025), h + 0.24, 0, 0, {}, g); // sideboards
  box(bw, 0.55, 0.05, M.wood, 0, h + 0.31, bl / 2 - 0.025, 0, {}, g);             // headboard (south)
  box(bw, 0.4, 0.05, M.wood, 0, h + 0.24, -bl / 2 + 0.025, 0, {}, g);             // tailboard
  for (const [wz, wr] of [[-0.75, 0.62], [0.75, 0.5]]) {                        // big wheels behind, small in front
    box(bw + 0.35, 0.07, 0.07, M.woodDark, 0, wr, wz, 0, { collide: false }, g);
    for (const sx of [-1, 1]) wheel(g, sx * (bw / 2 + 0.12), wr, wz, wr);
  }
  for (const sx of [-1, 1]) {                                                    // shafts, resting on the ground
    const a = new THREE.Vector3(sx * 0.42, h - 0.08, bl / 2 - 0.3), b = new THREE.Vector3(sx * 0.55, 0.05, bl / 2 + 2.3);
    const s = box(0.07, 0.07, a.distanceTo(b), M.wood, 0, 0, 0, 0, { collide: false }, g);
    s.position.copy(a).add(b).multiplyScalar(0.5); s.lookAt(b.clone().add(g.position));
  }
  // Oilcloth tarp over the back half: a sagging hump with skirts down the sides.
  const tarp = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.75, 3, 8), M.tarp);
  tarp.rotation.x = Math.PI / 2; tarp.scale.set(1.85, 1.0, 0.55); tarp.position.set(0, h + 0.38, -0.45); add(tarp, { collide: false }, g);
  for (const sx of [-1, 1]) {
    const sk = box(0.03, 0.35, 1.45, M.tarp, sx * (bw / 2 + 0.03), h + 0.3, -0.45, 0, { collide: false }, g);
    sk.rotation.z = sx * 0.1;
  }
  blockers.push({ x0: WAGON.cx - bw / 2 - 0.2, x1: WAGON.cx + bw / 2 + 0.2, z0: WAGON.cz - bl / 2, z1: WAGON.cz + bl / 2, top: h + 0.7, wagon: true });
}
function wheel(parent, x, y, z, r) {
  const w = new THREE.Group(); w.position.set(x, y, z); w.rotation.z = Math.PI / 2; parent.add(w);
  cyl(r, r, 0.07, M.iron, 0, 0, 0, 18, { collide: false }, w);               // iron tyre
  cyl(r - 0.05, r - 0.05, 0.08, M.wood, 0, 0, 0, 18, { collide: false }, w);  // felloe
  cyl(r - 0.12, r - 0.12, 0.09, M.graveDark, 0, 0, 0, 18, { collide: false }, w); // gaps between spokes
  cyl(0.09, 0.09, 0.2, M.wood, 0, 0, 0, 8, { collide: false }, w);           // hub
  for (let i = 0; i < 6; i++) box((r - 0.08) * 2, 0.095, 0.04, M.wood, 0, 0, 0, i * Math.PI / 6, { collide: false }, w);
}

// ---------- lighting ----------
// One cold moon with shadows, a low cold ambient, light fog toward the edges, and the lantern's
// warm pool round the grave mouth. These are the baked values; gyms/lighting.html tunes them live.
export const LIGHT_DEFAULTS = {
  moonColor: '#9fb4e8',   // palette MOON
  moonIntensity: 2.2,
  moonElevation: 19,      // degrees above the horizon (#113: low enough to sit in the westward stills' sky)
  moonAzimuth: 290,       // degrees, 0 = +Z (south), 90 = +X (toward the wagon)
  ambient: 0.9,           // cold sky fill (hemisphere: moon blue above, night void below)
  fogDensity: LAYOUT ? 0.02 : 0.038, // the full yard (#116) needs to see across 30 m
  lanternColor: '#f2a144', // palette LANTERN
  lanternIntensity: 6,
  lanternRadius: 4.5,     // metres to where the pool fades to nothing
  exposure: 1.0,
  valueCheck: false,      // greyscale render
  darkScreen: false,      // exposure -30% to mimic a dim monitor
};
const LIGHT = { ...LIGHT_DEFAULTS };
let moon, ambient, moonDisc;
if (NIGHT) {
moon = new THREE.DirectionalLight(hex('MOON'), 1);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, LAYOUT ? { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 100 } : { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 80 });
if (LAYOUT) moon.shadow.mapSize.set(4096, 4096);
moon.shadow.bias = -0.0015; moon.shadow.normalBias = 0.02;
scene.add(moon); scene.add(moon.target);
ambient = new THREE.HemisphereLight(hex('MOON'), hex('VOID'), 1);
scene.add(ambient);
}
function applyLight(patch = {}) {
  Object.assign(LIGHT, patch);
  blitMat.uniforms.exposure.value = LIGHT.exposure * (LIGHT.darkScreen ? 0.7 : 1);
  blitMat.uniforms.grey.value = LIGHT.valueCheck ? 1 : 0;
  if (!NIGHT) return; // the greybox yard keeps its flat daylight
  const el = THREE.MathUtils.degToRad(LIGHT.moonElevation), az = THREE.MathUtils.degToRad(LIGHT.moonAzimuth);
  moon.color.set(LIGHT.moonColor); moon.intensity = LIGHT.moonIntensity;
  moon.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(30);
  moonDisc.position.copy(moon.position).normalize().multiplyScalar(100); moonDisc.lookAt(0, 0, 0);
  moonDisc.material.color.set(LIGHT.moonColor).lerp(new THREE.Color(1, 1, 1), 0.45);
  ambient.intensity = LIGHT.ambient;
  if (scene.fog) scene.fog.density = LIGHT.fogDensity;
  lantern.color.set(LIGHT.lanternColor); lantern.intensity = LIGHT.lanternIntensity; lantern.distance = LIGHT.lanternRadius;
  flame.material.color.set(LIGHT.lanternColor);
}
if (NIGHT) {
// The moon (#113): a bright disc with a soft two-step halo (palette MOON), placed along the moonlight's direction.
moonDisc = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex('MOON')).lerp(new THREE.Color(1, 1, 1), 0.45), fog: false }));
for (const [r, o] of [[7.5, 0.22], [12, 0.1]]) {
  const h = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: hex('MOON'), fog: false, transparent: true, opacity: o, depthWrite: false }));
  h.position.z = -0.05; moonDisc.add(h);
}
scene.add(moonDisc);
// Sky dome: void overhead, fading to a moonlit haze at the horizon (both palette colours).
{
  const g = new THREE.SphereGeometry(150, 24, 12), c = [], top = new THREE.Color(hex('VOID')), low = new THREE.Color(hex('VOID')).lerp(new THREE.Color(hex('MOON')), 0.32);
  const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) { const t = THREE.MathUtils.clamp(pa.getY(i) / 150, 0, 1); const k = Math.pow(1 - t, 3); const col = top.clone().lerp(low, k); c.push(col.r, col.g, col.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
}
// Stars.
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = rnd() * Math.PI * 2, v = 0.08 + rnd() * 0.9;
    pos.set([Math.cos(u) * Math.cos(v) * 120, Math.sin(v) * 120, Math.sin(u) * Math.cos(v) * 120], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: hex('MOON'), size: 1.3, sizeAttenuation: false, fog: false })));
}
} else { // greybox: bright, even daylight so every shape reads; one soft sun for shape, a strong sky fill
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-12, 24, 9); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 });
  sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.0));
}

applyLight();

// ---------- the body in the grave + the wagon's load bed (host-simulated physics) ----------
const haul = await setupBodies({
  scene, layout: { PIT, MOUND, WAGON, terrain: terrain && { trimesh: terrain.trimesh, cut: terrain.cut } }, dom: renderer.domElement,
  blockers: blockers.filter((b) => !b.wagon).map((b) => ({ ...b, top: b.physTop ?? b.top })), // the wagon has its own colliders
  materials: { body: mat('CLOTH', {}, 0.85), head: mat('CLOTH', {}, 1.08) },
  dig: NIGHT ? null : { seconds: DIG_SECONDS, done: DUG, fast: DIG_MODES.includes('fast'), force: WHEEL_FORCE, variant: DIG_MODES.includes('slots') ? 'slots' : 'wheel', type: GRAVE_TYPE },
  canDig: (eye) => canDig(eye),
  canPry: () => canPry(),
});
const dig = haul.dig; // host sim of the marked grave (yard only)
// Digging (#69): the kind of grave picks the minigame. A plain grave has the roulette wheel (#96): a click sends 'spin'
// (or 'nudge' while it spins) to the host's dig sim. A fresh or pauper's grave has a timing minigame on the client
// (web/game/digMinigames.js): the click is judged there and the dirt it throws out goes to the host (dig.stroke).
// Returns 'spin' | 'nudge' | 'hit' | 'miss' | null.
let digMini = dig ? makeMinigame(dig.minigame) : null;
function digClick() {
  if (!dig || dig.done || haul.isDragging() || !canDig(eyeRay())) return null;
  if (!digMini) return dig.click('local');
  const r = digMini.click();
  if (r) dig.stroke('local', r.add);
  return r?.q ?? null;
}
// What marks each kind of grave (#69): a headstone for the old one, flowers on the fresh one, nothing on a pauper's.
const graveClues = {};
if (dig) {
  const mx = GRAVE.cx - GRAVE.length / 2 - 0.25;
  graveClues.plain = box(0.16, 0.8, 0.6, M.stone, mx - 0.22, 0.4, GRAVE.cz - 0.05, 0, { collide: false });
  const fl = new THREE.Group(); scene.add(fl); graveClues.fresh = fl;
  const petals = [new THREE.MeshLambertMaterial({ color: 0xc8324a }), new THREE.MeshLambertMaterial({ color: 0xe8c840 }), new THREE.MeshLambertMaterial({ color: 0xf0f0f0 })];
  for (let i = 0; i < 9; i++) {
    const x = GRAVE.cx - 0.6 + (i % 3) * 0.55 + (i * 0.37 % 0.2), z = GRAVE.cz - 0.25 + Math.floor(i / 3) * 0.25;
    box(0.02, 0.32, 0.02, M.wood, x, 0.5, z, 0, { collide: false, cast: false }, fl);
    box(0.12, 0.08, 0.12, petals[i % 3], x, 0.68, z, i, { collide: false }, fl);
  }
}
function showGraveClue() { for (const [k, o] of Object.entries(graveClues)) o.visible = k === dig?.type && (k !== 'fresh' || dig.state.level < 2); }
showGraveClue();
/** Make the marked grave another kind (with it reset): its clue and its minigame. */
function setGraveType(type) { if (!dig) return; dig.setType(type); digMini = makeMinigame(dig.minigame); showGraveClue(); }
const digView = dig ? makeDigView(dig) : null;

// ---------- dig: who can dig, and the view of the sim's state ----------
// In reach (#73): by where you stand, not where the crosshair points.
//  - standing on/over the grave (or down in it): digs whichever way you face;
//  - within DIG_REACH m of its edge (rim, either end, the spoil-heap side): digs when roughly facing the grave;
//  - never while looking up at the sky.
const DIG_REACH = 1.7, DIG_FACING = Math.cos(THREE.MathUtils.degToRad(80));
function canDig(eye) {
  if (!dig || dig.done) return false;
  const p = player.pos, ddx = Math.max(Math.abs(p.x - PIT.cx) - PIT.hx, 0), ddz = Math.max(Math.abs(p.z - PIT.cz) - PIT.hz, 0);
  const dist = Math.hypot(ddx, ddz);
  if (dist > DIG_REACH || eye.dir.y > 0.45) return false;
  if (dist < 0.05) return true; // over the grave
  // Facing: the flat look direction within 80° of the nearest point of the grave's edge.
  const nx = THREE.MathUtils.clamp(p.x, PIT.cx - PIT.hx, PIT.cx + PIT.hx) - p.x, nz = THREE.MathUtils.clamp(p.z, PIT.cz - PIT.hz, PIT.cz + PIT.hz) - p.z;
  const lx = eye.dir.x, lz = eye.dir.z, ll = Math.hypot(lx, lz);
  if (ll < 1e-3) return true; // looking straight down
  return (lx * nx + lz * nz) / (ll * dist) >= DIG_FACING;
}
// Crack the lid (#63): hold E standing at the rim (within 1 m of the hole) or down in the pit.
function canPry() {
  if (!dig || !dig.canPry) return false;
  const p = player.pos, ddx = Math.max(Math.abs(p.x - PIT.cx) - PIT.hx, 0), ddz = Math.max(Math.abs(p.z - PIT.cz) - PIT.hz, 0);
  return Math.hypot(ddx, ddz) <= 1.0 && p.y < 1.0;
}
function makeDigView(dig) {
  const dome = (m) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), m); add(o, { collide: false }); return o; };
  const fill = box(PIT.hx * 2, 1, PIT.hz * 2, M.cut, PIT.cx, 0, PIT.cz, 0, { collide: false, cast: false });
  const mound = dome(M.pile), heap = dome(M.pile), heapSkirt = dome(M.dirt);
  // Coffin: a closed box at the bottom of the pit; the lid is its own piece (it comes off in the next step).
  const c = dig.p.coffin, y0 = -PIT.depth, W = c.wall, g = new THREE.Group(); g.position.set(PIT.cx, 0, PIT.cz); scene.add(g);
  box(c.l, W, c.w, M.coffin, 0, y0 + W / 2, 0, 0, { collide: false }, g);
  for (const sz of [-1, 1]) box(c.l, c.h - W, W, M.coffin, 0, y0 + (c.h - W) / 2, sz * (c.w / 2 - W / 2), 0, { collide: false }, g);
  for (const sx of [-1, 1]) box(W, c.h - W, c.w - 2 * W, M.coffin, sx * (c.l / 2 - W / 2), y0 + (c.h - W) / 2, 0, 0, { collide: false }, g);
  const lid = box(c.l + 0.04, W, c.w + 0.04, M.lid, 0, dig.coffinTop - W / 2, 0, 0, { collide: false }, g);
  const offTurf = new THREE.Vector3(PIT.hx + 0.75, W / 2, 0.1); // where a lifted lid lies, on the turf past the grave's foot
  const lidRest = lid.position.clone(), turfYaw = Math.PI / 2 + 0.2, FLIP = 0.7;
  let shown = -1, flip = dig.state.lidOn ? -1 : 1; // -1 on the coffin, 0..1 flying off, 1 on the turf
  return {
    lid, coffin: g,
    get flip() { return flip; },
    /** Dig again: lid back on the coffin, fill and mounds redrawn from the sim. */
    reset() { flip = -1; shown = -1; lid.position.copy(lidRest); lid.rotation.set(0, 0, 0); },
    update(dt = 0) {
      const s = dig.state;
      if (s.lidOn) { // creaking up: the lid lifts a little and rocks while it's pried
        const k = s.lid, rock = s.prying ? Math.sin(performance.now() * 0.045) * 0.025 * k : 0;
        lid.position.set(lidRest.x, lidRest.y + 0.07 * k, lidRest.z); lid.rotation.set(rock, 0, -0.12 * k);
      } else if (flip < 1) { // it flips up out of the grave and lands upside down on the turf past the foot
        flip = Math.min(1, Math.max(0, flip) + dt / FLIP);
        const t = flip, e = t * t * (3 - 2 * t);
        lid.position.lerpVectors(lidRest, offTurf, e); lid.position.y += Math.sin(Math.PI * t) * 1.4;
        lid.rotation.set(Math.PI * e, turfYaw * e, 0);
      }
      const key = s.level;
      if (key === shown) return; shown = key;
      const top = dig.fillTop();
      fill.visible = top !== null;
      if (top !== null) { fill.scale.y = top + PIT.depth; fill.position.y = (top - PIT.depth) / 2; }
      const mh = dig.moundH(), hh = dig.heapH();
      mound.visible = mh > 0.01; mound.scale.set(dig.mound.rx, Math.max(mh, 0.01), dig.mound.rz); mound.position.set(dig.mound.cx, 0, dig.mound.cz);
      heap.visible = heapSkirt.visible = hh > 0.01;
      heap.scale.set(dig.heap.rx, Math.max(hh, 0.01), dig.heap.rz); heap.position.set(dig.heap.cx, 0, dig.heap.cz);
      heapSkirt.scale.set(dig.heap.rx * 1.3, Math.min(hh, 0.16), dig.heap.rz * 1.3); heapSkirt.position.copy(heap.position);
    },
  };
}

// ---------- the crew body ----------
const bodyGroup = new THREE.Group();
if (NIGHT) { // a low-poly gravedigger (#113): boots, trousers, linen shirt, dark waistcoat, hands, head, wide hat. Faces -Z.
  const part = (w, h, d, m, x, y, z, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.z = rz; add(b, { collide: false }, bodyGroup); return b; };
  const skin = mat('CLOTH', {}, 0.72), dark = tmat('wood', 0.28);
  for (const sx of [-1, 1]) {
    part(0.13, 0.1, 0.27, dark, sx * 0.1, 0.05, -0.03);                 // boots
    part(0.14, 0.78, 0.16, M.woodDark, sx * 0.1, 0.49, 0);             // trouser legs
    part(0.11, 0.56, 0.12, M.cloth, sx * 0.29, 1.13, 0, sx * 0.07);     // sleeves
    part(0.09, 0.1, 0.1, skin, sx * 0.31, 0.8, -0.01);                  // hands
  }
  part(0.44, 0.58, 0.25, M.cloth, 0, 1.15, 0);                          // shirt
  part(0.46, 0.42, 0.27, M.woodDark, 0, 1.1, 0.002);                    // waistcoat over it
  part(0.47, 0.06, 0.28, dark, 0, 0.9, 0);                              // belt
  part(0.56, 0.08, 0.27, M.cloth, 0, BODY.shoulder - 0.04, 0);          // shoulders: top at shoulder height (grave-depth check)
  part(0.1, 0.07, 0.1, skin, 0, 1.48, 0);                               // neck
  part(0.22, 0.25, 0.23, skin, 0, 1.62, 0);                             // head
  part(0.05, 0.06, 0.06, skin, 0, 1.6, -0.13);                          // nose
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 10), dark); brim.position.y = 1.76; add(brim, { collide: false }, bodyGroup);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.15, 8), dark); crown.position.y = 1.84; add(crown, { collide: false }, bodyGroup);
} else {
  const capsuleH = 1.5;
  const cap = new THREE.Mesh(new THREE.CapsuleGeometry(BODY.radius, capsuleH - BODY.radius * 2, 4, 8), M.cloth);
  cap.position.y = capsuleH / 2; cap.castShadow = true; bodyGroup.add(cap);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), M.stone);
  head.position.y = 1.64; head.castShadow = true; bodyGroup.add(head);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.14), M.wood);
  nose.position.set(0, 1.62, -0.19); bodyGroup.add(nose);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.5), M.wood);
  arm.position.set(0.3, 1.1, -0.18); arm.castShadow = true; bodyGroup.add(arm);
  // Shoulder line: a yoke across the top of the torso at shoulder height, for checking grave depth.
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.3), M.tarp);
  yoke.position.y = BODY.shoulder - 0.03; yoke.castShadow = true; bodyGroup.add(yoke);
}
scene.add(bodyGroup);

// ---------- monster look-dev line-up (#115): index.html?night&lineup ----------
// Static blockout figures, no AI: a copy of the crew body for scale, then the ghoul, the zombie and the ghost, in a row
// on the turf just north of the open grave, inside the lantern's pool. Keys 6/7/8 put the camera on each monster.
const LINEUP = NIGHT && !LAYOUT && params.has('lineup'); // the night plot's own (not a #116 layout)
const lineup = [];
if (LINEUP) {
  const crew = bodyGroup.clone(); crew.name = 'crewStandIn'; crew.visible = true;
  const row = [['crew', crew, Math.PI], ['ghoul', ghoul(), 0], ['zombie', zombie(), 0], ['ghost', ghost(), 0]];
  row.forEach(([name, obj, ry], i) => {
    const x = -3.4 + i * 1.15, z = pz0 - 1.55;
    obj.position.set(x, terrain.heightAt(x, z), z); obj.rotation.y = ry; scene.add(obj);
    if (name !== 'ghost') block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, obj.position.y + 1.8); // you walk through the ghost
    lineup.push({ name, x, z, obj });
  });
}

const player = {
  pos: new THREE.Vector3(SPAWN[0], 0, SPAWN[1]), vel: new THREE.Vector3(), yaw: SPAWN[2], pitch: NIGHT ? -0.2 : -0.08,
  grounded: true, mantle: null,
};

// ---------- terrain & collision ----------
const inPitXZ = (x, z, inset) => Math.abs(x - PIT.cx) < PIT.hx - inset && Math.abs(z - PIT.cz) < PIT.hz - inset;
function groundHeight(x, z) {
  let h = terrain ? terrain.heightAt(x, z) // night plot: the terrain (#114)
    : LAYOUT && !inPitXZ(x, z, BODY.radius * 0.9) ? terrainHeight(LAYOUT, x, z) : 0; // B's slope (#116)
  if (inPitXZ(x, z, BODY.radius * 0.9)) h = dig ? dig.surfaceAt(x, z) : -PIT.depth; // the dig sim owns the yard grave's depth
  for (const m of dig ? dig.mounds() : [MOUND]) {
    const dx = (x - m.cx) / m.rx, dz = (z - m.cz) / m.rz, r2 = dx * dx + dz * dz;
    if (r2 < 1) h = Math.max(h, m.h * Math.sqrt(1 - r2));
  }
  return h;
}
function collide(p) {
  // Inside the pit (below the rim): walls box you in.
  if (p.y < -0.05 && inPitXZ(p.x, p.z, -0.3)) { // (at the hole: the night plot's terrain dips below 0 elsewhere, #114)
    const lx = PIT.hx - BODY.radius, lz = PIT.hz - BODY.radius;
    p.x = THREE.MathUtils.clamp(p.x, PIT.cx - lx, PIT.cx + lx);
    p.z = THREE.MathUtils.clamp(p.z, PIT.cz - lz, PIT.cz + lz);
  }
  for (const b of blockers) {
    if (p.y > b.top) continue;
    const cx = THREE.MathUtils.clamp(p.x, b.x0, b.x1), cz = THREE.MathUtils.clamp(p.z, b.z0, b.z1);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < BODY.radius * BODY.radius) {
      if (d2 < 1e-8) { // inside the box: push out the shortest way
        const opts = [[b.x0 - BODY.radius - p.x, 0], [b.x1 + BODY.radius - p.x, 0], [0, b.z0 - BODY.radius - p.z], [0, b.z1 + BODY.radius - p.z]];
        opts.sort((u, w) => Math.abs(u[0] + u[1]) - Math.abs(w[0] + w[1])); p.x += opts[0][0]; p.z += opts[0][1]; continue;
      }
      const d = Math.sqrt(d2), push = (BODY.radius - d) / d; p.x += dx * push; p.z += dz * push;
    }
  }
  // Stay on the plot.
  p.x = THREE.MathUtils.clamp(p.x, -HX + BODY.radius, HX - BODY.radius);
  p.z = THREE.MathUtils.clamp(p.z, -HZ + BODY.radius, HZ - BODY.radius);
}

// ---------- look-dev night plot audio (?audio): positional cues from docs/audio/priorities.md, first click ----------
let audio = null;
if (params.has('audio') && NIGHT) {
  const { setupAudio } = await import('./audio.js');
  const el = document.createElement('span'); el.id = 'audio';
  document.getElementById('hud').append(document.createElement('br'), el);
  el.textContent = NIGHT ? 'Audio: click to start · keys 1 Creature rising, 2 Spotted alarm, 3 Crewmate down'
    : 'Audio: click to start · dig the boss\'s grave (or key 4) · keys 1 pry the lid, 2 spotted, 3 go down';
  // Churchyard: marker posts for the sound-only stand-ins (until the real watchman and chaser are in index.html).
  const markerMeshes = {};
  if (!NIGHT) {
    const post = (color, h) => { const g = new THREE.Group(); const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, 0.35), m); b.position.y = h / 2; b.castShadow = true; g.add(b);
      const n = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.3), m); n.position.set(0, h - 0.2, -0.3); g.add(n);
      g.visible = false; scene.add(g); return g; };
    markerMeshes.watch = post(0x3a3f4a, 1.85);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), M.marker); lamp.position.set(0.32, 0.95, -0.25); markerMeshes.watch.add(lamp);
    markerMeshes.chaser = post(0x6f9a52, 1.4);
  }
  const markers = { set(name, pos, yaw = 0) { const m = markerMeshes[name]; if (!m) return; m.visible = !!pos; if (pos) { m.position.set(pos[0], 0, pos[2]); m.rotation.y = yaw; } } };
  audio = setupAudio({ camera, layout: { PIT, WAGON, PLOT, GRAVE: { cx: GRAVE.cx, cz: GRAVE.cz, depth: GRAVE.depth } }, hudEl: el, night: NIGHT, player, markers });
}

// ---------- every sound of the churchyard night (#83, threats #93): one mix, on by default, starts on the first click ----------
// M (or the Audio debug button) shows who's winning the mix. ?mute turns it off.
let nightMix = null;
if (!NIGHT && dig && !params.has('mute')) {
  const { setupNightMix } = await import('./game/nightMix.js');
  const { yardReflectors } = await import('./game/space.js');
  nightMix = setupNightMix({
    // #123: the reverb send rises near stone: the yard's walls and the church round the bell tower, north past the wall
    reflectors: yardReflectors({ w: PLOT.w, d: PLOT.d }, { x0: -4, x1: 4, z0: -PLOT.d / 2 - 14, z1: -PLOT.d / 2 - 2 }),
    camera, panel: document.getElementById('mixer'),
    pos: { grave: [GRAVE.cx, 0, GRAVE.cz], coffin: [GRAVE.cx, -GRAVE.depth + 0.4, GRAVE.cz], tower: [0, 9, -PLOT.d / 2 - 6], wagon: [WAGON.cx, 1.2, WAGON.cz], gate: [0, 1.6, PLOT.d / 2] },
    game: () => ({ digging: haul.isDigging(), strokes: dig.state.strokes, auto: dig.held.size > 0, prying: haul.isPrying(), lid: dig.state.lid, lidOn: dig.state.lidOn }),
  });
}
// ---------- the churchyard's stand-in threats (#93): the watchman on his patrol, the chaser out of a restless grave ----------
// (after the mix, so it hears the watchman arrive)
// ?nowatch leaves the watchman out; ?calm makes the boss's grave a plain body grave (no knocking, no chaser).
let threats = null;
if (!NIGHT && dig) {
  const { setupThreats } = await import('./game/threats.js');
  threats = setupThreats({ scene, player, dig, coffin: [GRAVE.cx, -GRAVE.depth + 0.4, GRAVE.cz], groundHeight, lantern: M.marker, watchman: !params.has('nowatch'),
    occluders: blockers, safeLight: { x: WAGON.cx, z: WAGON.cz } }); // #99: headstones/wall/wagon hide you; the wagon's ring of light is safe
  threats.STAND_IN.chaserSpeed = MOVE.sprint - 0.5; // just under your sprint: running works, but only just
}
// ---------- fight back (#98): right-click or F swings the shovel at whatever's in front of you ----------
// A greybox shovel held at the hip; a swing sweeps it right-to-left across the view in 0.35 s. Drawn in the world at
// your eye, so it shows in first person and over the shoulder alike. The hit itself is host-side (threats.swing).
const SWING_TIME = 0.35;
const shovelRig = new THREE.Group(), shovelArm = new THREE.Group();
{
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 1.0), M.wood); shaft.position.z = -0.5;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.3), M.iron); blade.position.z = -1.12;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), M.wood); grip.position.z = 0.02;
  for (const m of [shaft, blade, grip]) { m.castShadow = true; shovelArm.add(m); }
  shovelArm.position.set(0.28, -0.42, 0); // from the hip
  shovelRig.add(shovelArm); shovelRig.visible = false; scene.add(shovelRig);
}
let swingT = -1;
const swingPromptEl = document.getElementById('swingprompt');
function swingShovel() {
  if (!threats || !playing || player.downed) return;
  const r = threats.swing(player);
  if (r) swingT = 0;
}
function updateShovel(dt) {
  if (swingPromptEl) {
    const up = !!threats && (threats.monsterUp || clinger?.state?.phase === 'on' || ['chase', 'grab'].includes(mimic?.state?.phase)) && !player.downed; // a Clinger on your back too (#100)
    swingPromptEl.hidden = !up;
    if (up) swingPromptEl.classList.toggle('cool', !threats.swingReady);
  }
  if (swingT < 0) { shovelRig.visible = false; return; }
  swingT += dt;
  const k = Math.min(1, swingT / SWING_TIME);
  shovelRig.visible = true;
  shovelRig.position.set(player.pos.x, player.pos.y + BODY.eye, player.pos.z);
  shovelRig.rotation.set(0, player.yaw, 0);
  // sweep: from the right (-45°) across to the left (+45°), blade tipped down a little
  shovelArm.rotation.set(-0.2, -0.8 + 1.6 * (1 - (1 - k) * (1 - k)), 0, 'YXZ');
  if (swingT > SWING_TIME + 0.12) swingT = -1;
}

// The Clinger (#100): out of the boss's grave when it holds one (?wheel=clinger); onto your back, shake it off.
let clinger = null;
if (threats) {
  const { setupClinger, CLINGER } = await import('./game/clinger.js');
  CLINGER.wagonLight = threats.STAND_IN.lightRadius; // one wagon light (#99's ring on the ground) for every monster
  clinger = setupClinger({ scene, player, coffin: [GRAVE.cx, -GRAVE.depth + 0.4, GRAVE.cz], groundHeight, wagon: [WAGON.cx, 0, WAGON.cz], dom: renderer.domElement, haul,
    goDown: threats._debug.goDown, isDown: () => !!threats.state.down, firstPerson: () => camMode === 'fp', flash: threats.flash });
}
// The Mimic (#101): the boss's grave holds what looks like a body (?wheel=mimic) that wakes when you carry it.
let mimic = null;
if (threats) {
  const { setupMimic } = await import('./game/mimic.js');
  mimic = setupMimic({ scene, player, haul, groundHeight, wagon: [WAGON.cx, 0, WAGON.cz], goDown: threats._debug.goDown, isDown: () => !!threats.state.down, flash: threats.flash });
}
// The audio state, impossible to miss (#92): an always-on line in the HUD (running · n/n files loaded, red with the
// file named if the browser holds the sound back or a file failed), an on-screen "Audio debug (M)" toggle for the
// who's-winning table, and ?audiodebug to open the table on load.
const audioLine = document.getElementById('audioline');
const audioBtn = document.getElementById('audiodebug');
if (nightMix) {
  audioBtn.hidden = false;
  audioBtn.addEventListener('click', (e) => { e.stopPropagation(); nightMix.toggle(); audioBtn.classList.toggle('on', nightMix.shown); });
  if (params.has('audiodebug')) { nightMix.toggle(true); audioBtn.classList.add('on'); }
}
let lastAudioLine = 0;
function updateAudioLine(force) {
  if (!audioLine) return;
  const t = performance.now(); if (!force && t - lastAudioLine < 250) return; lastAudioLine = t;
  const s = nightMix ? nightMix.status() : params.has('mute') ? { text: 'Audio: off (?mute in the address)', bad: false } : null;
  audioLine.hidden = !s;
  if (!s) return;
  audioLine.textContent = s.text;
  audioLine.classList.toggle('bad', s.bad);
}
updateAudioLine(true);

// ---------- input ----------
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyV' && !e.repeat) setCam(camMode === 'fp' ? 'ots' : 'fp');
  if (e.code === 'KeyP' && !e.repeat) photo();
  if (e.code === 'KeyR' && !e.repeat) digAgain();
  if (e.code === 'KeyF' && !e.repeat) swingShovel();
  if (e.code === 'KeyM' && !e.repeat && nightMix) { nightMix.toggle(); audioBtn.classList.toggle('on', nightMix.shown); }
  if (e.code === 'Digit5' && !e.repeat && nightMix?.shown) { nightMix.graveOpened(); return; } // #122: the night's next phase
  const n = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4 }[e.code];
  if (n && !e.repeat) {
    // Churchyard: 1-4 are debug triggers only while the audio debug table is open (1 lid off, 2 spotted, 3 go down,
    // 4 dig past halfway). Night plot: ?audio 1-3 fire cues, otherwise the still presets.
    if (threats && nightMix?.shown) threats.trigger(n);
    else if (audio && n <= 3) audio.trigger(n); else goStill(n);
  }
  const L = { Digit6: 1, Digit7: 2, Digit8: 3 }[e.code];
  if (L && !e.repeat && LINEUP) goLineup(L);
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
renderer.domElement.addEventListener('mousedown', (e) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  if (e.button === 0) digClick();
  else if (e.button === 2) swingShovel();
});
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
let playing = false; // the night (and its stand-in threats) starts on the first click into the game
// Mouse look (#112). Click locks the pointer (Esc frees it, click again resumes). The first move after a lock is
// dropped and big jumps are capped: some browsers report the whole cursor travel there, which spun the view.
// If the browser won't lock the pointer (an embedding page that doesn't allow it, or a re-click too soon after
// Esc), dragging with a mouse button held still turns the view.
const lockMouse = () => {
  try { const r = renderer.domElement.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* pointerlockerror reports it */ }
};
let skipMoves = 0;
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === renderer.domElement) skipMoves = 1; });
renderer.domElement.addEventListener('click', () => { if (!playing) startNight(); playing = true; lockMouse(); audio?.start(); nightMix?.start(); });
addEventListener('mousemove', (e) => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (!locked && !(playing && e.buttons && e.target === renderer.domElement)) return;
  if (locked && skipMoves > 0) { skipMoves--; return; }
  const cap = (n) => THREE.MathUtils.clamp(n || 0, -250, 250);
  player.yaw -= cap(e.movementX) * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - cap(e.movementY) * 0.0022, -1.45, 1.35);
});
function setCam(m) {
  camMode = m;
  document.getElementById('cam').textContent = m === 'fp' ? 'first person' : 'over the shoulder';
  bodyGroup.visible = m === 'ots';
}
setCam(camMode);
if (!NIGHT) document.getElementById('stillHint')?.remove(); // the still presets belong to the night plot

// ---------- simulation ----------
const tmp = new THREE.Vector3();
// Where a climb out of the pit lands: just over the wall you push into (the nearer one when pushing into a
// corner). If that spot is in a headstone, the nearest clear spot along the rim. null if not pushing into a wall.
function climbTarget(p, wish) {
  const lx = PIT.hx - BODY.radius, lz = PIT.hz - BODY.radius, d = wish.clone().normalize();
  const nx = p.x + d.x * 0.35 - PIT.cx, nz = p.z + d.z * 0.35 - PIT.cz;
  const outX = Math.abs(nx) > lx && Math.abs(d.x) > 0.2, outZ = Math.abs(nz) > lz && Math.abs(d.z) > 0.2;
  if (!outX && !outZ) return null;
  const gapX = lx - Math.abs(p.x - PIT.cx), gapZ = lz - Math.abs(p.z - PIT.cz);
  const overX = outX && (!outZ || gapX <= gapZ); // over the end wall, else the long side
  const out = BODY.radius + 0.15, base = new THREE.Vector3(p.x, 0, p.z);
  if (overX) base.x = PIT.cx + Math.sign(nx) * (PIT.hx + out); else base.z = PIT.cz + Math.sign(nz) * (PIT.hz + out);
  const clear = (x, z) => Math.abs(x) < HX - BODY.radius && Math.abs(z) < HZ - BODY.radius &&
    blockers.every((b) => b.top <= 0.3 || Math.hypot(x - THREE.MathUtils.clamp(x, b.x0, b.x1), z - THREE.MathUtils.clamp(z, b.z0, b.z1)) >= BODY.radius + 0.02);
  // Candidates: the spot itself, then sideways along the rim and further out, nearest first.
  const cands = [];
  for (let s = 0; s <= 1.2; s += 0.1) for (let o = 0; o <= 0.8; o += 0.1) for (const sg of s ? [1, -1] : [1]) {
    const x = overX ? base.x + Math.sign(nx) * o : base.x + sg * s, z = overX ? base.z + sg * s : base.z + Math.sign(nz) * o;
    cands.push([s + 2 * o, x, z]); // sideways along the rim before further out (no vaulting a headstone)
  }
  cands.sort((a, b) => a[0] - b[0]);
  const hit = cands.find(([, x, z]) => clear(x, z));
  if (!hit) return null;
  return new THREE.Vector3(hit[1], groundHeight(hit[1], hit[2]), hit[2]);
}
function step(dt) {
  const p = player.pos, v = player.vel;
  if (player.downed) { // caught (#93): flat on the ground until you get back up
    v.x = 0; v.z = 0; v.y -= MOVE.gravity * dt; p.y += v.y * dt;
    const gh = groundHeight(p.x, p.z); if (p.y <= gh) { p.y = gh; v.y = 0; player.grounded = true; }
    return;
  }
  if (player.mantle) { // short scripted climb out of the pit
    const m = player.mantle; m.t += dt / 0.3;
    const k = Math.min(1, m.t);
    p.lerpVectors(m.from, m.to, k); p.y = m.from.y + (m.to.y - m.from.y) * Math.sin(k * Math.PI / 2);
    if (k >= 1) { player.mantle = null; v.set(0, 0, 0); player.grounded = true; player.jumped = false; player.holdSpace = true; }
    return;
  }
  let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  let r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (player.stick) { f += player.stick.f; r += player.stick.r; } // VR thumbstick (web/xr.js), head-relative via player.yaw
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const fwd = tmp.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const wish = new THREE.Vector3(fwd.x * f + -fwd.z * r, 0, fwd.z * f + fwd.x * r);
  if (wish.lengthSq() > 1) wish.normalize();
  wish.multiplyScalar((sprint ? MOVE.sprint : MOVE.walk) * (haul.isDragging() ? 1 - haul.dragPenalty : 1) * (player.clingSlow ?? 1)); // half speed with the Clinger on (#100)
  const a = (player.grounded ? MOVE.accelGround : MOVE.accelAir) * dt;
  const dvx = wish.x - v.x, dvz = wish.z - v.z, dl = Math.hypot(dvx, dvz);
  if (dl > 0) { const s = Math.min(1, a / dl); v.x += dvx * s; v.z += dvz * s; }

  // Climb out (#112): down in the pit, Space while pushing into any wall climbs out, every time: from the
  // floor or mid-jump, first person or over the shoulder. Only at the hole: the night terrain dips below 0 elsewhere (#114). (A plain jump only reaches 0.73 m of the 1.45 m.)
  if (keys.has('Space') && !player.noJump && p.y < -0.05 && inPitXZ(p.x, p.z, -0.3) && wish.lengthSq() > 0.1) {
    const to = climbTarget(p, wish);
    if (to) { player.mantle = { from: p.clone(), to, t: 0 }; return; }
  }
  if (player.holdSpace && !keys.has('Space')) player.holdSpace = false; // no hop on landing from a climb with Space still down
  if (player.grounded && keys.has('Space') && !player.noJump && !player.holdSpace) { v.y = MOVE.jump; player.grounded = false; player.jumped = true; }
  v.y -= MOVE.gravity * dt;

  p.x += v.x * dt; p.z += v.z * dt; p.y += v.y * dt;
  const bx = p.x, bz = p.z;
  collide(p);
  // Backing hard into a headstone or wall (#100: scrapes the Clinger off): a wall shoved you forward while you moved backwards.
  const px = p.x - bx, pz = p.z - bz, back = -(v.x * fwd.x + v.z * fwd.z);
  if (px * px + pz * pz > 1e-8 && px * fwd.x + pz * fwd.z > 0.7 * Math.hypot(px, pz) && back > 0) player.scrape = { at: performance.now() / 1000, speed: back };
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

// ---------- capture views & readouts ----------
// ?at=grave | rim | wagon places the body; ?view=top renders an orthographic plan; ?view=hero a wide shot.
const AT = {
  grave: [PIT.cx - 0.3, -PIT.depth, PIT.cz, -Math.PI / 2, 0.05],
  rim: [PIT.cx - 0.2, 0, pz0 - 1.4, Math.PI * 0.82, -0.45],
  wagon: [WAGON.cx - WAGON.bedW / 2 - 0.6, 0, WAGON.cz + 0.3, Math.PI / 2, -0.15],
}[params.get('at')];
if (AT) { player.pos.set(AT[0], AT[1], AT[2]); player.yaw = AT[3]; player.pitch = AT[4]; }
if (params.has('pos')) { const [x, z] = params.get('pos').split(',').map(Number); player.pos.set(x, groundHeight(x, z), z); }
if (params.has('yaw')) player.yaw = parseFloat(params.get('yaw'));
if (params.has('pitch')) player.pitch = parseFloat(params.get('pitch'));
let viewCam = null;
if (VIEW === 'top') {
  const aspect = innerWidth / innerHeight, span = LAYOUT ? LAYOUT.top.span * Math.max(1, aspect) : NIGHT ? 16 : (PLOT.d + 2) * aspect;
  const tc = LAYOUT ? [LAYOUT.top.cx, LAYOUT.top.cz] : [0, 0];
  viewCam = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2 / aspect, -span / 2 / aspect, 1, 80);
  viewCam.position.set(tc[0], 40, tc[1]); viewCam.up.set(0, 0, -1); viewCam.lookAt(tc[0], 0, tc[1]);
  scene.fog = null;
} else if (VIEW === 'hero') {
  viewCam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 300);
  if (LAYOUT) { viewCam.position.set(...LAYOUT.hero.pos); viewCam.lookAt(...LAYOUT.hero.look); }
  else { viewCam.position.set(-9.5, 2.0, 6.5); viewCam.lookAt(0.5, 0.5, -0.8); }
}
if (viewCam) { document.getElementById('hud').style.display = 'none'; bodyGroup.visible = true; }
// ---------- photo mode: look-dev still presets ----------
// Each preset places the crew body and picks a real gameplay camera (first person or over the
// shoulder), so the director can press 1-4, look around and walk off from the same spot.
// [x, y, z, yaw, pitch, cam]. yaw 0 looks -Z (at the wall), -PI/2 looks +X (toward the wagon).
const STILLS = !NIGHT ? {} : LAYOUT ? { // a layout (#116): 1 inside the gate, 2-3 as on the plot, 4 at the wagon looking back
  1: { name: 'inside the gate', at: LAYOUT.ground, cam: 'fp' },
  2: { name: 'over the shoulder at the grave mouth', at: [PIT.cx + 0.1, -PIT.depth, PIT.cz, Math.PI / 2 + 0.25, -0.38], cam: 'ots' },
  3: { name: 'lantern close-up at the rim', at: [LANT.x + 0.15, 0, LANT.z - 0.75, Math.PI - 0.1, -1.0], cam: 'fp' },
  4: { name: 'at the wagon looking back', at: LAYOUT.atWagon, cam: 'ots' },
} : {
  1: { name: 'wide from the wall corner', at: [-3.6, 0, -HZ + 0.95, -2.42, -0.12], cam: 'fp' }, // along the north wall: the NW corner itself is behind the obelisk
  2: { name: 'over the shoulder at the grave mouth', at: [PIT.cx + 0.1, -PIT.depth, PIT.cz, Math.PI / 2 + 0.25, -0.38], cam: 'ots' },
  3: { name: 'lantern close-up at the rim', at: [LANT.x + 0.15, 0, LANT.z - 0.75, Math.PI - 0.1, -1.0], cam: 'fp' },
  4: { name: 'at the wagon looking back at the grave', at: [WAGON.cx - WAGON.bedW / 2 - 3.0, 0, WAGON.cz + 0.9, Math.PI / 2 - 0.12, -0.14], cam: 'ots' },
};
let stillN = 0;
function goStill(n) {
  const s = STILLS[n]; if (!s) return;
  // On the ground where it lies (the night terrain #114, a layout's slope #116), or down in the grave.
  const [x, y0, z, yaw, pitch] = s.at, y = (LAYOUT || terrain) && y0 === 0 ? groundHeight(x, z) : y0;
  player.pos.set(x, y, z); player.vel.set(0, 0, 0); player.yaw = yaw; player.pitch = pitch;
  player.mantle = null; player.grounded = true; player.jumped = false;
  setCam(s.cam); stillN = n;
  updateCamera();
}
// Line-up cameras (#115): 0 the whole row from the south-east, past the spoil heap; 6/7/8 (1-3) over the shoulder on
// one monster from 1.5 m off to the south-east, on the turf clear of the grave and its heap. The crew stands a little
// more than the camera's shoulder offset left of the line to the monster, so the camera sees it just right of the crew.
function goLineup(i) {
  const f = lineup[i]; if (!LINEUP || (i && !f)) return;
  let x, z, yaw, pitch, cam;
  if (i === 0) { x = -1.2; z = MOUND.cz + MOUND.rz - 0.2; yaw = Math.atan2(x - (lineup[0].x + lineup[3].x) / 2, z - lineup[0].z); pitch = -0.18; cam = 'fp'; }
  else {
    yaw = Math.PI / 4; pitch = -0.14; cam = 'ots';
    const D = 1.5, side = OTS.right + 0.35, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    x = f.x - fx * D - rx * side; z = f.z - fz * D - rz * side;
  }
  player.pos.set(x, groundHeight(x, z), z); player.vel.set(0, 0, 0); player.yaw = yaw; player.pitch = pitch;
  player.mantle = null; player.grounded = true; player.jumped = false;
  setCam(cam); updateCamera();
}
// P: hide the debug text, render a clean frame from the gameplay camera, save it as a PNG.
function photo() {
  const hidden = ['hud', 'cross'].map((id) => document.getElementById(id)).filter(Boolean);
  const prev = hidden.map((el) => el.style.visibility);
  hidden.forEach((el) => (el.style.visibility = 'hidden'));
  updateCamera(); render();
  const url = renderer.domElement.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url; a.download = `resurrection-guys-${stillN ? `still${stillN}-` : ''}${LIGHT.valueCheck ? 'grey-' : ''}${Date.now()}.png`;
  document.body.appendChild(a); a.click(); a.remove();
  hidden.forEach((el, i) => (el.style.visibility = prev[i]));
  return url;
}
const STILL_PARAM = parseInt(params.get('still'), 10);
if (STILLS[STILL_PARAM]) {
  goStill(STILL_PARAM);
  for (const id of ['hud', 'cross']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }
}
if (params.get('grey') === '1') applyLight({ valueCheck: true });
if (LINEUP && !STILLS[STILL_PARAM]) goLineup(0);

const readout = document.getElementById('readout');
function updateReadout() {
  if (!readout) return;
  const p = player.pos;
  const toWagon = NIGHT && !LAYOUT ? Math.max(0, (WAGON.cx - WAGON.bedW / 2) - p.x)
    : Math.max(0, Math.hypot(Math.max(Math.abs(p.x - WAGON.cx) - WAGON.bedW / 2, 0), Math.max(Math.abs(p.z - WAGON.cz) - WAGON.bedL / 2, 0)));
  readout.textContent = `to the wagon ${toWagon.toFixed(1)} m (${(toWagon / GRAVE.length).toFixed(1)} grave-lengths) · eye ${(p.y + BODY.eye >= 0 ? '+' : '')}${(p.y + BODY.eye).toFixed(2)} m over the rim`;
}

// ---------- loop ----------
let lowResH = LOW_RES_HEIGHT;
function resize() {
  const h = Math.min(lowResH, innerHeight), w = Math.round(h * innerWidth / innerHeight);
  renderer.setSize(innerWidth, innerHeight, true);
  rt.setSize(w, h); blitMat.uniforms.res.value.set(w, h);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
let last = performance.now();
// Grab ray: along the view line, starting level with the crew member's eyes (so reach is the
// same in first person and over the shoulder).
function eyeRay() {
  const p = player.pos;
  const dir = new THREE.Vector3(-Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), -Math.cos(player.yaw) * Math.cos(player.pitch));
  const head = new THREE.Vector3(p.x, p.y + BODY.eye, p.z);
  const origin = camera.position.clone().addScaledVector(dir, Math.max(0, head.sub(camera.position).dot(dir)));
  return { origin, dir, vel: player.vel, feet: player.pos, yaw: player.yaw };
}
const deliveredEl = document.getElementById('delivered'), crossEl = document.getElementById('cross');
// R or the "Dig again" button (shown once the body is in the wagon): put the grave, lid and body
// back for another pass. The delivered count is kept. Grave and lid systems listen for
// 'rg:reset-grave' on window and restore their own state.
const digAgainEl = document.getElementById('digagain');
digAgainEl?.addEventListener('click', (e) => { e.stopPropagation(); digAgain(); lockMouse(); });
function digAgain() {
  haul.resetPass();
  // The next pass is the next kind of grave (#69): old (wheel) -> fresh (sweet spot) -> pauper's (layers) -> old ...
  if (dig) setGraveType(GRAVE_ORDER[(GRAVE_ORDER.indexOf(dig.type) + 1) % GRAVE_ORDER.length]);
  digView?.reset();
  dispatchEvent(new CustomEvent('rg:reset-grave'));
}
const digBarEl = document.getElementById('dig'), digFillEl = document.getElementById('digfill'), digLabelEl = document.getElementById('diglabel');
// The wheel's canvas is made here, after the game's own canvas, so "the first canvas on the page" stays the game's.
const wheelEl = dig ? Object.assign(document.createElement('canvas'), { id: 'digwheel', width: 240, height: 250, hidden: true }) : null;
if (wheelEl) document.body.append(wheelEl);
const wheelCtx = wheelEl?.getContext('2d'), bannerEl = document.getElementById('wheelbanner'), cursesEl = document.getElementById('curses');
if (cursesEl) cursesEl.hidden = !dig;
let lastLoot = 0, bannerUntil = 0, lastOutcome = null;
// Loot (#109): a Loot grave holds a gold sack, carried like a body and banked at the wagon on its own line; each sack
// banked opens a pick-1-of-3 charm offer (web/game/charms.js, the charms #110) and the night pauses until you take one.
const lootEl = document.getElementById('loot');
const miniEl = dig ? Object.assign(document.createElement('canvas'), { id: 'digmini', width: 320, height: 140, hidden: true }) : null; // the timing minigames (#69)
if (miniEl) document.body.append(miniEl);
const miniCtx = miniEl?.getContext('2d');
function updateHaulHud() {
  if (deliveredEl) deliveredEl.textContent = `Bodies delivered: ${haul.state.bodiesDelivered}`;
  if (lootEl) lootEl.textContent = `Loot banked: ${haul.state.lootDelivered}`;
  if (charms && haul.state.lootDelivered > lastLoot) { lastLoot = haul.state.lootDelivered; keys.clear(); offerCharm(); }
  if (digAgainEl) digAgainEl.hidden = !(haul.body.delivered || haul.sack.delivered);
  const eye = eyeRay(), digNow = !!dig && !dig.done && canDig(eye);
  if (crossEl) crossEl.className = haul.isDragging() || haul.isDigging() ? 'hold' : haul.canGrab(eye) || digNow ? 'can' : '';
  const pryNow = !!dig && dig.canPry && canPry();
  if (digBarEl) {
    digBarEl.hidden = !digNow && !pryNow;
    if (pryNow) {
      digFillEl.style.width = `${(dig.state.lid * 100).toFixed(1)}%`;
      digLabelEl.textContent = haul.isPrying() ? `Prying the lid ${Math.floor(dig.state.lid * 100)}%` : 'Hold E: crack the lid';
    } else if (digNow) {
      digFillEl.style.width = `${(dig.state.progress * 100).toFixed(1)}%`;
      const pct = Math.floor(dig.state.progress * 100), w = dig.state.wheel, clue = GRAVE_TYPES[dig.type];
      if (digMini) digLabelEl.textContent = `${clue.name} (${clue.clue.toLowerCase()}) · ${digMini.label(pct)}`;
      else {
        const maxN = dig.wheel.maxNudges, slots = dig.variant === 'slots';
        digLabelEl.textContent = w.spinning ? (w.nudges < maxN && (!slots || w.stopped.includes(false)) ? `Digging ${pct}% · click to ${slots ? 'stop the next reel' : 'nudge the wheel'} (${maxN - w.nudges} left)` : `Digging ${pct}%`)
          : slots ? 'Click: pull the lever and dig' : 'Click: spin the wheel and dig';
      }
    }
  }
  // The result, big, for 2 s: 'JACKPOT: Loot!', 'Punishment: Clinger!'
  if (dig && dig.state.outcome && dig.state.outcome !== lastOutcome) {
    const info = OUTCOME_INFO[dig.state.outcome];
    bannerEl.textContent = info.banner; bannerEl.className = info.kind; bannerUntil = performance.now() + 2000;
    // Slot jackpot (#111): three Loot pays the loot and a free charm, picked now.
    if (dig.state.wheel.jackpot) { bannerEl.textContent = 'JACKPOT: Loot + a free charm!'; bannerUntil += 1000; offerCharm({ head: 'JACKPOT: take a free charm' }); }
  }
  lastOutcome = dig?.state.outcome ?? null;
  if (bannerEl) bannerEl.hidden = performance.now() > bannerUntil;
  if (miniEl) { const show = !!digMini && digNow && !pryNow; miniEl.hidden = !show; if (show) digMini.draw(miniCtx); }
  showGraveClue();
  // The wheel: on screen at the grave until the coffin's opened (and while it's showing its result). Minigame graves
  // only show it for the quick spin that decides the coffin once they're dug.
  const w = dig?.state.wheel, showWheel = !!dig && !!wheelEl && ((digNow && !pryNow && !digMini) || w.spinning || performance.now() < bannerUntil || (dig.done && dig.state.lidOn && !!dig.state.outcome && canPry()));
  if (wheelEl) {
    wheelEl.hidden = !showWheel;
    // Not spinning yet: show the wheel this player would spin (their charms and the night's curses, #110).
    if (!w.spinning && !dig.done && dig.modsFor) dig.wheel.mods = dig.modsFor('local');
    const dowse = w.spinning && dig.wheel.mods?.dowse ? dig.wheel.landing : null;
    if (showWheel && dig.variant === 'slots') drawSlots(wheelCtx, { state: w, result: dig.state.outcome, spinning: w.spinning, jackpot: w.jackpot });
    else if (showWheel) drawWheel(wheelCtx, { angle: w.angle, weights: dig.wheel.weights, result: dig.state.outcome, spinning: w.spinning, curses: w.curses, glow: dowse });
  }
  if (cursesEl && dig) { const n = dig.state.wheel.curseCount; if (cursesEl.dataset.n !== String(n)) { cursesEl.dataset.n = n; cursesEl.textContent = `Curses: ${n}`; cursesEl.className = n ? 'cursed' : ''; } }
}
// ---------- wheel charms (#110): pick 1 of 3 at the start of the night (keys 1/2/3), another for banked loot ----------
// The host keeps each player's charms (loadout); the wheel's slices come from base weights + curses (#108) + charms.
const loadout = dig ? new CharmLoadout() : null;
if (dig) dig.modsFor = (id) => loadout.mods(id);
const charmHudEl = document.getElementById('charms');
// The offer on screen is #109's (keys 1/2/3); a loot pick pauses the night, the start-of-night pick doesn't.
const charms = dig ? setupCharms({ held: () => loadout.charms('local'), onPick: (c) => { keys.clear(); loadout.give('local', c.id); } }) : null;
for (const id of CHARMS_PARAM || []) loadout?.give('local', id);
function startNight() { if (loadout && !CHARMS_PARAM) offerCharm({ head: 'Pick a charm for the night', pause: false }); }
/** Put up a pick of 3 charms the player doesn't hold (Rabbit's Foot is always in the first one). Loot's pick pauses. */
function offerCharm({ head = 'The loot is banked. Take a charm', pause = true } = {}) {
  if (!charms) return [];
  return charms.offer({ head, pause, first: loadout.charms('local').length ? null : 'rabbit' });
}
function pickCharm(i) { return !!charms?.pick(i); }
function renderCharms() {
  if (!charmHudEl || !loadout) return;
  charmHudEl.innerHTML = loadout.charms('local').map((id) => { const ch = CHARMS[id];
    return `<span class="charm" data-id="${id}" title="${ch.text}"><i style="background:${ch.colour}">${ch.icon}</i>${ch.name}</span>`; }).join(''); // (the night's curses have their own line: #curses, #108)
  charmHudEl.hidden = !charmHudEl.innerHTML;
}
if (loadout) { loadout.onChange = renderCharms; renderCharms(); }

// The boss's grave's dig and lid, as game events for the night audio (#84): knocking past halfway on a
// creature grave (restless by default, ?calm for a body), Creature rising when its lid comes off.
let lastDigP = dig ? dig.state.progress : 0, lastLid = dig ? dig.state.lidOn : false, burst = null;
function digEvents() {
  if (!dig) return;
  const s = dig.state;
  // The wheel's outcome (#96) once it's spun: while it spins, the knocking follows where it would land right now (a tell:
  // nudge it off a creature). Dug without the wheel (tests' auto-dig), the old rule: restless unless ?calm, or ?wheel=.
  const fb = graveOutcome('boss', 'body'), kind = s.outcome || (s.wheel.spinning ? dig.wheel.landing : null) || (fb === 'creature' ? 'chaser' : fb);
  const creature = OUTCOME_INFO[kind]?.kind === 'creature';
  if (s.progress !== lastDigP) { lastDigP = s.progress; gameEvents.emit('dig:progress', { grave: 'boss', frac: s.progress, creature }); }
  // outcome: what the listeners know (body, loot, empty, creature = something climbs out, clinger = the Clinger, #100).
  // A punishment (#108): the moment the wheel stops on Chaser or Clinger the creature bursts out, before the lid. (Not the
  // Mimic, #101: its kind isn't 'creature', it lies in the coffin passing for a body, web/game/mimic.js.)
  // The body is still in the coffin underneath, so the lid, when it comes off, gives a body.
  if (!s.outcome) burst = null;
  else if (burst === null) {
    burst = creature && s.lidOn ? s.outcome : false;
    if (burst) gameEvents.emit('grave:burst', { grave: 'boss', kind: s.outcome, outcome: s.outcome === 'clinger' ? 'clinger' : 'creature', pos: [GRAVE.cx, -GRAVE.depth + 0.4, GRAVE.cz] });
  }
  if (lastLid && !s.lidOn) gameEvents.emit('lid:open', burst ? { grave: 'boss', kind, outcome: 'body', burst: true }
    : { grave: 'boss', kind, outcome: kind === 'chaser' ? 'creature' : kind });
  lastLid = s.lidOn;
}
function frame(now) {
  const t0 = performance.now();
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  const frameDt = dt;
  vr?.beforeStep(now);
  const paused = !!charms?.paused; // the loot charm offer (#109) holds the night still until you pick
  while (dt > 0 && !paused) { const h = Math.min(dt, 1 / 120); step(h); dt -= h; }
  vr?.afterStep();
  if (lantern) flame.scale.y = 1 + Math.sin(now * 0.02) * 0.08;
  if (lantern) lantern.intensity = LIGHT.lanternIntensity * (1 + Math.sin(now * 0.013) * 0.025 + Math.sin(now * 0.037) * 0.015);
  updateCamera(); updateReadout();
  haul.setPry(keys.has('KeyE') && !player.downed);
  if (!paused) haul.tick(frameDt, eyeRay()); digView?.update(frameDt); if (!paused) digMini?.update(frameDt); updateHaulHud();
  digEvents();
  if (playing && !paused) { threats?.tick(frameDt); clinger?.tick(frameDt); mimic?.tick(frameDt); }
  updateShovel(frameDt);
  audio?.tick();
  nightMix?.tick(frameDt);
  updateAudioLine();
  render();
  if (RENDER.measure) { const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PIXEL); RENDER.workMs = performance.now() - t0; } // reading a pixel back waits for the GPU
  if (!vr?.presenting) requestAnimationFrame(frame); // in VR the headset paces frames (renderer.setAnimationLoop)
}
// Render settings the look-dev gym (#117, gyms/lookdev.html) drives: stereo sim draws the scene twice, one eye per half
// of the low-res target (6.4 cm apart), as a headset would; stats are the scene's draw calls and triangles per frame
// (both eyes, without the final upscale); workMs is the frame's simulation + render time (GPU included while measure is on).
const RENDER = { stereo: false, ipd: 0.064, quality: 'desktop', measure: false, workMs: 0, stats: { calls: 0, triangles: 0 } };
renderer.info.autoReset = false;
const eyeCam = new THREE.PerspectiveCamera(), eyeRight = new THREE.Vector3(), PIXEL = new Uint8Array(4);
function render() {
  renderer.info.reset();
  if (vr?.presenting) { renderer.setRenderTarget(null); renderer.render(scene, vr.head); return; } // straight to the headset
  if (vr?.sim && VIEW !== 'top') { vr.renderSim(); return; }
  if (VIEW === 'top') { renderer.setRenderTarget(null); renderer.render(scene, viewCam); }
  else {
    const cam = viewCam || camera;
    if (RENDER.stereo) {
      const w = Math.floor(rt.width / 2), h = rt.height;
      eyeRight.set(1, 0, 0).applyQuaternion(cam.quaternion);
      rt.scissorTest = true;
      for (const s of [-1, 1]) {
        eyeCam.copy(cam); eyeCam.aspect = w / h; eyeCam.updateProjectionMatrix();
        eyeCam.position.addScaledVector(eyeRight, s * RENDER.ipd / 2); eyeCam.updateMatrixWorld();
        const x = s < 0 ? 0 : w; rt.viewport.set(x, 0, w, h); rt.scissor.set(x, 0, w, h);
        renderer.setRenderTarget(rt); renderer.render(scene, eyeCam);
      }
      rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height); rt.scissor.set(0, 0, rt.width, rt.height);
    } else { renderer.setRenderTarget(rt); renderer.render(scene, cam); }
    RENDER.stats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    renderer.setRenderTarget(null); renderer.render(blitScene, blitCam);
  }
}
/** Quality preset (#117): 'desktop' as baked, or 'vr' (VR-light): a smaller moon shadow map, no lantern shadow and a lower
 * internal resolution. Lights, palette and exposure are untouched, so the moon/lantern contrast stays the same. */
function setQuality(q) {
  const vr = q === 'vr'; RENDER.quality = vr ? 'vr' : 'desktop';
  if (moon) { moon.shadow.mapSize.setScalar(vr ? 1024 : LAYOUT ? 4096 : 2048); moon.shadow.map?.dispose(); moon.shadow.map = null; }
  if (lantern) lantern.castShadow = !vr;
  lowResH = vr ? 300 : LOW_RES_HEIGHT; resize();
}
// Layout picker (#116): on the night plot and the three churchyard layouts, buttons to switch between them, with the
// two measured walks. Above the pause card, so Esc frees the mouse and you can click one.
if (NIGHT && !viewCam && !STILLS[STILL_PARAM]) {
  const bar = document.createElement('div');
  bar.id = 'layouts';
  bar.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:13;display:flex;flex-direction:column;gap:6px;align-items:flex-start;font:13px system-ui,sans-serif;color:#e2d9c2';
  const cur = LAYOUT ? LAYOUT.id : 'plot';
  for (const [k, label] of [['plot', 'Night plot'], ['a', 'A: rows round the church'], ['b', 'B: old yard on a slope'], ['c', 'C: walled square, lychgate']]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `padding:6px 10px;border-radius:4px;cursor:pointer;font:inherit;border:1px solid #9fb4e866;${k === cur ? 'background:#f2a144;color:#0b1026;border-color:#f2a144' : 'background:rgba(11,16,38,.86);color:#e2d9c2'}`;
    b.addEventListener('click', (e) => { e.stopPropagation(); location.search = k === 'plot' ? '?night' : `?night&layout=${k}`; });
    bar.append(b);
  }
  if (LAYOUT) {
    const d = distances(LAYOUT), t = document.createElement('span');
    t.style.cssText = 'padding:4px 8px;background:rgba(11,16,38,.7);border-radius:4px';
    t.textContent = `gate → grave ${d.gateToGrave.toFixed(1)} m · grave → wagon ${d.graveToWagon.toFixed(1)} m`;
    bar.append(t);
  }
  document.body.append(bar);
}
// VR (night plot only): Enter VR button, crew-eye rig, sticks, wrist readout; ?vrsim for a stereo mirror without a headset.
const vr = NIGHT ? setupVR({ renderer, scene, camera, player, eyeHeight: BODY.eye, sim: params.has('vrsim') }) : null;
if (vr) {
  vr.onEnter = () => renderer.setAnimationLoop(frame);
  vr.onExit = () => { renderer.setAnimationLoop(null); last = performance.now(); requestAnimationFrame(frame); };
}
requestAnimationFrame(frame);
globalThis.RG_NIGHT = NIGHT; // the start screen names the scene and links to the other one
window.RGBoot?.ready(); // index.html: the scene is built, swap "Loading…" for "Click to start"

// Hooks for automated captures / quick checks in the console.
window.rg = { RENDER, setQuality, renderer, scene, get moon() { return moon; }, get lantern() { return lantern; }, terrain, trees, lineup, goLineup, camera, vr, climbTarget, get digMini() { return digMini; }, setGraveType, swingShovel, get swinging() { return swingT >= 0; }, shovelRig, holdSwing(t) { swingT = t; }, SWING_TIME, OTS, dig, digClick, get lootBanked() { return haul.state.lootDelivered; }, charms, loadout, offerCharm, pickCharm, get charmOffer() { return charms?.state.offer?.map((c) => c.id) ?? null; }, updateHaulHud, digAgain, digView, canDig, canPry, audio, nightMix, threats, clinger, mimic, STILLS, goStill, photo, LIGHT, LIGHT_DEFAULTS, applyLight, player, keys, setCam, haul, eyeRay, step, updateCamera, get camMode() { return camMode; }, groundHeight,
  blockers, MOVE, layout: { LAYOUT: LAYOUT && { ...LAYOUT, distances: distances(LAYOUT) }, NIGHT, DUG, PLOT, GRAVE, WAGON, WAGON_WALK, PIT, MOUND, GATE, SPAWN, GRAVES: YARD_GRAVES, LANT: LANT.toArray() } };
