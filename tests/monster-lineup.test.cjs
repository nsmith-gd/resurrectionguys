// #115 check, headless: the monster look-dev line-up (index.html?night&lineup).
//   - plain ?night has no line-up; ?night&lineup stands the crew body, ghoul, zombie and ghost in a row by the open grave
//   - the figures are static (they don't move over a few seconds) and stand on the turf
//   - the ghoul is hunched and low, the zombie is crew height, the ghost is semi-transparent and casts no shadow
//   - the ghost's glow is far weaker than the lantern, so the lantern pool stays the brightest light
//   - keys 6/7/8 move the gameplay camera to the ghoul, zombie and ghost: each ends up in front of the camera, close by,
//     with the player standing on the turf (not in the grave)
//   - the palette has exactly one accent (the ghost's), and the swatch sheet lists it
// Run: node tests/monster-lineup.test.cjs
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
const check = (ok, m) => { console.log((ok ? '  ok   ' : '  FAIL ') + m); if (!ok) process.exitCode = 1; };

(async () => {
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
  const open = async (q) => {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    page.on('pageerror', (e) => check(false, `page error (${q}) ${e.message}`));
    await page.goto(`${base}/index.html?${q}`);
    await page.waitForFunction(() => window.rg && window.RGBoot && window.RGBoot.state === 'ready', null, { timeout: 40000 });
    return page;
  };

  let page = await open('night');
  check(await page.evaluate(() => rg.lineup.length === 0), 'plain ?night has no line-up');
  await page.close();

  page = await open('night&lineup');
  const info = await page.evaluate(() => {
    const L = rg.layout, P = L.PIT;
    return rg.lineup.map((l) => {
      let minY = Infinity, maxY = -Infinity, transparent = false, shadow = false, light = null;
      l.obj.updateMatrixWorld(true);
      l.obj.traverse((m) => {
        if (m.isLight) light = m.intensity;
        if (!m.isMesh) return;
        m.geometry.computeBoundingBox();
        const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
        minY = Math.min(minY, bb.min.y); maxY = Math.max(maxY, bb.max.y);
        if (m.material.transparent && m.material.opacity < 0.8) transparent = true;
        if (m.castShadow) shadow = true;
      });
      const g = rg.groundHeight(l.x, l.z);
      return { name: l.name, x: l.x, z: l.z, top: maxY - g, base: minY - g, transparent, shadow, light, pos: l.obj.position.toArray(),
        toGrave: Math.hypot(Math.max(Math.abs(l.x - P.cx) - P.hx, 0), Math.max(Math.abs(l.z - P.cz) - P.hz, 0)) };
    });
  });
  const by = Object.fromEntries(info.map((f) => [f.name, f]));
  check(['crew', 'ghoul', 'zombie', 'ghost'].every((n) => by[n]), `the row: ${info.map((f) => f.name).join(', ')}`);
  check(info.every((f) => f.toGrave < 3), `all stand beside the open grave (${info.map((f) => f.toGrave.toFixed(1)).join(', ')} m from its edge)`);
  const zs = info.map((f) => f.z), xs = info.map((f) => f.x);
  check(Math.max(...zs) - Math.min(...zs) < 0.01 && xs.every((x, i) => !i || x > xs[i - 1] + 0.8), 'in a row, spaced apart');
  check(by.ghoul.top > 1.0 && by.ghoul.top < 1.4 && by.ghoul.top < by.crew.top * 0.8, `ghoul hunched and low: ${by.ghoul.top.toFixed(2)} m (crew ${by.crew.top.toFixed(2)} m)`);
  check(Math.abs(by.zombie.top - by.crew.top) < 0.15, `zombie at crew height: ${by.zombie.top.toFixed(2)} m`);
  check(by.ghost.transparent && !by.ghost.shadow && by.ghost.base > 0.05, 'ghost: semi-transparent, no shadow, floating');
  check(!by.ghoul.transparent && !by.zombie.transparent && by.ghoul.shadow && by.zombie.shadow, 'ghoul and zombie: solid, casting shadows');
  check(['ghoul', 'zombie', 'crew'].every((n) => by[n].base > -0.12 && by[n].base < 0.12), 'ghoul, zombie and crew stand on the turf');
  const lantern = await page.evaluate(() => ({ i: rg.LIGHT.lanternIntensity, r: rg.LIGHT.lanternRadius }));
  // light reaching a surface 1 m away (physical falloff, decay 2): the ghost's must be a small fraction of the lantern's
  check(by.ghost.light > 0 && by.ghost.light < lantern.i * 0.1, `ghost glow ${by.ghost.light} is under a tenth of the lantern's ${lantern.i}`);

  await page.waitForTimeout(2500);
  const moved = await page.evaluate((before) => rg.lineup.some((l, i) => l.obj.position.distanceTo(new l.obj.position.constructor(...before[i])) > 1e-6), info.map((f) => f.pos));
  check(!moved, 'static: nothing in the line-up moved in 2.5 s');

  await page.click('canvas').catch(() => {});
  for (const [key, name] of [['6', 'ghoul'], ['7', 'zombie'], ['8', 'ghost']]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(600);
    const v = await page.evaluate((name) => {
      // from the camera itself (over the shoulder it sits behind and to the right of the player)
      const f = rg.lineup.find((l) => l.name === name), P = rg.player.pos, C = rg.camera;
      const mid = f.obj.position.clone(); mid.y += (f.obj.userData.height || 1.8) / 2;
      const to = mid.clone().sub(C.position), d = to.length(), dir = C.getWorldDirection(mid.clone());
      return { d, cos: dir.dot(to.normalize()), y: P.y, ground: rg.groundHeight(P.x, P.z), cam: rg.camMode };
    }, name);
    check(v.d < 5 && v.cos > 0.97 && v.y > -0.3 && Math.abs(v.y - v.ground) < 0.05, `key ${key}: the camera faces the ${name} (${(Math.acos(Math.min(1, v.cos)) * 180 / Math.PI).toFixed(0)}° off centre) from ${v.d.toFixed(1)} m (${v.cam}), player on the turf`);
  }
  await page.close();

  const pal = await (await open('night')).evaluate(async () => { const m = await import('./web/palette.js'); return Object.entries(m.PALETTE).filter(([, p]) => p.accent).map(([k]) => k); });
  check(pal.length === 1 && pal[0] === 'GHOST', `exactly one accent colour: ${pal.join(', ')}`);
  const sw = await browser.newPage();
  await sw.goto(`${base}/swatches.html`); await sw.waitForTimeout(1500);
  check(await sw.evaluate(() => /Ghost glow/.test(document.getElementById('chips').textContent) && /new accent/.test(document.getElementById('changes').textContent)), 'the swatch sheet lists the ghost accent');

  await browser.close(); server.close();
  console.log(process.exitCode ? 'MONSTER LINE-UP FAIL' : 'MONSTER LINE-UP PASS');
})().catch((e) => { console.log('MONSTER LINE-UP FAIL', e); process.exit(1); });
