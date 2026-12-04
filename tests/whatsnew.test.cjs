// "What's new this build" panel (#85) on index.html:
//   - shows on the start screen before the first click, every line carries a ticket number;
//   - hides when play starts, and shows again on the Esc pause screen.
// Run: node tests/whatsnew.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const si = process.argv.indexOf('--shots'), shots = si > 0 ? process.argv[si + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' };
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: shots ? 2 : 1 });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/index.html?mute`);
  // Before the game has even loaded, the panel is already up.
  const early = await page.evaluate(() => { const w = document.getElementById('whatsnew'); return { shown: !!w && w.offsetHeight > 0, n: w ? w.querySelectorAll('li').length : 0 }; });
  check(early.shown && early.n > 0, `panel is on screen while loading (${early.n} lines)`);
  await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready', null, { timeout: 40000, polling: 100 });
  const s = await page.evaluate(() => {
    const w = document.getElementById('whatsnew'), lis = [...w.querySelectorAll('li')];
    return { shown: !document.getElementById('boot').hidden && w.offsetHeight > 0, lines: lis.map((l) => l.textContent), list: window.RG_WHATSNEW.length };
  });
  check(s.shown, 'start screen shows the "What\'s new this build" panel before the first click');
  check(s.lines.length === s.list && s.lines.length > 0, `one line per listed change (${s.lines.length})`);
  check(s.lines.every((t) => /^#\d+/.test(t)), `every line starts with a ticket number (${s.lines.map((t) => t.slice(0, 4)).join(' ')})`);
  if (shots) await page.screenshot({ path: path.join(shots, 't85-start-screen.png') });
  // Play: click the start screen.
  await page.click('#boot .card');
  const playing = await page.evaluate(() => document.getElementById('boot').hidden);
  check(playing, 'clicking starts play and hides the panel');
  // Esc in play releases the mouse; the game's pointer-lock-change handler brings up the pause screen.
  await page.waitForTimeout(500);
  const locked = await page.evaluate(() => !!document.pointerLockElement);
  if (locked) { await page.keyboard.press('Escape'); await page.evaluate(() => document.exitPointerLock()); await page.waitForTimeout(500); }
  else await page.evaluate(() => document.dispatchEvent(new Event('pointerlockchange')));
  const paused = await page.evaluate(() => ({ boot: !document.getElementById('boot').hidden, go: document.querySelector('#boot .go').textContent, w: document.getElementById('whatsnew').offsetHeight > 0 }));
  check(paused.boot && /Paused/.test(paused.go) && paused.w, `Esc pause screen shows the panel again ("${paused.go}")`);
  if (shots) await page.screenshot({ path: path.join(shots, 't85-esc-pause.png') });
  check(errors.length === 0, `no page errors (${errors.join('; ')})`);
  await browser.close(); server.close();
  console.log(fails ? `WHATSNEW FAIL (${fails})` : 'WHATSNEW PASS');
  process.exit(fails ? 1 : 0);
});
