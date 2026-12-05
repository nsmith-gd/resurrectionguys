// Dig wheel gym (#97): the marked grave's dig sim (the same GraveDig the churchyard uses) with the roulette wheel
// (web/game/digWheel.js) in front of the camera. Spin, nudge, retune the spin and the six weights live, and watch the
// last 20 results and the tally against the odds the weights give. Spin x100 fills the tally at once; Reset grave
// fills the grave in again without replaying the loop. Hooks for checks: window.gym.
import * as THREE from 'three';
import { initRapier } from '../web/physics/rapier.js';
import { GraveDig } from '../web/game/graveDig.js';
import { DigWheel, OUTCOMES, OUTCOME_INFO, segments, drawWheel, wheelWeights } from '../web/game/digWheel.js';
import { CHARMS, CHARM_IDS, charmMods } from '../web/game/charms.js';

const RAPIER = await initRapier();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
const PIT = { cx: 0, cz: 0, hx: 0.95, hz: 0.45, depth: 1.45 };
const dig = new GraveDig(world, RAPIER, PIT, {});
const P = dig.p.wheel; // the tuning the dig sim spins with (spin time, nudge, weights): the sliders write here
dig.wheel.p = P;       // one shared table, so a slider change shows on the wheel at once
// Charms (#110) and curses (#108): the toggles and the curse counter tilt the wheel the same way a player's loadout and
// the night's punishments do. The curses are the wheel's own (dig.wheel.state.curses), set by the counter only.
const CURSE_KINDS = ['chaser', 'clinger', 'mimic', 'empty'];
const on = new Set(), CU = () => dig.wheel.state.curses;
const mods = () => charmMods([...on]);
dig.wheel.curse = () => false; // in the gym only the counter curses the wheel: landings don't, so tuning stays put
/** The slices the next spin gets: base + curses + charms. */
const weights = () => wheelWeights(P.weights, CU(), P.curseAdd, mods(), dig.wheel.state.pendingCurse);
dig.modsFor = mods;

