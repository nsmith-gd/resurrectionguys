// #71 check, headless, in the churchyard (index.html?dug: the grave is dug out, the lid off, the body free in the coffin):
//   - haul the body up out of the grave from the rim (eye-ray drag), then it switches to carrying: it hangs from its
//     chest at the hold point in front of the player (0.9 m ahead along the flat facing, 1.1 m up), whatever the pitch;
//   - after walking with it, the chest is within 0.3 m of the hold point; the head and limbs still sway;
//   - turning round and sprinting doesn't drop it; it never clips into the player or sinks into the ground;
//   - look up at the wagon's side to heave it over, let go: it counts as delivered.
// Frames are pumped by hand at 60 fps so the run is repeatable.
// Run: node tests/carry.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };

(async () => {
  const si = process.argv.indexOf('--shots');
  const shots = si > 0 ? process.argv[si + 1] : null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let q = [], t = performance.now();
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__pump = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(t)); window.__watch?.(); } };
  });
  await page.goto(`http://localhost:${server.address().port}/index.html?dug&mute`);
  await page.waitForFunction(() => window.rg && window.rg.haul, null, { timeout: 30000, polling: 100 });
  const S = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (name) => { if (shots) {
    // Over the shoulder, swung out to the right so the body in front of the player is in view (picture only).
    await S(() => { document.getElementById('boot').hidden = true; const O = window.rg.OTS; window.__ots = { ...O }; Object.assign(O, { right: 1.7, up: 0.3, back: 2.6 });
      window.rg.setCam('ots'); window.rg.updateCamera(); window.__pump(1); });
    await page.screenshot({ path: path.join(shots, name) });
    await S(() => { Object.assign(window.rg.OTS, window.__ots); window.rg.setCam('fp'); window.rg.updateCamera(); }); } };

  await S(() => {
    const { rg } = window, P = rg.player, H = rg.haul, sys = H.system, L = rg.layout, PIT = L.PIT;
    const C = sys.carry;
    // Watch every frame while carrying: chest vs the hold point, head sway, closest part to the player, lowest part.
    window.__m = null;
    window.__watch = () => {
      const m = window.__m; if (!m || !sys.isCarrying('local')) return;
      const t = H.body.byName.torso.rb.translation(), hd = H.body.byName.head.rb.translation();
      const hold = { x: P.pos.x - Math.sin(P.yaw) * C.ahead, y: P.pos.y + C.up, z: P.pos.z - Math.cos(P.yaw) * C.ahead };
      m.err = Math.hypot(t.x - hold.x, t.y + C.anchorUp - hold.y, t.z - hold.z); m.sum += m.err; m.n++;
      const rel = [hd.x - t.x, hd.y - t.y, hd.z - t.z]; m.sway.push(rel);
      for (const p of H.body.parts) {
        const q = p.rb.translation();
        if (q.y > P.pos.y - 0.1 && q.y < P.pos.y + C.playerHeight) m.near = Math.min(m.near, Math.hypot(q.x - P.pos.x, q.z - P.pos.z) - p.radius);
        m.low = Math.min(m.low, q.y - p.radius - rg.groundHeight(q.x, q.z));
      }
    };
    window.T = {
      run(n, keys = []) { rg.keys.clear(); keys.forEach((k) => rg.keys.add(k)); window.__pump(n); rg.keys.clear(); },
      place(x, z, yaw, pitch) { P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; P.mantle = null; window.__pump(2); },
      aim(t) { const e = rg.eyeRay().origin; const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z;
        P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); window.__pump(1); },
      reset() { window.__m = { err: 9, sway: [], near: 9, low: 9, sum: 0, n: 0 }; },
    };
  });

  // 1. Haul it up out of the grave from the south rim: grab the chest, look up, walk back.
  const out = await S(() => {
    const { rg } = window, P = rg.player, H = rg.haul, PIT = rg.layout.PIT;
    T.place(PIT.cx, PIT.cz + PIT.hz + 0.45, 0, -1); T.aim(H.body.byName.torso.rb.translation());
    H.setGrab(true); window.__pump(3);
    const grabbed = H.isDragging(), carryingAtOnce = H.isCarrying();
    for (let k = 0; k < 30; k++) { P.pitch = Math.min(-0.25, P.pitch + 0.03); window.__pump(2); }
    T.run(100, ['KeyS']);
    return { grabbed, carryingAtOnce, carrying: H.isCarrying(), y: H.body.byName.torso.rb.translation().y };
  });
  check(out.grabbed && !out.carryingAtOnce, 'grabbed in the grave from the rim: a drag at first (not carried while it is down in the pit)');
  check(out.carrying && out.y > 0.5, `hauled up out of the grave it switches to carrying (chest at ${out.y.toFixed(2)} m)`);
  await shot('01-hauled-out-now-carrying.png');

  // 2. Walk with it on open ground (looking level, then down, then up a little: the hold point ignores pitch).
  const walk = await S(() => {
    const { rg } = window, P = rg.player;
    P.yaw = Math.PI; P.pitch = 0; T.run(30); T.reset();
    const errs = [];
    for (const pitch of [0, -0.7, 0.1]) { P.pitch = pitch; T.run(90, ['KeyW']); errs.push(+window.__m.err.toFixed(3)); }
    const s = window.__m.sway, mean = s.reduce((a, r) => a.map((v, i) => v + r[i] / s.length), [0, 0, 0]);
    const swing = Math.max(...s.map((r) => Math.hypot(r[0] - mean[0], r[1] - mean[1], r[2] - mean[2])));
    return { errs, swing, near: window.__m.near, low: window.__m.low, carrying: rg.haul.isCarrying() };
  });
  check(walk.carrying && walk.errs.every((e) => e < 0.3), `after each 1.5 s walk the chest is within 0.3 m of the hold point, looking level/down/up (${walk.errs.join(', ')} m)`);
  check(walk.swing > 0.03, `the head still sways on the body (moves ${walk.swing.toFixed(2)} m about its mean)`);
  await shot('02-carried-in-front.png');

  // 3. Turn round on the spot, walk back, then sprint: still held, never through the player, never in the ground.
  const turn = await S(() => {
    const { rg } = window, P = rg.player;
    for (let i = 0; i < 30; i++) { P.yaw += Math.PI / 30; T.run(1); }
    T.run(60, ['KeyW']);
    const afterTurn = rg.haul.isCarrying();
    for (let i = 0; i < 20; i++) { P.yaw -= Math.PI / 40; T.run(1, ['KeyW']); }
    T.run(120, ['KeyW', 'ShiftLeft']);
    const lag = window.__m.err; window.__m.sum = 0; window.__m.n = 0; T.run(60); // stop: the average over the next second
    const settled = window.__m.sum / window.__m.n;
    return { afterTurn, afterSprint: rg.haul.isCarrying(), lag, err: settled, near: window.__m.near, low: window.__m.low, kept: rg.haul.system.stats.keptOff || 0 };
  });
  check(turn.afterTurn && turn.afterSprint, 'turning round and sprinting do not drop it');
  check(Math.min(walk.near, turn.near) > -0.05, `no part ever inside the player (closest ${Math.min(walk.near, turn.near).toFixed(2)} m from the player's centre line, past the part's own radius)`);
  check(Math.min(walk.low, turn.low) > -0.08, `no part sinks into the ground (lowest ${Math.min(walk.low, turn.low).toFixed(2)} m)`);
  check(turn.err < 0.3, `after a sprint the chest swings back to the hold point (${turn.err.toFixed(2)} m off on average over the next second; it trailed ${turn.lag.toFixed(2)} m at full sprint)`);
  await shot('03-after-turn-and-sprint.png');

  // 4. To the wagon's west side, face it, look up to heave it over the side boards, walk in, let go.
  const bank = await S(() => {
    const { rg } = window, P = rg.player, W = rg.layout.WAGON, H = rg.haul;
    const walkTo = (tx, tz) => { for (let i = 0; i < 900; i++) { const dx = tx - P.pos.x, dz = tz - P.pos.z; if (Math.hypot(dx, dz) < 0.25) return true; P.yaw = Math.atan2(-dx, -dz); P.pitch = 0; T.run(1, ['KeyW']); } return false; };
    walkTo(W.cx - W.bedW / 2 - 2.6, W.cz - 2.5); walkTo(W.cx - W.bedW / 2 - 1.5, W.cz);
    P.yaw = -Math.PI / 2; P.pitch = 0; T.run(40);
    for (let k = 0; k < 20; k++) { P.pitch = Math.min(0.5, P.pitch + 0.03); T.run(2); }
    T.run(60, ['KeyW']); T.run(30);
    const before = H.state.bodiesDelivered;
    H.setGrab(false); T.run(150);
    return { before, after: H.state.bodiesDelivered, delivered: H.body.delivered, label: document.getElementById('delivered').textContent };
  });
  check(bank.before === 0 && bank.after === 1 && bank.delivered, `heaved over the side and let go in the bed: counted as delivered ("${bank.label}")`);
  await shot('04-banked-in-the-wagon.png');

  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await browser.close(); server.close();
  console.log(fails ? `CARRY FAIL (${fails})` : 'CARRY PASS');
  process.exit(fails ? 1 : 0);
})();
