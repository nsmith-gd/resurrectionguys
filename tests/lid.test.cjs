// Crack-the-lid check for index.html (#63):
//   - holding E before the coffin is bare does nothing; out of reach does nothing;
//   - at the rim, holding E fills the bar over ~1.5 s; letting go pauses it;
//   - when full the lid flips off onto the turf and the ragdoll lies in the coffin, free and grabbable;
//   - it works from down in the pit too.
// Run: node tests/lid.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const si = process.argv.indexOf('--shots'), shots = si > 0 ? process.argv[si + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const open = async (q, opts = {}) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...opts });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html${q}`);
    await page.waitForFunction(() => window.rg && window.rg.dig, null, { timeout: 40000, polling: 100 });
    await page.evaluate(() => {
      document.getElementById('boot').hidden = true;
      const P = rg.player, L = rg.layout.PIT;
      window.T = {
        atRim() { P.pos.set(L.cx, 0, L.cz + L.hz + 0.7); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = -0.75; P.mantle = null; rg.updateCamera(); },
        run(secs) { for (let i = 0; i < Math.round(secs * 60); i++) { rg.step(1 / 120); rg.step(1 / 120); rg.updateCamera(); rg.haul.tick(1 / 60, rg.eyeRay()); rg.digView.update(1 / 60); } },
        // Dig it out with timed clicks (#67): click whenever the marker is in the gold.
        dig() { T.atRim(); for (let i = 0; i < 1200 && !rg.dig.done; i++) { T.run(1 / 60); rg.digTiming.update(1 / 60); if (!rg.digTiming.locked && rg.digTiming.judge() !== 'miss') rg.digClick(); } T.run(0.2); },
        body() { let lo = 1e9, hi = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
          for (const p of rg.haul.body.parts) { const t = p.rb.translation(); lo = Math.min(lo, t.y); hi = Math.max(hi, t.y); x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); }
          return { lo, hi, x0, x1, z0, z1 }; },
      };
    });
    return { page, errors };
  };

  {
    const { page, errors } = await open('?dig=fast&calm&nowatch');
    const early = await page.evaluate(() => { T.atRim(); rg.haul.setPry(true); T.run(2); rg.haul.setPry(false); return { lid: rg.dig.state.lid, on: rg.dig.state.lidOn, buried: rg.haul.buried }; });
    check(early.lid === 0 && early.on && early.buried, 'holding E before the dig is finished does nothing');
    await page.evaluate(() => T.dig());
    const far = await page.evaluate(() => { const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx + 4, 0, L.cz + 3); rg.haul.setPry(true); T.run(2); rg.haul.setPry(false); return rg.dig.state.lid; });
    check(far === 0, 'holding E 4 m from the grave does nothing');
    const half = await page.evaluate(() => { T.atRim(); rg.haul.setPry(true); T.run(0.75); rg.haul.setPry(false); const a = rg.dig.state.lid; T.run(1.5); return { a, b: rg.dig.state.lid, on: rg.dig.state.lidOn, lidY: rg.digView.lid.position.y, top: rg.dig.coffinTop }; });
    check(Math.abs(half.a - 0.5) < 0.03 && half.on, `0.75 s of E at the rim = ${(half.a * 100).toFixed(0)}% (bar over 1.5 s), lid creaking up (${(half.lidY - half.top).toFixed(3)} m)`);
    check(half.b === half.a, 'letting go of E pauses it');
    if (shots) {
      await page.evaluate(() => { const P = rg.player; P.pos.z += 0.0; P.pitch = -1.0; rg.updateCamera(); rg.haul.setPry(true); T.run(0.05); rg.haul.setPry(false); });
      await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, '1_prying_the_lid.png') });
    }
    const off = await page.evaluate(() => {
      rg.haul.setPry(true); let secs = 0; while (rg.dig.state.lidOn && secs < 5) { T.run(0.05); secs += 0.05; } rg.haul.setPry(false);
      return { secs, on: rg.dig.state.lidOn, buried: rg.haul.buried, locked: rg.haul.body.locked, visible: rg.haul.body && document.querySelector('canvas') && true };
    });
    check(!off.on && !off.buried && !off.locked && Math.abs(off.secs - 0.75) < 0.1, `the rest of the bar took ${off.secs.toFixed(2)} s, the lid is off and the body is free`);
    if (shots) { await page.evaluate(() => { const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx + 0.9, 0, L.cz + 3.2); P.yaw = 0.25; P.pitch = -0.25; T.run(0.3); }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, '2_lid_on_the_turf.png') }); }
    const after = await page.evaluate(() => {
      T.run(2);
      const L = rg.layout.PIT, lid = rg.digView.lid.getWorldPosition(new rg.digView.lid.position.constructor());
      const vis = rg.haul.body && true;
      return { body: T.body(), lid: lid.toArray(), flip: rg.digView.flip, pit: L, fell: rg.haul.system.stats.fellThrough };
    });
    const b = after.body, L = after.pit;
    check(b.hi < -0.95 && b.lo > -1.45 && b.x0 > L.cx - L.hx && b.x1 < L.cx + L.hx && b.z0 > L.cz - L.hz && b.z1 < L.cz + L.hz && after.fell === 0,
      `the body lies in the coffin (y ${b.lo.toFixed(2)}..${b.hi.toFixed(2)}, x ${b.x0.toFixed(2)}..${b.x1.toFixed(2)})`);
    check(after.flip === 1 && after.lid[1] < 0.1 && after.lid[1] > -0.05 && after.lid[0] > L.cx + L.hx, `the lid landed on the turf past the foot (${after.lid.map((v) => v.toFixed(2)).join(', ')})`);
    // Grab it from the rim and lift it out.
    const grab = await page.evaluate(() => {
      T.atRim(); rg.player.pos.z -= 0.35; // step up to the edge to see down into the coffin
      const t = rg.haul.body.byName.torso.rb.translation(), e = rg.eyeRay().origin;
      const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z; rg.player.yaw = Math.atan2(-dx, -dz); rg.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); rg.updateCamera();
      const can = rg.haul.canGrab(rg.eyeRay()); rg.haul.setGrab(true); T.run(0.1);
      const d = rg.haul.isDragging(); for (let k = 0; k < 30; k++) { rg.player.pitch = Math.min(-0.2, rg.player.pitch + 0.03); T.run(0.05); }
      const y = rg.haul.body.centre().y; rg.haul.setGrab(false); T.run(1); return { can, d, y };
    });
    check(grab.can && grab.d && grab.y > -0.6, `ready to grab: crosshair lights on it, it drags, lifted to ${grab.y.toFixed(2)} m`);
    if (shots) { await page.evaluate(() => { const P = rg.player, L = rg.layout.PIT; rg.haul.body.reset(rg.haul.spawn.pos, rg.haul.spawn.rot); T.run(1.5); P.pos.set(L.cx + 0.3, 0, L.cz + L.hz + 0.5); P.yaw = 0.1; P.pitch = -1.1; T.run(0.05); }); await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, '3_body_in_the_coffin.png') }); }
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  { // from down in the pit, standing on the lid
    const { page, errors } = await open('?dig=fast&calm&nowatch');
    const r = await page.evaluate(() => {
      T.dig(); const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx - 0.5, 0, L.cz); T.run(1);
      const y0 = P.pos.y; rg.haul.setPry(true); T.run(1.7); rg.haul.setPry(false); T.run(1.5);
      return { y0, on: rg.dig.state.lidOn, y1: P.pos.y, body: T.body() };
    });
    check(Math.abs(r.y0 + 1.05) < 0.02 && !r.on && r.y1 < -1.3 && r.body.hi < -0.9, `from in the pit (standing on the lid at ${r.y0.toFixed(2)}): lid off, dropped into the coffin beside the body (${r.y1.toFixed(2)})`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  if (shots) { // real-time clip: hold E at the rim
    const { page } = await open('?dig=fast&calm&nowatch', { recordVideo: { dir: shots, size: { width: 960, height: 540 } } });
    await page.evaluate(() => { T.dig(); T.atRim(); const P = rg.player; P.pos.x += 0.5; P.pos.z += 0.6; P.pitch = -0.85; });
    await page.waitForTimeout(800);
    await page.keyboard.down('KeyE'); await page.waitForTimeout(2200); await page.keyboard.up('KeyE');
    await page.waitForTimeout(2000);
    const v = page.video(); await page.close();
    fs.renameSync(await v.path(), path.join(shots, 'crack_the_lid.webm'));
  }
  await browser.close(); server.close();
  console.log(fails ? `LID FAIL (${fails})` : 'LID PASS');
  process.exit(fails ? 1 : 0);
});
