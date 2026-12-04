// #98 director check, headless, in index.html?wheel=chaser: dig, pry, the chaser climbs out and comes for you;
// turn and swing (right-click). It flies back ~3 m, slumps for 3 s and gets back up; a 1 s cooldown between
// swings; a swing at thin air does nothing; three hits send it back into the soil (chaser:gone).
// Run: node tests/shovel.test.cjs [--out <dir>]   (--out saves screenshots and a video)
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
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, ...(out ? { recordVideo: { dir: out, size: { width: 960, height: 540 } } } : {}) });
  page.on('pageerror', (e) => check(false, 'page error ' + e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html?wheel=chaser&dig=fast&nowatch`);
  await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg && window.rg.threats, null, { timeout: 40000 });
  await page.click('#boot');
  await sleep(500);
  await page.evaluate(() => document.exitPointerLock());
  const S = (fn, arg) => page.evaluate(fn, arg);
  await S(() => { const st = document.createElement('style'); st.textContent = '#boot{display:none!important}'; if (location.search.includes('shots')) document.head.append(st); });
  const shot = async (n) => { if (!out) return; await S(() => { document.getElementById('boot').style.visibility = 'hidden'; }); await page.screenshot({ path: path.join(out, n) }); await S(() => { document.getElementById('boot').style.visibility = ''; }); };
  const ch = () => S(() => window.rg.threats.state.chaser);
  const G = await S(() => window.rg.layout.GRAVE);
  const place = (x, z, tx, tz) => S(([x, z, tx, tz]) => {
    const P = window.rg.player; P.pos.set(x, window.rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.mantle = null;
    P.yaw = Math.atan2(-(tx - x), -(tz - z)); P.pitch = -0.15;
  }, [x, z, tx, tz]);
  // This test is about the shovel, not the chase: slow the chaser to a trot so test timing can't let it catch us
  // between steps (since #99 it hunts at just under your sprint).
  await S(() => { window.rg.threats.STAND_IN.chaserSpeed = 3; });
  const gone = [];
  await S(() => { window.__gone = 0; });

  check(await S(() => document.getElementById('swingprompt').hidden), 'no swing prompt while nothing is up');
  // dig and pry the marked grave
  await place(G.cx, G.cz + 1.3, G.cx, G.cz);
  await S(() => window.rg.dig.setHeld('test', true));
  await page.waitForFunction(() => window.rg.dig.done, null, { timeout: 30000 });
  await S(() => { window.rg.dig.setHeld('test', false); window.rg.dig.setPry('test', true); });
  await page.waitForFunction(() => !window.rg.dig.state.lidOn, null, { timeout: 15000 });
  await S(() => window.rg.dig.setPry('test', false));
  // back off into the open (no headstone between us, #99); it climbs out and comes for us
  await place(G.cx + 2, G.cz + 7, G.cx, G.cz);
  await page.waitForFunction(() => { const c = window.rg.threats.state.chaser; return c && c.age > 2; }, null, { timeout: 10000 });
  check(!(await S(() => document.getElementById('swingprompt').hidden)), 'the prompt "Right-click: swing shovel" shows while it is up');
  const face = () => S(() => { const c = window.rg.threats.state.chaser, P = window.rg.player; P.yaw = Math.atan2(-(c.x - P.pos.x), -(c.z - P.pos.z)); });
  // a swing at thin air (facing away, while it's still a way off) does nothing
  await S(() => { window.rg.player.yaw += Math.PI; });
  const miss = await S(() => window.rg.threats.swing(window.rg.player));
  check(miss && !miss.hit, 'a swing facing away from it misses');
  await sleep(1050);
  // wait until it is ~1.6 m away
  await page.waitForFunction(() => { const c = window.rg.threats.state.chaser, P = window.rg.player.pos; return c && Math.hypot(c.x - P.x, c.z - P.z) < 1.7; }, null, { timeout: 10000 });

  for (let n = 1; n <= 3; n++) {
    await face();
    const before = await ch();
    const pb = await S(() => ({ x: window.rg.player.pos.x, z: window.rg.player.pos.z }));
    // the real input: right mouse button on the canvas (pointer lock is off headless, so call what it calls)
    await S(() => window.rg.swingShovel());
    const r = await S(() => window.rg.swinging);
    check(r, `swing ${n}: the shovel swings across the view`);
    await sleep(120); await shot(`${n}a_swing.png`);
    if (n < 3) {
      const again = await S(() => window.rg.threats.swing(window.rg.player));
      check(again === null, `swing ${n}: a second swing straight away is on cooldown`);
      await sleep(400);
      const c = await ch();
      const d0 = Math.hypot(before.x - pb.x, before.z - pb.z), d1 = Math.hypot(c.x - pb.x, c.z - pb.z);
      check(c.hits === n && c.stunned, `hit ${n}: counted and stunned (hits ${c.hits})`);
      check(d1 - d0 > 2.5 && d1 - d0 < 3.5, `hit ${n}: knocked back about 3 m (${d0.toFixed(1)} -> ${d1.toFixed(1)} m)`);
      await shot(`${n}b_slumped.png`);
      await sleep(2000);
      const c2 = await ch();
      check(Math.hypot(c2.x - c.x, c2.z - c.z) < 0.05 && c2.stunned, `hit ${n}: it lies there while stunned`);
      await page.waitForFunction(() => { const c = window.rg.threats.state.chaser; return c && !c.stunned; }, null, { timeout: 3000 });
      const t0 = await ch(); await sleep(500); const t1 = await ch();
      check(Math.hypot(t1.x - t0.x, t1.z - t0.z) > 0.8, `hit ${n}: after 3 s it gets back up and comes again`);
      await page.waitForFunction(() => { const c = window.rg.threats.state.chaser, P = window.rg.player.pos; return c && Math.hypot(c.x - P.x, c.z - P.z) < 1.7; }, null, { timeout: 10000 });
    } else {
      const c = await ch();
      check(c && c.sinking, 'hit 3: it keels over and sinks into the soil');
      await shot('3b_banished.png');
      await sleep(1600);
      check(!(await ch()), 'three hits: it is gone for good (chaser:gone)');
      check(await S(() => document.getElementById('swingprompt').hidden), 'the prompt goes away with it');
      check(!(await S(() => window.rg.player.downed)), 'and we were never caught');
    }
  }
  await page.close(); await browser.close(); server.close();
  if (out) for (const f of fs.readdirSync(out)) if (f.endsWith('.webm') && !f.startsWith('shovel')) fs.renameSync(path.join(out, f), path.join(out, 'shovel-fight.webm'));
  console.log(process.exitCode ? 'FAIL' : 'PASS');
})();
