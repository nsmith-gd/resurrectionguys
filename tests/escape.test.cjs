// #99 director check, headless, in index.html?wheel=chaser: two ways to get away without fighting.
//   - the chaser hunts at a little under your sprint: sprinting away, the gap grows, but slowly
//   - line of sight: hide behind a headstone; 4 s unseen and it loses you ('?' over it), goes to where it last saw
//     you, wanders 5 s, then sinks back (chaser:gone)
//   - safe light: a 4 m ring of lantern light round the wagon; it stops at the edge, never comes in, gives up after 6 s
// Run: node tests/escape.test.cjs [--out <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
const check = (ok, m) => { console.log((ok ? '  ok   ' : '  FAIL ') + m); if (!ok) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : null;
  if (out) fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html?wheel=chaser&dig=fast&nowatch`);
  await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg && window.rg.threats, null, { timeout: 40000 });
  await page.click('#boot');
  await sleep(500);
  await page.evaluate(() => document.exitPointerLock());
  const S = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (n) => { if (!out) return; await S(() => { document.getElementById('boot').style.visibility = 'hidden'; }); await page.screenshot({ path: path.join(out, n) }); await S(() => { document.getElementById('boot').style.visibility = ''; }); };
  const ch = () => S(() => window.rg.threats.state.chaser);
  const G = await S(() => window.rg.layout.GRAVE);
  const place = (x, z, tx, tz) => S(([x, z, tx, tz]) => {
    const P = window.rg.player; P.pos.set(x, window.rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.mantle = null;
    P.yaw = Math.atan2(-(tx - x), -(tz - z)); P.pitch = -0.2;
  }, [x, z, tx, tz]);
  const putChaser = (x, z) => S(([x, z]) => { const c = window.rg.threats._debug.st.chaser; c.x = x; c.z = z; }, [x, z]);
  const T = await S(() => ({ chaser: window.rg.threats.STAND_IN.chaserSpeed, sprint: window.rg.MOVE.sprint, light: window.rg.threats.safeLight, R: window.rg.threats.STAND_IN.lightRadius }));

  // ---- dig, pry, it climbs out ----
  await place(G.cx, G.cz + 1.3, G.cx, G.cz);
  await S(() => window.rg.dig.setHeld('test', true));
  await page.waitForFunction(() => window.rg.dig.done, null, { timeout: 30000 });
  await S(() => { window.rg.dig.setHeld('test', false); window.rg.dig.setPry('test', true); });
  await page.waitForFunction(() => !window.rg.dig.state.lidOn, null, { timeout: 15000 });
  await S(() => window.rg.dig.setPry('test', false));
  await place(G.cx - 1, G.cz + 8, G.cx, G.cz);
  await page.waitForFunction(() => { const c = window.rg.threats.state.chaser; return c && c.age > 1.6; }, null, { timeout: 10000 });

  // ---- 1. speed: just under your sprint ----
  check(T.chaser < T.sprint && T.chaser > T.sprint - 1, `it hunts at ${T.chaser} m/s, a little under your ${T.sprint} m/s sprint`);
  {
    // Run east along the open strip between the graves and the gate, the chaser 6 m behind you.
    const z = G.cz + 5;
    await place(-11, z, 13, z);
    await putChaser(-14, z);
    await S(() => { window.rg.keys.add('KeyW'); window.rg.keys.add('ShiftLeft'); });
    await sleep(500);
    const a0 = await S(() => ({ p: window.rg.player.pos.x, c: window.rg.threats.state.chaser.x }));
    await sleep(1500);
    const a1 = await S(() => ({ p: window.rg.player.pos.x, c: window.rg.threats.state.chaser.x }));
    await S(() => { window.rg.keys.clear(); });
    const g0 = a0.p - a0.c, g1 = a1.p - a1.c;
    check(g1 > g0 && g1 - g0 < 2.0, `sprinting away the gap grows, but only just (${g0.toFixed(1)} -> ${g1.toFixed(1)} m in 1.5 s)`);
    check(!(await S(() => window.rg.player.downed)), 'and it doesn\'t catch you');
  }

  // ---- 2. line of sight: hide behind a headstone ----
  // A headstone (1 m slab) in the open: the player tucks in behind it, the chaser stands 5 m off on the other side.
  const hs = await S(() => { // the headstone of the closed grave at (5, row 1)
    const [gx, gz] = window.rg.layout.GRAVES.find(([x]) => x === 5);
    return window.rg.blockers.find((b) => !b.hidden && b.top >= 0.9 && b.top < 1.5 && Math.hypot((b.x0 + b.x1) / 2 - gx, (b.z0 + b.z1) / 2 - gz) < 1.6);
  });
  check(!!hs, 'found a headstone to hide behind');
  const hx = (hs.x0 + hs.x1) / 2, hz = (hs.z0 + hs.z1) / 2;
  await S(() => { window.rg.threats.STAND_IN.chaserSpeed = 0; window.rg.threats.STAND_IN.creepSpeed = 0; }); // hold it still while we set the scene
  await putChaser(hx + 5, hz);
  await place(hx - 0.55, hz, hx + 5, hz);
  await S(([x, z]) => { window.rg.threats._debug.st.chaser.lastSeen = { x, z }; }, [hx - 0.55, hz]); // it saw you duck in
  await sleep(200);
  let c = await ch();
  check(c && !c.sees, 'behind the headstone it can\'t see you');
  await sleep(2500);
  c = await ch();
  check(c.mode === 'hunt' && !c.questionMark, `2.5 s unseen: still hunting (${c.unseen.toFixed(1)} s unseen)`);
  await S(([sp]) => { window.rg.threats.STAND_IN.chaserSpeed = sp; window.rg.threats.STAND_IN.creepSpeed = 0.8; }, [T.chaser]);
  await page.waitForFunction(() => { const c = window.rg.threats.state.chaser; return c.mode === 'search' && c.questionMark; }, null, { timeout: 4000 });
  c = await ch();
  check(c.questionMark, `4 s unseen: it loses you and a '?' shows over it (${c.unseen.toFixed(1)} s)`);
  await S(() => window.rg.setCam('ots'));
  await place(hx - 6, hz + 0.6, hx + 3, hz); // out past the wander circle (lastSeen + 3.5 m + catch reach)
  await S(() => { window.rg.threats.STAND_IN.reacquire = 0; }); // keep still behind the stone; it must not stumble onto us for this check
  await sleep(300);
  const lost = await S(() => window.rg.threats._debug.st.chaser.lastSeen);
  await page.waitForFunction(() => { const c = window.rg.threats._debug.st.chaser; return c && c.search && c.search.phase === 'wander'; }, null, { timeout: 6000 });
  c = await ch();
  check(Math.hypot(c.x - lost.x, c.z - lost.z) < 0.6, `it walks to where it last saw you (${lost.x.toFixed(1)}, ${lost.z.toFixed(1)}) and starts wandering`);
  await shot('1_lost_you_question_mark.png'); // searching where it lost you, the 'It lost you...' flash gone
  const t0 = Date.now();
  await page.waitForFunction(() => { const c = window.rg.threats.state.chaser; return !c || c.sinking; }, null, { timeout: 8000 });
  const waited = (Date.now() - t0) / 1000;
  check(waited > 4 && waited < 6.5, `it wanders about 5 s (${waited.toFixed(1)} s), then sinks back`);
  await sleep(1500);
  check(!(await ch()), 'gone (chaser:gone)');
  check(!(await S(() => window.rg.player.downed)), 'and you were never caught');
  await S(() => { window.rg.threats.STAND_IN.reacquire = 3; window.rg.setCam('fp'); });

  // ---- 3. the safe light at the wagon ----
  check(!!T.light, 'there is a ring of light round the wagon');
  const ring = await S(() => { const g = window.rg.threats._debug.st.lightMesh; return g && g.visible && g.children.length; });
  check(!!ring, 'drawn on the ground');
  // stand inside the ring (beside the wagon), the chaser comes out of the soil 9 m off in the open
  const L = T.light;
  await place(L.x - 2.2, L.z - 1.5, L.x - 2.2, L.z - 11);
  await S(() => { window.rg.threats._debug.spawnChaser(); window.rg.threats._debug.st.chaser.born -= 2; });
  await putChaser(L.x - 2.2, L.z - 11);
  let closest = 99, caught = false;
  const tl0 = Date.now();
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const s = await S(([lx, lz]) => { const c = window.rg.threats.state.chaser; return c ? { r: Math.hypot(c.x - lx, c.z - lz), sinking: c.sinking, edge: c.edgeFor } : null; }, [L.x, L.z]);
    if (await S(() => window.rg.player.downed)) caught = true;
    if (!s || s.sinking) break;
    closest = Math.min(closest, s.r);
    if (i === 8) { await S(() => window.rg.setCam('ots')); await sleep(100); await shot('2_stopped_at_the_light.png'); await S(() => window.rg.setCam('fp')); }
  }
  const gaveUp = (Date.now() - tl0) / 1000;
  check(closest >= T.R, `it stops at the edge of the light: never closer than ${closest.toFixed(2)} m to the wagon (ring ${T.R} m)`);
  check(!caught, 'it never reaches you inside the light');
  check(gaveUp > 6 && gaveUp < 9.5, `it gives up after ~6 s at the edge and sinks back (${gaveUp.toFixed(1)} s from spawn)`);
  await sleep(1500);
  check(!(await ch()), 'gone');
  await browser.close(); server.close();
  console.log(process.exitCode ? 'FAIL' : 'ESCAPE PASS');
})();