// ---------- scene: an empty grave in the turf, seen from its foot ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1f26); scene.fog = new THREE.Fog(0x1b1f26, 8, 22);
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 60);
camera.position.set(0.25, 2.5, 2.1); camera.lookAt(0, -0.9, -0.15);
scene.add(new THREE.HemisphereLight(0xbcc8e0, 0x3a3020, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(2, 5, 3); scene.add(sun);
const lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const turf = lam(0x4c5a3a), dirt = lam(0x5b4630), wall = lam(0x3d3022), wood = lam(0x6b4a2a);
// Turf with a hole: four slabs round the pit.
const slab = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), turf); m.position.set(x, -0.05, z); scene.add(m); };
slab(0, -PIT.hz - 5, 20, 10); slab(0, PIT.hz + 5, 20, 10); slab(-PIT.hx - 5, 0, 10, PIT.hz * 2); slab(PIT.hx + 5, 0, 10, PIT.hz * 2);
for (const [x, z, w, d] of [[0, -PIT.hz, PIT.hx * 2, 0.02], [0, PIT.hz, PIT.hx * 2, 0.02], [-PIT.hx, 0, 0.02, PIT.hz * 2], [PIT.hx, 0, 0.02, PIT.hz * 2]]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, PIT.depth, d), wall); m.position.set(x, -PIT.depth / 2, z); scene.add(m);
}
const floor = new THREE.Mesh(new THREE.BoxGeometry(PIT.hx * 2, 0.02, PIT.hz * 2), wall); floor.position.y = -PIT.depth; scene.add(floor);
const C = dig.p.coffin;
const coffin = new THREE.Mesh(new THREE.BoxGeometry(C.l, C.h, C.w), wood); coffin.position.set(0, -PIT.depth + C.h / 2, 0); scene.add(coffin);
const fill = new THREE.Mesh(new THREE.BoxGeometry(PIT.hx * 2 - 0.02, 1, PIT.hz * 2 - 0.02), dirt); scene.add(fill);
const moundGeo = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const moundMeshes = [new THREE.Mesh(moundGeo, dirt), new THREE.Mesh(moundGeo, dirt)]; moundMeshes.forEach((m) => scene.add(m));
const headstone = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.14), lam(0x8a8a86)); headstone.position.set(0, 0.45, -PIT.hz - 0.35); scene.add(headstone);
function updateGrave() {
  const top = dig.fillTop(), bottom = -PIT.depth + C.h;
  fill.visible = top !== null;
  if (fill.visible) { const h = Math.max(0.01, top - bottom); fill.scale.y = h; fill.position.y = bottom + h / 2; }
  const ms = dig.mounds();
  moundMeshes.forEach((m, i) => { const d = ms[i]; m.visible = !!d; if (d) { m.position.set(d.cx, 0, d.cz); m.scale.set(d.rx, d.h, d.rz); } });
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------- the panel ----------
const $ = (id) => document.getElementById(id);
const wheelCtx = $('wheel').getContext('2d'), bannerEl = $('banner'), statusEl = $('status');
const last = [];                      // the last 20 results, newest first
let tally = {}, bannerUntil = 0;
const bind = (id, get, set, fmt) => { const el = $(id), v = $('v-' + id); el.value = get(); const show = () => { v.textContent = fmt(+el.value); }; el.addEventListener('input', () => { set(+el.value); show(); }); show(); };
bind('spin', () => P.spin, (x) => { P.spin = x; }, (x) => `${x.toFixed(1)} s`);
bind('nudge', () => P.nudge, (x) => { P.nudge = x; }, (x) => `${Math.round(x * 100)}%`);
const wbox = $('weights');
for (const id of OUTCOMES) {
  const info = OUTCOME_INFO[id];
  wbox.insertAdjacentHTML('beforeend', `<label><i style="background:${info.colour}"></i>${info.label} <span id="v-w-${id}"></span><input id="w-${id}" type="range" min="0" max="100" step="1" /></label>`);
  bind(`w-${id}`, () => P.weights[id], (x) => { P.weights[id] = x; changed(); }, (x) => String(x));
}

const cbox = $('charms');
for (const id of CHARM_IDS) {
  const c = CHARMS[id];
  cbox.insertAdjacentHTML('beforeend', `<label class="tog"><input id="c-${id}" type="checkbox" /><i style="background:${c.colour}"></i>${c.name} <small>${c.text}</small></label>`);
  $('c-' + id).addEventListener('change', (e) => { if (e.target.checked) on.add(id); else on.delete(id); changed(); });
}
const kbox = $('curses');
for (const k of CURSE_KINDS) {
  kbox.insertAdjacentHTML('beforeend', `<div class="curse"><i style="background:${OUTCOME_INFO[k].colour}"></i>${OUTCOME_INFO[k].label} <button data-k="${k}" data-d="-1">-</button><b id="k-${k}">0</b><button data-k="${k}" data-d="1">+</button></div>`);
}
kbox.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setCurse(b.dataset.k, CU()[b.dataset.k] + +b.dataset.d); });
function setCurse(k, n) { const s = dig.wheel.state; s.curses[k] = Math.max(0, n | 0); s.curseCount = Object.values(s.curses).reduce((a, b) => a + b, 0); changed(); }
function showCurses() {
  const total = Object.values(CU()).reduce((a, b) => a + b, 0), salt = Math.min(total, mods().salt);
  for (const k of CURSE_KINDS) { const el = $('k-' + k); if (el.textContent !== String(CU()[k])) el.textContent = CU()[k]; }
  const t = `Curses: ${total}` + (salt ? ` (${total - salt} after Salt)` : '');
  if ($('cursecount').textContent !== t) $('cursecount').textContent = t;
}
function setCharm(id, v) { const el = $('c-' + id); el.checked = !!v; el.dispatchEvent(new Event('change')); }
/** Charms or curses changed: the idle wheel redraws with them and the tally starts over. */
function changed() {
  if (!dig.spinning) dig.wheel.mods = mods();
  showCurses();
  tally = {}; renderTally();
}

