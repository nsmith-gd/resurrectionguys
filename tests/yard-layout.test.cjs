// Greybox churchyard check for index.html (#61):
//   - the scene is the 30 x 30 m yard (not the night plot), with 6-8 headstones and one marked grave, undug;
//   - spawn: near the gate, facing the marked grave 12-15 m away, the wagon behind at the gate;
//   - walking into the fence on every side (and at the gate) never leaves the yard; headstones stop the player;
//   - the ragdoll thrown at the fence stays in the yard and thrown at a headstone stops against it;
//   - index.html?night still opens the night plot.
// Run: node tests/yard-layout.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const shotsArg = process.argv.indexOf('--shots'), shots = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json', '.ogg': 'audio/ogg' };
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
  const open = async (q) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html${q}`);
    await page.waitForFunction(() => window.rg && window.rg.haul, null, { timeout: 40000 });
    await page.evaluate(() => { document.getElementById('boot').hidden = true; });
    return { page, errors };
  };

  const { page, errors } = await open('');
  const L = await page.evaluate(() => window.rg.layout);
  check(!L.NIGHT && !L.DUG && L.PLOT.w === 30 && L.PLOT.d === 30, `greybox yard ${L.PLOT.w} x ${L.PLOT.d} m, marked grave undug`);
  check(L.GRAVES.length >= 6 && L.GRAVES.length <= 8, `${L.GRAVES.length} closed graves with headstones`);
  if (shots) {
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(shots, 'spawn_view.png') });
  }
  const spawn = await page.evaluate(() => {
    const p = rg.player.pos, y = rg.player.yaw, L = rg.layout, f = [-Math.sin(y), -Math.cos(y)];
    const g = [L.GRAVE.cx - p.x, L.GRAVE.cz - p.z], gd = Math.hypot(...g);
    const w = [L.WAGON.cx - p.x, L.WAGON.cz - p.z], wd = Math.hypot(...w);
    return { gd, facing: (f[0] * g[0] + f[1] * g[1]) / gd, wagonAhead: (f[0] * w[0] + f[1] * w[1]) / wd, wd,
             toGate: L.PLOT.d / 2 - p.z, wagonToGate: L.PLOT.d / 2 - (L.WAGON.cz + L.WAGON.bedL / 2) };
  });
  check(spawn.gd >= 12 && spawn.gd <= 15, `spawn ${spawn.gd.toFixed(1)} m from the marked grave`);
  check(spawn.facing > 0.99, `spawn faces the marked grave (cos ${spawn.facing.toFixed(3)})`);
  check(spawn.wagonAhead < -0.9 && spawn.wd < 4, `wagon behind the player (cos ${spawn.wagonAhead.toFixed(2)}, ${spawn.wd.toFixed(1)} m)`);
  check(spawn.toGate < 6 && spawn.wagonToGate < 1, `spawn ${spawn.toGate.toFixed(1)} m from the gate; wagon ${spawn.wagonToGate.toFixed(1)} m inside it`);

  // Walk into the fence: along every side, then at the gate gap from both sides of the wagon.
  const tries = await page.evaluate(() => {
    const H = rg.layout.PLOT.w / 2, out = [];
    const walk = (x, z, yaw, secs = 4) => {
      const P = rg.player; P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.mantle = null;
      rg.keys.clear(); rg.keys.add('KeyW'); rg.keys.add('ShiftLeft');
      for (let i = 0; i < secs * 120; i++) { if (i % 60 === 0) rg.keys.add('Space'); else rg.keys.delete('Space'); rg.step(1 / 120); }
      rg.keys.clear(); return { x: P.pos.x, z: P.pos.z };
    };
    for (const t of [-12, -6, 0, 6, 12]) {
      out.push(['north', walk(t, -10, 0)], ['south', walk(t, 10, Math.PI)], ['west', walk(-10, t, Math.PI / 2)], ['east', walk(10, t, -Math.PI / 2)]);
      out.push(['corner', walk(t * 0.5, t * 0.5, Math.PI * 0.75)], ['corner', walk(t * 0.5, -t * 0.5, -Math.PI * 0.25)]);
    }
    for (const x of [-1.05, 1.05, -2, 2]) out.push(['gate', walk(x, 13, Math.PI)], ['gate diag', walk(x * 2.5, 13.5, Math.PI + Math.sign(x) * 0.6)]);
    return out.map(([side, p]) => ({ side, x: +p.x.toFixed(2), z: +p.z.toFixed(2), inside: Math.abs(p.x) < H && Math.abs(p.z) < H }));
  });
  const escaped = tries.filter((t) => !t.inside);
  check(escaped.length === 0, `walking/jumping into the fence ${tries.length} times never leaves the yard${escaped.length ? ' ' + JSON.stringify(escaped) : ''}`);
  const furthest = tries.reduce((m, t) => Math.max(m, Math.abs(t.x), Math.abs(t.z)), 0);
  check(furthest > 14 && furthest < 15, `walks right up to the fence (${furthest.toFixed(2)} m from the centre, fence at 15)`);

  // A headstone stops the player (walk west into the one at the head of the grave at x = -5).
  const stone = await page.evaluate(() => {
    const [gx, gz] = rg.layout.GRAVES[1], hx = gx - 0.95 - 0.12, P = rg.player;
    P.pos.set(hx + 2, 0, gz); P.vel.set(0, 0, 0); P.yaw = Math.PI / 2; rg.keys.clear(); rg.keys.add('KeyW');
    for (let i = 0; i < 360; i++) rg.step(1 / 120);
    rg.keys.clear(); return { x: P.pos.x, hx };
  });
  check(stone.x > stone.hx + 0.1, `a headstone stops the player (x ${stone.x.toFixed(2)}, stone face ${(stone.hx + 0.1).toFixed(2)})`);

  // Ragdoll thrown at the fence (east, north, and through the gate past the wagon) and at a headstone.
  const rag = await page.evaluate(() => {
    const H = rg.haul, b = H.body, eye = rg.eyeRay();
    b.unlock(); // the body normally waits buried in the closed coffin (#62); free it for the throws
        const throwAt = (x, y, z, vx, vy, vz, steps = 240) => {
      H.resetBody(); b.translate(x - b.centre().x, y - b.centre().y, z - b.centre().z);
      for (const p of b.parts) { p.rb.setLinvel({ x: vx, y: vy, z: vz }, true); p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); }
      let reach = 0;
      for (let i = 0; i < steps; i++) { H.step(eye); for (const p of b.parts) { const t = p.rb.translation(); reach = Math.max(reach, Math.abs(t.x), Math.abs(t.z)); } }
      const c = b.centre(); return { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), reach: +reach.toFixed(2) };
    };
    return {
      east: throwAt(12.5, 1.2, 0, 9, 3, 0), north: throwAt(0, 1.2, -12.5, 0, 3, -9), west: throwAt(-12.5, 1.6, 5, -9, 4, 0),
      gate: throwAt(1.6, 1.2, 11.5, 0, 3, 9), gate2: throwAt(-1.6, 2.4, 13, 0, 2, 9),
      stone: throwAt(-3.2, 0.5, rg.layout.GRAVES[1][1], -5, 0.5, 0),
    };
  });
  const H = 15;
  for (const k of ['east', 'north', 'west', 'gate', 'gate2']) check(Math.abs(rag[k].x) < H && Math.abs(rag[k].z) < H && rag[k].reach > 13.5 && rag[k].reach < H, `ragdoll thrown at the ${k} fence stays in (${JSON.stringify(rag[k])})`);
  const hx = L.GRAVES[1][0] - 0.95 - 0.12;
  check(rag.stone.x > hx, `ragdoll thrown at a headstone stops against it (centre x ${rag.stone.x}, stone at ${hx.toFixed(2)})`);
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);

  if (shots) {
    await page.evaluate(() => { const P = rg.player; P.pos.set(0, 0, 3); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0.05; rg.haul.resetBody(); rg.setCam('ots'); });
    await page.waitForTimeout(600); await page.screenshot({ path: path.join(shots, 'marked_grave_ots.png') });
    await page.evaluate(() => { const P = rg.player; P.pos.set(3, 0, 6); P.yaw = -Math.PI * 0.9; P.pitch = -0.05; rg.setCam('fp'); });
    await page.waitForTimeout(600); await page.screenshot({ path: path.join(shots, 'wagon_at_gate.png') });
  }
  await page.close();

  if (shots) {
    const top = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
    await top.goto(`${base}/index.html?view=top`);
    await top.waitForFunction(() => window.rg && window.rg.haul, null, { timeout: 40000 });
    await top.evaluate(() => { document.getElementById('boot').hidden = true; });
    await top.waitForTimeout(800); await top.screenshot({ path: path.join(shots, 'plan_top.png') });
    await top.close();
  }
  const night = await open('?night');
  const N = await night.page.evaluate(() => ({ night: rg.layout.NIGHT, w: rg.layout.PLOT.w, p: rg.player.pos.toArray() }));
  check(N.night && N.w === 14 && Math.abs(N.p[0] + 6.2) < 0.01, 'index.html?night still opens the night plot');
  if (shots) { await night.page.waitForTimeout(800); await night.page.screenshot({ path: path.join(shots, 'night_still_there.png') }); }
  await night.page.close();

  await browser.close(); server.close();
  console.log(fails ? `YARD FAIL (${fails})` : 'YARD PASS');
  process.exit(fails ? 1 : 0);
});
