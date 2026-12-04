// #97 check, headless: gyms/digwheel.html, the dig wheel gym.
//   - SPIN digs the empty grave while the wheel turns (spin time from the slider); a click while it spins nudges it;
//   - a dozen spins: the last-results list and the tally fill up; SPIN on a dug grave fills it in and spins again;
//   - dragging the Chaser weight to 0 takes it off the wheel and out of the tally, and Spin x100 never lands on it;
//   - Spin x100 adds 100 results at once; expected % follows the weights; Reset grave fills the grave in again.
// Frames are pumped by hand at 60 fps. Run: node tests/digwheel-gym.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm' };
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };
const si = process.argv.indexOf('--shots'), shots = si > 0 ? process.argv[si + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let q = [], t = 0, off = null;
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__pump = (n = 1) => { if (off === null) off = performance.now(); for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(off + t)); } };
  });
  await page.goto(`http://localhost:${server.address().port}/gyms/digwheel.html`);
  await page.waitForFunction(() => window.gym, null, { timeout: 40000, polling: 100 });
  const S = (fn, a) => page.evaluate(fn, a);
  await S(() => window.__pump(2));

  // One spin by clicking SPIN: the dirt comes out while it turns; it stops with the grave dug.
  await page.click('#b-spin');
  const one = await S(() => {
    const D = gym.dig, lv = []; let t = 0, last = 0;
    while (D.spinning && t < 20 * 60) { window.__pump(1); t++; if (D.state.level !== last) { lv.push(+(t / 60).toFixed(1)); last = D.state.level; } }
    return { secs: t / 60, lv, done: D.done, outcome: D.state.outcome, last: gym.last, status: document.getElementById('status').textContent };
  });
  check(one.done && Math.abs(one.secs - 7) < 0.2 && one.lv.length >= 6, `SPIN digs the grave in ${one.secs.toFixed(1)} s, the dirt dropping at ${one.lv.join(', ')} s`);
  check(one.last.length === 1 && one.last[0] === one.outcome, `it landed on ${one.outcome}, listed in the last results ("${one.status}")`);
  if (shots) await page.screenshot({ path: path.join(shots, '01-one-spin.png'), timeout: 180000 });

  // The spin-time slider and a nudge.
  await page.$eval('#spin', (el) => { el.value = '4'; el.dispatchEvent(new Event('input')); });
  const nud = await S(() => {
    gym.spin(); window.__pump(30); const left0 = gym.dig.state.wheel.left; const c = gym.spin(); const left1 = gym.dig.state.wheel.left;
    let t = 30; while (gym.dig.spinning && t < 20 * 60) { window.__pump(1); t++; }
    return { c, left0, left1, secs: t / 60, label: document.getElementById('v-spin').textContent };
  });
  check(nud.c === 'nudge' && nud.left1 < nud.left0 * 0.8 && nud.secs < 4, `spin time ${nud.label}; a click while it spins nudges it (${nud.left0.toFixed(1)} s left -> ${nud.left1.toFixed(1)} s, stopped at ${nud.secs.toFixed(1)} s)`);

  // A dozen spins in a row (SPIN on a dug grave fills it in first).
  const dozen = await S(() => {
    for (let i = 0; i < 10; i++) { gym.spin(); let t = 0; while (gym.dig.spinning && t < 20 * 60) { window.__pump(1); t++; } }
    const tot = Object.values(gym.tally).reduce((a, b) => a + b, 0);
    return { last: gym.last.length, tot, rows: document.querySelectorAll('#tally tbody tr[data-id]').length };
  });
  check(dozen.last === 12 && dozen.tot === 12 && dozen.rows === 6, `a dozen spins: ${dozen.last} in the last results, ${dozen.tot} in the tally, 6 outcomes listed`);
  if (shots) await page.screenshot({ path: path.join(shots, '02-a-dozen-spins.png'), timeout: 180000 });

  // Chaser weight to 0: off the wheel and out of the tally; Spin x100 never lands on it.
  await page.$eval('#w-chaser', (el) => { el.value = '0'; el.dispatchEvent(new Event('input')); });
  await S(() => window.__pump(2));
  await page.click('#b-100');
  const z = await S(() => {
    const rows = [...document.querySelectorAll('#tally tbody tr[data-id]')].map((r) => r.dataset.id);
    const exp = Object.fromEntries([...document.querySelectorAll('#tally tbody tr[data-id]')].map((r) => [r.dataset.id, parseFloat(r.children[3].textContent)]));
    const tot = Object.values(gym.tally).reduce((a, b) => a + b, 0);
    return { segs: gym.segments().map((g) => g.id), rows, tally: gym.tally, tot, exp, last: gym.last };
  });
  check(!z.segs.includes('chaser') && z.segs.length === 5, `Chaser weight 0: gone from the wheel (${z.segs.join(', ')})`);
  check(!z.rows.includes('chaser') && !z.tally.chaser && !z.last.includes('chaser'), 'and from the tally; Spin x100 never lands on it');
  check(z.tot === 100, `Spin x100 fills the tally at once (${z.tot}: ${Object.entries(z.tally).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  check(Math.abs(z.exp.body - 40 / 88 * 100) < 0.1, `expected % follows the weights (Body ${z.exp.body}% of 88)`);
  if (shots) await page.screenshot({ path: path.join(shots, '03-chaser-at-zero-after-x100.png'), timeout: 180000 });

  // Reset grave.
  const r = await S(() => { gym.resetGrave(); window.__pump(2); return { p: gym.dig.state.progress, lid: gym.dig.state.lidOn, out: gym.dig.state.outcome }; });
  check(r.p === 0 && r.lid && r.out === null, 'Reset grave fills the grave in again, lid on, ready to spin');
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await browser.close(); server.close();
  console.log(fails ? `DIGWHEEL GYM FAIL (${fails})` : 'DIGWHEEL GYM PASS');
  process.exit(fails ? 1 : 0);
});
