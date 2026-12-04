#!/usr/bin/env node
// Build smoke check: run this before you mark any task done.
//
//   node tools/smoke.cjs            build the browser game into builds/ and load it headless
//   node tools/smoke.cjs --full     same, but run the whole package build first (Godot zip too, slow)
//   node tools/smoke.cjs --no-build check what's already in builds/ (e.g. after Ballast's build.cmd)
//
// 1. Build: ./build.sh Web (build.cmd Web on Windows), the same copy step Ballast's build.cmd runs.
// 2. Load builds/index.html in headless Chromium, as Ballast's Play button does, and require:
//    the start overlay reaches "Click to start" (not the "could not start" error panel), no uncaught
//    page errors, no missing files (HTTP 404), clicking starts the game, and the scene draws.
//    The same for index.html?night and index.html?dig=fast.
// Prints SMOKE PASS, or SMOKE FAIL with every reason, and exits non-zero on failure.
// Needs Node and Playwright's Chromium (preinstalled in agent sessions; elsewhere:
//   npm install --no-save playwright@1.49.1 && npx playwright install chromium).
const { spawnSync } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUILDS = path.join(ROOT, 'builds');
const args = process.argv.slice(2);
const full = args.includes('--full'), noBuild = args.includes('--no-build');
const shotDir = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
const problems = [];
const say = (s) => console.log(s);
const done = () => {
  if (problems.length) { say('\nSMOKE FAIL'); for (const p of problems) say('  - ' + p); process.exit(1); }
  say('\nSMOKE PASS: the build loads, starts and draws'); process.exit(0);
};

// ---- 1. build ----
if (!noBuild) {
  const win = process.platform === 'win32';
  const config = full ? 'Development' : 'Web';
  say(`== building (${win ? 'build.cmd' : './build.sh'} ${config})`);
  // Start from an empty browser build, so files left over from an older build can't hide a missing one.
  for (const f of ['index.html', 'build-info.js', 'web', 'assets', 'gyms']) fs.rmSync(path.join(BUILDS, f), { recursive: true, force: true });
  const r = win
    ? spawnSync('cmd', ['/c', 'build.cmd', config], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, CI: '1' } })
    : spawnSync('bash', ['build.sh', config], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) { problems.push(`the build failed (exit ${r.status}); see the BUILD FAILED lines above`); done(); }
}
if (!fs.existsSync(path.join(BUILDS, 'index.html'))) { problems.push('builds/index.html is missing: the build did not produce the game'); done(); }

// ---- 2. load it headless ----
let chromium;
try { ({ chromium } = require('playwright')); } catch {
  try { ({ chromium } = require(path.join(spawnSync('npm', ['root', '-g'], { encoding: 'utf8', shell: true }).stdout.trim(), 'playwright'))); } catch {
    problems.push('Playwright is not installed: npm install --no-save playwright@1.49.1 && npx playwright install chromium'); done();
  }
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.css': 'text/css' };
const missing = new Set();
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(BUILDS, rel === '/' ? 'index.html' : rel);
  if (!f.startsWith(BUILDS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { missing.add(rel); res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  let browser;
  try { browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] }); }
  catch (e) { problems.push('could not start headless Chromium: ' + e.message.split('\n')[0]); server.close(); done(); }
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  for (const q of ['', '?night', '?dig=fast']) {
    const name = `index.html${q}`;
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    missing.clear();
    const t0 = Date.now();
    try { await page.goto(`${base}/index.html${q}`, { timeout: 30000 }); } catch (e) { problems.push(`${name}: page did not load (${e.message.split('\n')[0]})`); await page.close(); continue; }
    // The boot overlay (index.html) reports 'ready' or 'error' (it has its own 40 s load timeout).
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state !== 'loading', null, { timeout: 45000, polling: 100 }).catch(() => {});
    const boot = await page.evaluate(() => ({ state: window.RGBoot?.state ?? 'no boot script', text: document.getElementById('boot')?.innerText ?? '' }));
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (boot.state !== 'ready') {
      problems.push(`${name}: did not reach "Click to start" (state ${boot.state}): ${boot.text.replace(/\s+/g, ' ').slice(0, 300)}`);
    } else {
      await page.click('#boot').catch(() => {});
      await page.waitForTimeout(800);
      const live = await page.evaluate(() => {
        const c = document.querySelector('canvas'), gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
        // Sample a grid over the whole frame: a drawn scene has more than one colour (a dead canvas is one flat clear colour).
        const colours = new Set();
        if (gl) {
          const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(4);
          for (let i = 1; i < 32; i++) for (let j = 1; j < 18; j++) { gl.readPixels(Math.floor(W * i / 32), Math.floor(H * j / 18), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); colours.add(px.join(',')); }
        }
        return { overlayGone: document.getElementById('boot')?.hidden === true, scene: !!window.rg, colours: colours.size };
      });
      if (!live.overlayGone) problems.push(`${name}: clicking "Click to start" did not start the game`);
      if (!live.scene) problems.push(`${name}: the scene never set up (window.rg missing)`);
      if (live.colours < 2) problems.push(`${name}: the screen is one flat colour (nothing drawn)`);
      say(`  ${name}: ready in ${secs} s, started, drawing`);
    }
    if (errors.length) problems.push(`${name}: page errors: ${errors.slice(0, 5).join(' | ')}`);
    const gone = [...missing].filter((m) => !/favicon\.ico$/.test(m));
    if (gone.length) problems.push(`${name}: files missing from builds/ (HTTP 404): ${gone.join(', ')}`);
    if (shotDir) await page.screenshot({ path: path.join(shotDir, `smoke${q.replace(/[?=&]/g, '_') || '_default'}.png`) });
    await page.close();
  }
  await browser.close(); server.close();
  done();
});
