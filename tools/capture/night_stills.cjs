// Night plot captures (#114): the four look-dev camera presets (index.html?still=N) and the top-down plan
// (index.html?night&view=top), plus any extra queries, saved as PNGs with a prefix.
// Run: node tools/capture/night_stills.cjs <out dir> <prefix> [extra query ...]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
const [out, prefix, ...extra] = process.argv.slice(2);
const NAMES = { 1: 'wide-wall-corner', 2: 'ots-grave-mouth', 3: 'lantern-closeup', 4: 'wagon-looking-back' };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const server = await new Promise((res) => {
    const s = http.createServer((req, rsp) => {
      const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, () => res(s));
  });
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const shots = [...[1, 2, 3, 4].map((n) => [`still=${n}`, `${n}-${NAMES[n]}`]), ['night&view=top', 'top-down'], ...extra.map((q, i) => [q, `extra-${i + 1}`])];
  for (const [q, name] of shots) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => console.log('page error', q, e.message));
    await page.goto(`${base}/index.html?${q}`);
    await page.waitForFunction(() => window.rg && window.RGBoot && window.RGBoot.state === 'ready', null, { timeout: 40000 });
    await page.addStyleTag({ content: '#boot,#version,#audiodebug,#vrmsg,#entervr{display:none!important}' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(out, `${prefix}-${name}.png`) });
    console.log('saved', `${prefix}-${name}.png`);
    await page.close();
  }
  await browser.close(); server.close();
})().catch((e) => { console.log('CAPTURE FAIL', e); process.exit(1); });
