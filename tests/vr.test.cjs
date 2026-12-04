// Director's answer on #105: the night plot and its WebXR "Enter VR" live in the browser game, one build with Play.
//   - Play's start screen links to the look-dev night plot (?night), and the night plot links back
//   - the night plot has an Enter VR button; with no headset (this headless browser) it says so on the
//     button and in a message, and the flat plot still walks
//   - a browser that reports a VR headset gets a ready "Enter VR" button
//   - ?vrsim (stereo mirror, no headset): both eyes drawn, the wrist readout shows fps/ms, the left stick
//     walks where the head looks, and the right stick's snap turn is 30 degrees
// Run: node tests/vr.test.cjs [--out <dir>]   (--out saves the screenshots)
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
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function open(q, { xr } = {}) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    if (xr) await page.addInitScript(() => { Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => { throw new Error('test stub'); } } }); });
    await page.goto(base + '/index.html' + q);
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready', null, { timeout: 40000 });
    page.errors = errors;
    return page;
  }
  const shot = (page, name, hideBoot = true) => out && page.evaluate((h) => { if (h) document.getElementById('boot').hidden = true; }, hideBoot).then(() => sleep(800)).then(() => page.screenshot({ path: path.join(out, name) }));

  // Play -> night plot link, and back.
  let p = await open('');
  const link = await p.$eval('#boot a.scene', (a) => a.getAttribute('href')).catch(() => null);
  check(link === './index.html?night', `Play's start screen links to the night plot (${link})`);
  check(!(await p.$('#entervr')), 'Play itself has no Enter VR button (it belongs to the night plot)');
  await shot(p, 'play-start-screen-night-plot-link.png', false);
  await p.close();

  p = await open('?night');
  const back = await p.$eval('#boot a.scene', (a) => a.getAttribute('href')).catch(() => null);
  check(back === './index.html', `the night plot links back to Play (${back})`);
  check(await p.$eval('#boot .card', (c) => c.textContent.includes('Look-dev: night plot')), 'the start card names the night plot');
  await sleep(1500);
  const btn = await p.$eval('#entervr', (b) => ({ text: b.textContent, state: b.dataset.state }));
  const msg = await p.$eval('#vrmsg', (m) => m.textContent);
  check(btn.state === 'none' && /no headset/i.test(btn.text), `no headset: the button says so ("${btn.text}")`);
  check(/flat plot/.test(msg), `no headset: a clear message ("${msg.slice(0, 70)}…")`);
  await p.evaluate(() => { document.getElementById('boot').hidden = true; });
  const z0 = await p.evaluate(() => window.rg.player.pos.z);
  await p.evaluate(() => { window.rg.player.yaw = 0; window.rg.keys.add('KeyW'); });
  await sleep(700);
  await p.evaluate(() => window.rg.keys.delete('KeyW'));
  const z1 = await p.evaluate(() => window.rg.player.pos.z);
  check(z1 < z0 - 0.5, `the flat plot still walks without a headset (${(z0 - z1).toFixed(2)} m)`);
  await p.evaluate(() => window.rg.goStill(1));
  await shot(p, 'night-plot-no-headset-message.png');
  check(p.errors.length === 0, `no page errors (${p.errors.join('; ')})`);
  await p.close();

  p = await open('?night', { xr: true });
  await sleep(800);
  const ready = await p.$eval('#entervr', (b) => ({ text: b.textContent, state: b.dataset.state }));
  check(ready.state === 'ready' && ready.text === 'Enter VR', `a browser with a headset gets "Enter VR" (${ready.text})`);
  await p.close();

  // Stereo sim: wrist readout, head-relative stick walk, snap turn.
  p = await open('?night&vrsim&still=1');
  await p.evaluate(() => { document.getElementById('boot').hidden = true; });
  await sleep(1500);
  const sim = await p.evaluate(() => ({ status: window.rg.vr.status, ms: window.rg.vr.ms, wrist: !!window.rg.vr.wrist.parent && window.rg.vr.wrist.parent.visible }));
  check(sim.status === 'sim' && sim.ms > 0 && sim.wrist, `vrsim: wrist readout up with a frame time (${sim.ms.toFixed(1)} ms)`);
  const walk = await p.evaluate(async () => {
    const pl = window.rg.player; pl.yaw = Math.PI / 2; // looking -X
    const x0 = pl.pos.x, z0 = pl.pos.z; pl.stick = { f: 1, r: 0 };
    // Walk until it has gone 0.5 m (up to 6 s): a slow software-rendered frame rate clamps each step, so a fixed 600 ms
    // can cover only a few centimetres on CI. The check is the direction, not the speed.
    for (let t = 0; t < 6000 && Math.hypot(pl.pos.x - x0, pl.pos.z - z0) < 0.5; t += 100) await new Promise((r) => setTimeout(r, 100));
    pl.stick = null;
    return { dx: pl.pos.x - x0, dz: pl.pos.z - z0 };
  });
  check(walk.dx < -0.4 && Math.abs(walk.dz) < Math.abs(walk.dx) * 0.2, `stick forward walks where the head looks (dx ${walk.dx.toFixed(2)}, dz ${walk.dz.toFixed(2)})`);
  const turn = await p.evaluate(() => { const v = window.rg.vr, t0 = v.turn; v.snapTurn(-1); return (t0 - v.turn) * 180 / Math.PI; });
  check(Math.abs(turn - 30) < 0.01, `snap turn is 30 degrees (${turn.toFixed(1)})`);
  await p.evaluate(() => window.rg.goStill(1));
  await shot(p, 'vrsim-stereo-mirror-still-1.png');
  await p.evaluate(() => window.rg.goStill(3));
  await shot(p, 'vrsim-stereo-mirror-still-3-lantern.png');
  check(p.errors.length === 0, `no page errors (${p.errors.join('; ')})`);
  await p.close();

  await browser.close(); server.close();
  console.log(process.exitCode ? 'VR FAIL' : 'VR PASS');
})();
