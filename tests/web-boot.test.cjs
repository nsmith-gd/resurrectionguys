// Boot check of index.html, the build Ballast's Play button opens:
//   1. normal: "Loading…" then the "Click to start" overlay with the controls; clicking it hides the
//      overlay and holding W walks the player; the version label shows; no page errors;
//   2. a vendor file missing from the build (three.js 404) -> error panel names the file;
//   3. the physics module failing (Rapier serves garbage) -> error panel, not a blank canvas;
//   4. opened from disk (file://) -> error panel says how to open it.
// Run: node tests/web-boot.test.cjs [--dir <folder with index.html>] [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ROOT = path.resolve(arg('--dir') || path.join(__dirname, '..'));
const shots = arg('--shots');
if (shots) fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const serve = (breakFile) => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    if (breakFile && rel.endsWith(breakFile.name)) {
      if (breakFile.mode === '404') { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': 'text/javascript' }); rsp.end('export default { init() { return Promise.reject(new Error("WebAssembly.instantiate(): wasm blocked")); } };'); return;
    }
    const f = path.join(ROOT, rel);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});

let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const open = async (url) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    // What the overlay said when the page was first parsed (the game may finish loading before the test looks).
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { window.__firstBoot = document.getElementById('boot')?.innerText || ''; }));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    return { page, errors };
  };
  const bootText = (page) => page.$eval('#boot', (b) => (b.hidden ? '' : b.innerText));

  // 1. normal boot
  {
    const server = await serve(null);
    const { page, errors } = await open(`http://localhost:${server.address().port}/index.html`);
    const first = await page.evaluate(() => window.__firstBoot);
    check(/Loading/.test(first), `shows a loading line first ("${first.replace(/\s+/g, ' ').trim()}")`);
    const t0 = Date.now();
    await page.waitForFunction(() => window.RGBoot.state !== 'loading', null, { timeout: 40000 }).catch(() => {});
    const secs = (Date.now() - t0) / 1000;
    const txt = await bootText(page);
    check(/[Cc]lick to start/.test(txt) && /W A S D/.test(txt) && /Mouse/.test(txt), `"Click to start" overlay with the controls after ${secs.toFixed(1)} s`);
    if (shots) await page.screenshot({ path: path.join(shots, 'start_overlay.png') });
    const ver = await page.$eval('#version', (e) => e.textContent);
    check(ver.length > 0, `version label in the corner ("${ver}")`);
    await page.click('#boot');
    check(await page.$eval('#boot', (b) => b.hidden), 'clicking the overlay starts the game (overlay gone)');
    const p0 = await page.evaluate(() => window.rg.player.pos.toArray());
    await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
    const p1 = await page.evaluate(() => window.rg.player.pos.toArray());
    const moved = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
    check(moved > 0.5, `W walks the player (${moved.toFixed(2)} m)`);
    if (shots) await page.screenshot({ path: path.join(shots, 'playing.png') });
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close(); server.close();
  }
  // 2. missing vendor file, 3. physics module failing
  for (const [name, mode, want] of [['three.module.min.js', '404', /missing|failed to load/i], ['rapier.es.js', 'bad', /wasm blocked|failed/i]]) {
    const server = await serve({ name, mode });
    const { page } = await open(`http://localhost:${server.address().port}/index.html`);
    await page.waitForFunction(() => window.RGBoot.state === 'error', null, { timeout: 20000 }).catch(() => {});
    const txt = await bootText(page);
    check(/could not start/.test(txt) && want.test(txt) && (mode !== '404' || txt.includes(name)),
      `${name} ${mode === '404' ? 'missing' : 'failing'}: error shown on screen ("${txt.replace(/\s+/g, ' ').slice(0, 140)}...")`);
    if (shots) await page.screenshot({ path: path.join(shots, `error_${mode === '404' ? 'missing_three' : 'physics_failed'}.png`) });
    await page.close(); server.close();
  }
  // 4. file://
  {
    const { page } = await open('file://' + path.join(ROOT, 'index.html'));
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'error', null, { timeout: 10000 }).catch(() => {});
    const txt = await bootText(page);
    check(/file:\/\//.test(txt), 'opened from disk: error panel explains how to open it');
    await page.close();
  }
  await browser.close();
  console.log(fails ? `WEB BOOT FAIL (${fails})` : 'WEB BOOT PASS');
  process.exit(fails ? 1 : 0);
})();
