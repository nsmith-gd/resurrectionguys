// Photo mode check + look-dev still capture for index.html.
// For each preset 1-4: open index.html, press the number key, press P and keep the PNG the game
// downloads (so the published still is exactly what the photo key saves). Then the same in
// greyscale (?grey=1), the ?still=N URL (must match the key-press still), and the swatch sheet.
// Run: node tests/photo-stills.test.cjs [--out <dir>]   (default .ballast/media/t38)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
const NAMES = { 1: 'wide-wall-corner', 2: 'ots-grave-mouth', 3: 'lantern-closeup', 4: 'wagon-looking-back' };

(async () => {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : path.join(ROOT, '.ballast/media/t38');
  fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
  const errors = [];
  const fails = [];
  const open = async (url) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + url);
    await page.waitForFunction(() => window.rg && window.rg.STILLS, null, { timeout: 30000 });
    await page.waitForTimeout(1500); // let the body in the grave settle
    return page;
  };
  const snapByKey = async (page, n, file) => {
    await page.keyboard.press(`Digit${n}`);
    await page.waitForTimeout(400);
    const hudVisible = await page.evaluate(() => getComputedStyle(document.getElementById('hud')).visibility);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('KeyP')]);
    await dl.saveAs(path.join(out, file));
    const hudAfter = await page.evaluate(() => getComputedStyle(document.getElementById('hud')).visibility);
    const st = await page.evaluate(() => ({ cam: rg.camMode, p: rg.player.pos.toArray().map((v) => +v.toFixed(2)), yaw: +rg.player.yaw.toFixed(2) }));
    if (hudVisible !== 'visible' || hudAfter !== 'visible') fails.push(`HUD not restored after photo (${file})`);
    return { file, suggested: dl.suggestedFilename(), ...st };
  };

  const log = [];
  for (const grey of [false, true]) {
    const page = await open(`/index.html${grey ? '?grey=1' : '?night'}`);
    for (const n of [1, 2, 3, 4]) log.push(await snapByKey(page, n, `still${n}-${NAMES[n]}${grey ? '-grey' : ''}.png`));
    await page.close();
  }
  // ?still=N must give the same view as pressing N (HUD hidden in the URL form).
  for (const n of [1, 2, 3, 4]) {
    const page = await open(`/index.html?still=${n}`);
    const st = await page.evaluate(() => ({ p: rg.player.pos.toArray().map((v) => +v.toFixed(2)), yaw: +rg.player.yaw.toFixed(2), cam: rg.camMode,
      hud: getComputedStyle(document.getElementById('hud')).display }));
    const key = log.find((l) => l.file.startsWith(`still${n}-`));
    if (JSON.stringify(st.p) !== JSON.stringify(key.p) || st.yaw !== key.yaw || st.cam !== key.cam) fails.push(`?still=${n} differs from key ${n}`);
    if (st.hud !== 'none') fails.push(`?still=${n} shows the HUD`);
    await page.screenshot({ path: path.join(out, `url-still${n}.png`) });
    await page.close();
  }
  // Swatch sheet, colour + greyscale.
  for (const [q, f] of [['', 'swatch-sheet.png'], ['?grey=1', 'swatch-sheet-grey.png']]) {
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/swatches.html${q}`); await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, f), fullPage: true }); await page.close();
  }
  console.log(JSON.stringify(log, null, 1));
  await browser.close(); server.close();
  if (errors.length) fails.push(...errors.map((e) => `page error: ${e}`));
  console.log(fails.length ? `FAIL\n${fails.join('\n')}` : 'PASS');
  process.exit(fails.length ? 1 : 0);
})();
