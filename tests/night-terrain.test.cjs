// #114 check, headless: the night plot's ground (index.html?night) is gentle terrain, not a flat board.
//   - it rises toward the church (north) and banks up under the wall; the south edge sits lower
//   - a worn path, slightly sunken, runs in from the south edge to the grave's foot
//   - the open grave and the wagon stand on level ground at 0; the grave keeps its body-sized depth
//   - walking up the slope, the player's feet follow the ground; standing in the grave puts you on its floor
//   - the turf is uneven (not flat between the pads), and there are trees
// Run: node tests/night-terrain.test.cjs
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
let failed = false;
const check = (ok, m) => { console.log((ok ? '  ok   ' : '  FAIL ') + m); if (!ok) { failed = true; process.exitCode = 1; } };

(async () => {
  const server = await new Promise((res) => {
    const s = http.createServer((req, rsp) => {
      const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, () => res(s));
  });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html?night`);
  await page.waitForFunction(() => window.rg && window.RGBoot && window.RGBoot.state === 'ready', null, { timeout: 40000 });
  const S = (fn, arg) => page.evaluate(fn, arg);
  const H = await S(() => {
    const g = window.rg.groundHeight, L = window.rg.layout, P = L.PIT, W = L.WAGON;
    const samples = []; for (let x = 4; x <= 6.5; x += 0.25) samples.push(g(x, -2.2 + (x % 1)));
    return {
      north: g(-1, -3.9), south: g(-1, 4.7), wall: g(1.0, -4.25),
      pathMid: g(1.9, 1.7), pathSide: (g(1.9 + 1.2, 1.7) + g(1.9 - 1.2, 1.7)) / 2,
      graveRim: [g(P.cx - P.hx - 0.4, P.cz), g(P.cx + P.hx + 0.4, P.cz), g(P.cx, P.cz - P.hz - 0.4)],
      wagon: [g(W.cx - 0.9, W.cz), g(W.cx + 0.9, W.cz), g(W.cx, W.cz + 2)],
      floor: g(P.cx, P.cz), depth: P.depth,
      lumpRange: Math.max(...samples) - Math.min(...samples),
      trees: (window.rg.trees || []).length,
    };
  });
  console.log('       heights', JSON.stringify(H, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  check(H.north - H.south > 0.3, `the ground rises toward the church: north ${H.north.toFixed(2)} m, south ${H.south.toFixed(2)} m`);
  check(H.wall > H.north + 0.1, `a raised bank under the wall (${H.wall.toFixed(2)} m)`);
  check(H.pathMid < H.pathSide - 0.02, `the path is worn into the turf (${H.pathMid.toFixed(2)} vs ${H.pathSide.toFixed(2)} m either side)`);
  check(H.graveRim.every((h) => Math.abs(h) < 0.005), `the open grave stands on level ground (${H.graveRim.map((h) => h.toFixed(3))})`);
  check(H.wagon.every((h) => Math.abs(h) < 0.005), `the wagon stands on level ground (${H.wagon.map((h) => h.toFixed(3))})`);
  check(Math.abs(H.floor + H.depth) < 0.01 && Math.abs(H.depth - 1.45) < 0.01, `the grave keeps its body-sized depth (${H.depth} m)`);
  check(H.lumpRange > 0.04, `the turf is uneven (${(H.lumpRange * 100).toFixed(0)} cm of rise and fall across a few metres)`);
  check(H.trees >= 3 && H.trees <= 5, `3-5 trees (${H.trees})`);

  // Walk north up the slope from the south edge: the feet follow the ground.
  await S(() => { const P = window.rg.player; P.pos.set(-1, window.rg.groundHeight(-1, 4.4), 4.4); P.vel.set(0, 0, 0); P.yaw = 0; P.mantle = null; });
  const y0 = await S(() => window.rg.player.pos.y);
  let worst = 0;
  await S(() => window.rg.keys.add('KeyW'));
  // until well up the slope (up to 8 s: CI's software renderer runs at a few frames a second)
  for (let i = 0; i < 40 && (await S(() => window.rg.player.pos.z)) > -1.5; i++) {
    await page.waitForTimeout(200);
    const r = await S(() => { const p = window.rg.player.pos; return { y: p.y, g: window.rg.groundHeight(p.x, p.z), z: p.z, grounded: window.rg.player.grounded }; });
    if (r.grounded) worst = Math.max(worst, Math.abs(r.y - r.g));
  }
  await S(() => window.rg.keys.delete('KeyW'));
  const end = await S(() => ({ y: window.rg.player.pos.y, z: window.rg.player.pos.z }));
  check(end.z < 0 && end.y - y0 > 0.15, `walked up the slope: z 4.4 -> ${end.z.toFixed(1)}, climbed ${(end.y - y0).toFixed(2)} m`);
  check(worst < 0.03, `feet on the ground all the way (worst gap ${(worst * 100).toFixed(1)} cm)`);
  // Into the grave: on its floor.
  await S(() => { const P = window.rg.player, L = window.rg.layout.PIT; P.pos.set(L.cx, 0.2, L.cz); P.vel.set(0, 0, 0); });
  await page.waitForTimeout(1200);
  const inPit = await S(() => window.rg.player.pos.y);
  check(Math.abs(inPit + 1.45) < 0.02, `standing in the grave puts you on its floor (${inPit.toFixed(2)} m)`);
  await browser.close(); server.close();
  console.log(failed ? 'NIGHT TERRAIN FAIL' : 'NIGHT TERRAIN PASS');
})().catch((e) => { console.log('NIGHT TERRAIN FAIL: ' + (e.stack || e)); process.exit(1); });
