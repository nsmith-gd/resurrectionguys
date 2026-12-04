// Monster line-up captures (#115), from index.html?night&lineup:
//   sheet-<monster>-<moon|lantern|grey>.png  each monster from a fixed 3/4 first-person camera, lit by the moon only
//                                            (lantern off), by the lantern only (moon and its sky fill off), and in
//                                            greyscale under the normal night light
//   scene-overview.png, scene-<monster>.png  the gameplay camera: the row from beyond the grave, then keys 6/7/8
// Run: node tools/capture/lineup_sheet.cjs <out dir>   (then tools/capture/lineup_sheet.py <out dir> builds the sheet)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
const out = process.argv[2] || '.ballast/media/t115';
const LIGHTS = {
  moon: { lanternIntensity: 0 },
  lantern: { moonIntensity: 0, ambient: 0 },
  grey: { valueCheck: true },
};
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
  const open = async (w, h) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', (e) => console.log('page error', e.message));
    await page.goto(`${base}/index.html?night&lineup`);
    await page.waitForFunction(() => window.rg && window.RGBoot && window.RGBoot.state === 'ready', null, { timeout: 40000 });
    await page.addStyleTag({ content: '#boot,#version,#audiodebug,#vrmsg,#entervr,#hud,#cross{display:none!important}' });
    await page.waitForTimeout(1200);
    return page;
  };
  const shot = async (page, name) => { await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${name}.png`) }); console.log('saved', name); };

  // the gameplay camera: overview, then 6/7/8 (real key presses)
  let page = await open(1280, 720);
  await shot(page, 'scene-overview');
  for (const [key, name] of [['6', 'ghoul'], ['7', 'zombie'], ['8', 'ghost']]) { await page.keyboard.press(key); await shot(page, `scene-${name}`); }
  await page.close();

  // the sheet: a fixed first-person 3/4 view of each monster, one lighting at a time
  page = await open(560, 720);
  for (const name of ['ghoul', 'zombie', 'ghost']) {
    for (const [lk, patch] of Object.entries(LIGHTS)) {
      await page.evaluate(([name, patch]) => {
        // this monster alone (the others hidden, the ghost's glow with it), seen 3/4 from the south-east, aimed at its middle
        const f = rg.lineup.find((l) => l.name === name), P = rg.player;
        for (const l of rg.lineup) l.obj.visible = l === f;
        const x = f.x + 1.6, z = f.z + 1.7, h = f.obj.userData.height || 1.8, gy = rg.groundHeight(x, z);
        rg.applyLight({ ...rg.LIGHT_DEFAULTS, ...patch });
        P.pos.set(x, gy, z); P.vel.set(0, 0, 0); P.yaw = Math.atan2(1.6, 1.7);
        P.pitch = Math.atan2(f.obj.position.y + h * 0.5 - (gy + 1.64), Math.hypot(1.6, 1.7));
        rg.setCam('fp'); rg.updateCamera();
      }, [name, patch]);
      await shot(page, `sheet-${name}-${lk}`);
    }
  }
  await page.close();
  await browser.close(); server.close();
})().catch((e) => { console.log('CAPTURE FAIL', e); process.exit(1); });
