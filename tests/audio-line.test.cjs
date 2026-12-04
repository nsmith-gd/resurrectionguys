// #92 check, headless, in the churchyard (index.html): the audio state is impossible to miss.
//   1. the boot card says "Sound on: click to start"; after the click the HUD's audio line reads
//      "Audio: running · N/N files loaded" (not red); the "Audio debug (M)" button opens the who's-winning table
//      with the wind/owl bed playing; M closes it again
//   2. ?audiodebug opens the table on load
//   3. a sound file that fails (served as 404): the line turns red and names it, and its cue plays a stand-in,
//      tagged "stand-in" in the table, never silence
//   4. the browser holding the sound back (context suspended): the line turns red and says so
// Saves screenshots with --out <dir>.
// Run: node tests/audio-line.test.cjs [--out <dir>]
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
let failed = false;
const check = (ok, m) => { console.log((ok ? '  ok   ' : '  FAIL ') + m); if (!ok) { failed = true; process.exitCode = 1; } };

(async () => {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : null;
  if (out) fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const shot = async (page, n) => { if (out) await page.screenshot({ path: path.join(out, n) }); };

  async function open(q, { block } = {}) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => check(false, 'page error ' + e.message));
    if (block) await page.route('**/' + block, (r) => r.fulfill({ status: 404, body: '' }));
    await page.goto(base + '/index.html' + q);
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg && window.rg.nightMix, null, { timeout: 40000 });
    return page;
  }
  const line = (page) => page.evaluate(() => { const e = document.getElementById('audioline'); return { text: e.textContent, bad: e.classList.contains('bad'), shown: !e.hidden }; });
  const waitLine = (page, re) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById('audioline').textContent), re.source, { timeout: 20000 });

  // 1. Plain index.html.
  let page = await open('');
  const card = await page.evaluate(() => document.getElementById('boot').textContent);
  check(/Sound on: click to start/.test(card), 'boot card: "Sound on: click to start"');
  let L = await line(page);
  check(L.shown && /click to start/.test(L.text), `before the click the line says so: "${L.text}"`);
  const btn = await page.evaluate(() => { const b = document.getElementById('audiodebug'); return { shown: !b.hidden, text: b.textContent }; });
  check(btn.shown && btn.text === 'Audio debug (M)', `on-screen toggle: "${btn.text}"`);
  await shot(page, '1_boot_card.png');
  await page.click('#boot');
  await waitLine(page, /files loaded/);
  L = await line(page);
  const total = await page.evaluate(async () => (await import('./web/game/nightMix.js')).FILE_COUNT);
  check(new RegExp(`^Audio: running · ${total}/${total} files loaded$`).test(L.text) && !L.bad, `after the click: "${L.text}" (not red)`);
  // In play the mouse is locked to the view (M is the key); Esc frees it and the button is clickable over the pause card.
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForTimeout(200);
  await page.click('#audiodebug');
  await page.waitForTimeout(400);
  const tbl = await page.evaluate(() => ({ shown: !document.getElementById('mixer').hidden, txt: document.getElementById('mixer').textContent, rows: window.rg.nightMix.rows().map((r) => r.id) }));
  check(tbl.shown, 'the button opens the who\'s-winning table');
  check(tbl.rows.includes('bed') && /wind \+ owls/.test(tbl.txt), `the wind/owl bed shows as playing (rows: ${tbl.rows.join(', ')})`);
  await shot(page, '2_running_debug_open.png');
  await page.keyboard.press('KeyM');
  check(await page.evaluate(() => document.getElementById('mixer').hidden), 'M closes it again');
  // 4. The browser holds the sound back.
  await page.evaluate(() => window.rg.nightMix._debug.ctx.suspend());
  await waitLine(page, /suspended/);
  L = await line(page);
  check(L.bad && /click the page/.test(L.text), `context suspended: red, "${L.text}"`);
  await shot(page, '4_suspended_red.png');
  await page.close();

  // 2. ?audiodebug opens the table on load.
  page = await open('?audiodebug');
  check(await page.evaluate(() => !document.getElementById('mixer').hidden && window.rg.nightMix.shown), '?audiodebug: the table is open on load');
  await page.close();

  // 3. One file fails.
  page = await open('', { block: 'tier4/owl_hoot_2.ogg' });
  await page.click('#boot');
  await waitLine(page, /files loaded/);
  L = await line(page);
  check(L.bad && /owl_hoot_2\.ogg/.test(L.text) && /stand-in/.test(L.text) && new RegExp(`${total - 1}/${total}`).test(L.text), `a failed file: red and named, "${L.text}"`);
  const st = await page.evaluate(() => window.rg.nightMix.state);
  check(st.standIns.includes('owls'), `the owls play a stand-in instead of silence (${st.standIns.join(', ')})`);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(400);
  const bedRow = await page.evaluate(() => [...document.querySelectorAll('#mixer tr')].map((t) => t.textContent).find((t) => /wind \+ owls/.test(t)) || '');
  check(/stand-in/.test(bedRow), `the bed row is tagged stand-in: "${bedRow}"`);
  await shot(page, '3_failed_file_red.png');
  await page.close();

  await browser.close(); server.close();
  console.log(failed ? 'AUDIO LINE FAIL' : 'AUDIO LINE PASS');
})().catch((e) => { console.log('AUDIO LINE FAIL: ' + (e.stack || e)); process.exit(1); });