function record(result) {
  last.unshift(result); last.length = Math.min(last.length, 20);
  tally[result] = (tally[result] || 0) + 1;
}
function renderLast() {
  $('last').innerHTML = last.map((r) => `<b style="background:${OUTCOME_INFO[r].colour}">${OUTCOME_INFO[r].label}</b>`).join('') || '<span style="opacity:.6">none yet</span>';
}
function renderTally() {
  const segs = segments(dig.spinning ? dig.wheel.weights : weights()), total = Object.values(tally).reduce((a, b) => a + b, 0);
  $('tally').querySelector('tbody').innerHTML = segs.map((g) => {
    const n = tally[g.id] || 0, want = (g.a1 - g.a0) / (2 * Math.PI) * 100, got = total ? n / total * 100 : 0;
    return `<tr data-id="${g.id}"><td><i style="display:inline-block;width:9px;height:9px;background:${OUTCOME_INFO[g.id].colour};margin-right:4px"></i>${OUTCOME_INFO[g.id].label}</td><td>${n}</td><td>${total ? got.toFixed(1) + '%' : '-'}</td><td>${want.toFixed(1)}%</td></tr>`;
  }).join('') + `<tr><td>Total</td><td>${total}</td><td></td><td></td></tr>`;
}
function landed(result) {
  record(result); renderLast(); renderTally();
  const info = OUTCOME_INFO[result]; bannerEl.textContent = info.banner; bannerEl.className = info.kind; bannerUntil = performance.now() + 2000;
}
dig.onResult = landed;

/** SPIN / a click on the scene: spin (filling the grave in first if it's dug), or nudge while it spins. */
function spin() {
  if (dig.done && !dig.spinning) dig.reset();
  return dig.click('gym');
}
/** 100 spins at once with the same tuning (no animation): into the tally and the last 20. */
function spin100() {
  const w = new DigWheel(P);
  w.p = P; w.mods = mods(); w.curse = () => false;
  const curses0 = { ...CU() }; // the same curses every spin (a landing here would curse w as it goes)
  for (let i = 0; i < 100; i++) { Object.assign(w.state, { curses: { ...curses0 }, pendingCurse: null }); w.spin(P.spin); let r = null; while (!r) r = w.step(1 / 30); record(r); }
  renderLast(); renderTally();
}
function resetGrave() { dig.reset(); bannerUntil = 0; }
$('b-spin').addEventListener('click', spin);
$('b-100').addEventListener('click', spin100);
$('b-reset').addEventListener('click', resetGrave);
$('b-clear').addEventListener('click', () => { tally = {}; last.length = 0; renderLast(); renderTally(); });
canvas.addEventListener('mousedown', (e) => { if (e.button === 0) spin(); });
renderLast(); changed();

// ---------- loop ----------
let prev = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  dig.step(dt);
  updateGrave();
  const w = dig.state.wheel;
  if (!w.spinning && !dig.done) dig.wheel.mods = mods();
  showCurses();
  drawWheel(wheelCtx, { angle: w.angle, weights: dig.wheel.weights, result: dig.state.outcome, spinning: w.spinning, curses: w.curses, glow: w.spinning && dig.wheel.mods?.dowse ? dig.wheel.landing : null });
  bannerEl.hidden = performance.now() > bannerUntil;
  statusEl.textContent = w.spinning ? `Digging ${Math.floor(dig.state.progress * 100)}% · ${w.left.toFixed(1)} s left · nudges ${w.nudges}/${dig.wheel.maxNudges}`
    : dig.done ? `Dug: ${OUTCOME_INFO[dig.state.outcome]?.label ?? '?'}. SPIN again (or Reset grave)` : 'Click the scene or SPIN';
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.gym = { dig, P, spin, spin100, resetGrave, get last() { return [...last]; }, get tally() { return { ...tally }; }, segments: () => segments(weights()), weights,
  setCharm, setCurse, get curses() { return { ...CU() }; }, get charms() { return [...on]; }, mods };
