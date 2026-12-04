// Look-dev gym numbers (#117): loads gyms/lookdev.html for the night plot and layouts A/B/C, Desktop and VR-light, with
// the stereo sim on (scene drawn twice), lets it settle and reads fps, frame ms, draw calls and triangles.
//   node tools/lookdev_gym_numbers.cjs <out_dir>
// Writes <out_dir>/numbers.json, numbers.md and gym.png (the gym on layout C, Desktop). Fails if the gym doesn't load,
// or a toggle / the layout picker / the preset doesn't do what it says.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || 'lookdev-gym');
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
  const open = async (qs, w = 1600, h = 900) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/gyms/lookdev.html?${qs}`);
    for (let i = 0; i < 600 && !(await page.evaluate(() => !!window.lookdevGym)); i++) await sleep(100);
    return { page, errors };
  };
  const rows = [];
  for (const layout of ['', 'a', 'b', 'c']) for (const quality of ['desktop', 'vr']) {
    const { page, errors } = await open(`${layout ? `layout=${layout}&` : ''}quality=${quality}&stereo=1`);
    await sleep(6000);
    const s = await page.evaluate(() => ({ ...lookdevGym.stats, stereo: rg.RENDER.stereo, quality: rg.RENDER.quality, layout: rg.layout.LAYOUT?.id || 'plot' }));
    rows.push({ layout: s.layout, quality, ...s });
    console.log(`  ${s.layout.padEnd(4)} ${quality.padEnd(7)} ${s.fps.toFixed(0)} fps  ${s.ms.toFixed(1)} ms  ${s.calls} calls  ${s.triangles} tris`);
    check(errors.length === 0 && s.calls > 0 && s.stereo && s.quality === quality && s.layout === (layout || 'plot'), `${layout || 'plot'} ${quality}: gym loads, stereo on, numbers read ${errors.join(' | ')}`);
    await page.close();
  }
  { // toggles and the one-eye comparison, on layout B (it has terrain and trees)
    const { page } = await open('layout=b&quality=desktop&stereo=1');
    await sleep(3000);
    const r = await page.evaluate(async () => {
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const read = async () => { await wait(400); return rg.RENDER.stats.calls; };
      const both = await read();
      rg.RENDER.stereo = false; const one = await read(); rg.RENDER.stereo = true;
      const t = document.querySelector('[data-g="trees"] input'); t.checked = false; t.onchange(); const noTrees = await read(); t.checked = true; t.onchange();
      const g = document.querySelector('[data-g="terrain"] input'); g.checked = false; g.onchange(); const noTerrain = await read(); g.checked = true; g.onchange();
      const m = document.querySelector('[data-g="monsters"] input');
      return { both, one, noTrees, noTerrain, monstersDisabled: m.disabled, monstersLabel: m.parentElement.textContent.trim() };
    });
    check(r.one < r.both, `stereo sim draws twice (${r.one} calls one eye, ${r.both} both)`);
    check(r.noTrees < r.both && r.noTerrain < r.both, `trees and terrain toggles drop draw calls (${r.both} → ${r.noTrees} no trees, ${r.noTerrain} no terrain)`);
    console.log(`  monster line-up: ${r.monstersLabel}`);
    rows.push({ toggles: r });
    await page.close();
  }
  { // the screenshot: layout C, Desktop, stereo on, panel showing
    const { page } = await open('layout=c&quality=desktop&stereo=1');
    await page.evaluate(() => rg.goStill(1)); await sleep(5000);
    await page.screenshot({ path: path.join(OUT, 'gym.png') });
    await page.close();
  }
  fs.writeFileSync(path.join(OUT, 'numbers.json'), JSON.stringify(rows, null, 1));
  const md = ['| Layout | Preset | fps | frame ms (budget 11.1) | draw calls | triangles |', '|---|---|---|---|---|---|',
    ...rows.filter((r) => r.layout).map((r) => `| ${r.layout === 'plot' ? 'night plot' : r.layout.toUpperCase()} | ${r.quality === 'vr' ? 'VR-light' : 'Desktop'} | ${r.fps.toFixed(0)} | ${r.ms.toFixed(1)} | ${r.calls} | ${r.triangles.toLocaleString('en')} |`)];
  fs.writeFileSync(path.join(OUT, 'numbers.md'), md.join('\n') + '\n');
  await browser.close(); server.close();
  console.log(fails ? `LOOKDEV GYM FAIL (${fails})` : 'LOOKDEV GYM PASS');
  process.exit(fails ? 1 : 0);
});
