// Churchyard layout captures (#116): for each of index.html?night&layout=a|b|c, a top-down plan, a wide still and a
// ground-level still from inside the gate, plus a check that it loads clean, has 20 graves and that you can walk.
//   node tools/layout_captures.cjs <out_dir>
// Writes <out_dir>/<id>-{top,wide,ground}.png and <out_dir>/layouts.json (each layout's data and measured walks).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || 'layout-captures');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.ogg': 'audio/ogg', '.png': 'image/png' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  const info = {};
  const open = async (q, w, h) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html?${q}`);
    for (let i = 0; i < 600 && !(await page.evaluate(() => window.RGBoot?.state === 'ready' || window.RGBoot?.state === 'error')); i++) await sleep(100);
    if (!q.includes('view=') && !q.includes('still=')) await page.evaluate(() => { for (const id of ['boot', 'version', 'cross']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; } });
    else await page.evaluate(() => document.querySelectorAll('body > *:not(canvas):not(script)').forEach((el) => { if (!el.querySelector('canvas')) el.style.visibility = 'hidden'; })); // captures: the picture only (no VR notice, buttons, HUD)
    await sleep(2500); // a few frames for the shadows
    return { page, errors };
  };
  for (const id of ['a', 'b', 'c']) {
    console.log(`layout ${id}`);
    { // play view: loads clean, 20 graves, walk a second up the path
      const { page, errors } = await open(`night&layout=${id}`, 1280, 720);
      const L = await page.evaluate(() => rg.layout.LAYOUT);
      info[id] = L;
      check(!!L && L.id === id, `${id}: the layout loads (${L?.name})`);
      check(L.graves.length + 1 === 20, `${id}: 20 graves (19 closed + the open one): ${L.graves.length + 1}`);
      check(await page.evaluate(() => !!document.getElementById('layouts') && document.querySelectorAll('#layouts button').length === 4), `${id}: the layout buttons are on screen`);
      const p0 = await page.evaluate(() => rg.player.pos.toArray());
      await page.evaluate(() => rg.keys.add('KeyW')); await sleep(1200); await page.evaluate(() => rg.keys.delete('KeyW'));
      const p1 = await page.evaluate(() => rg.player.pos.toArray());
      check(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 1, `${id}: walkable (W for 1.2 s moved ${Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(1)} m)`);
      check(errors.length === 0, `${id}: no page errors ${errors.join(' | ')}`);
      await page.close();
    }
    { const { page } = await open(`night&layout=${id}&view=top`, 1200, 1200); await page.screenshot({ path: path.join(OUT, `${id}-top.png`) }); await page.close(); }
    { const { page } = await open(`night&layout=${id}&view=hero`, 1600, 900); await page.screenshot({ path: path.join(OUT, `${id}-wide.png`) }); await page.close(); }
    { const { page } = await open(`night&layout=${id}&still=1`, 1600, 900); await page.screenshot({ path: path.join(OUT, `${id}-ground.png`) }); await page.close(); }
  }
  { // the night plot itself still loads unchanged, with the buttons
    const { page, errors } = await open('night', 1280, 720);
    check(await page.evaluate(() => rg.layout.LAYOUT === null && document.querySelectorAll('#layouts button').length === 4), 'night plot: unchanged, with the layout buttons');
    check(errors.length === 0, `night plot: no page errors ${errors.join(' | ')}`);
    await page.close();
  }
  fs.writeFileSync(path.join(OUT, 'layouts.json'), JSON.stringify(info, null, 1));
  await browser.close(); server.close();
  console.log(fails ? `LAYOUT CAPTURES FAIL (${fails})` : 'LAYOUT CAPTURES PASS');
  process.exit(fails ? 1 : 0);
});
