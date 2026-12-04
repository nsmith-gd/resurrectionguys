// Night plot reachable and playable in the browser build (#112).
// 1. The churchyard's start screen has "Look-dev: night plot"; clicking it opens index.html?night,
//    whose start screen has "Back to churchyard" (back to index.html).
// 2. On ?night, clicking the start screen locks the pointer; mouse moves turn the view; Esc frees it and
//    shows the pause card; a click locks it again.
// 3. Down in the 1.45 m grave, Space while pushing into each of the four walls climbs out, in first
//    person and over the shoulder (V), from the floor and mid-jump.
// Run: node tests/night-plot.test.cjs [--gif <dir>]   (--gif: also save frames for the t112 GIF)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.css': 'text/css', '.json': 'application/json' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});

(async () => {
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [], fails = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
  const ready = () => page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });

  // 1. menu entry and back link
  await page.goto(`${base}/index.html`); await ready();
  check(await page.locator('#toNight').isVisible(), 'churchyard start screen shows "Look-dev: night plot"');
  await Promise.all([page.waitForURL(/\?night$/), page.click('#toNight')]);
  await ready();
  check(await page.evaluate(() => rg.layout.NIGHT && document.getElementById('boot').hidden === false), 'the link opens index.html?night with its start screen');
  const back = await page.getAttribute('#toChurchyard', 'href');
  check(/index\.html$/.test(back || ''), `night plot start screen links back to the churchyard (${back})`);

  // 2. pointer lock + mouse look
  await page.click('#boot .card h1');
  await page.waitForFunction(() => document.pointerLockElement && document.pointerLockElement.tagName === 'CANVAS', null, { timeout: 5000, polling: 100 }).catch(() => {});
  check(await page.evaluate(() => document.pointerLockElement?.tagName === 'CANVAS' && document.getElementById('boot').hidden), 'click to start locks the mouse');
  const turn = (dx, dy) => page.evaluate(([dx, dy]) => {
    for (let i = 0; i < 10; i++) dispatchEvent(new MouseEvent('mousemove', { movementX: dx / 10, movementY: dy / 10, bubbles: true }));
  }, [dx, dy]);
  await turn(5, 0); // the first move after a lock is dropped
  const y0 = await page.evaluate(() => [rg.player.yaw, rg.player.pitch]);
  await turn(200, -100);
  const y1 = await page.evaluate(() => [rg.player.yaw, rg.player.pitch]);
  check(Math.abs(y1[0] - y0[0] + 200 * 0.0022) < 0.02 && Math.abs(y1[1] - y0[1] - 100 * 0.0022) < 0.02,
    `mouse turns the view (yaw ${(y1[0] - y0[0]).toFixed(2)}, pitch ${(y1[1] - y0[1]).toFixed(2)})`);
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForTimeout(300);
  check(await page.evaluate(() => !document.pointerLockElement && !document.getElementById('boot').hidden && /Paused/.test(document.querySelector('#boot .go').textContent)), 'Esc frees the mouse and shows the pause card');
  await page.waitForTimeout(1200); // browsers refuse a re-lock straight after an exit
  await page.click('#boot .card h1');
  await page.waitForFunction(() => document.pointerLockElement, null, { timeout: 5000, polling: 100 }).catch(() => {});
  check(await page.evaluate(() => !!document.pointerLockElement), 'a click locks it again');

  // 3. climb out of the grave: four walls x two cameras x (from the floor | mid-jump)
  const P = await page.evaluate(() => rg.layout.PIT);
  const walls = { north: [0, 'KeyW'], south: [Math.PI, 'KeyW'], west: [Math.PI / 2, 'KeyW'], east: [-Math.PI / 2, 'KeyW'], 'north by strafing': [Math.PI / 2, 'KeyD'] };
  for (const cam of ['fp', 'ots']) for (const [wall, [yaw, key]] of Object.entries(walls)) for (const mode of ['floor', 'jump']) {
    await page.evaluate(([cam, yaw, P]) => {
      rg.setCam(cam); rg.player.mantle = null; rg.player.vel.set(0, 0, 0); rg.player.grounded = true; rg.player.jumped = false;
      rg.player.pos.set(P.cx + 0.1, -P.depth, P.cz); rg.player.yaw = yaw; rg.player.pitch = -0.2;
    }, [cam, yaw, P]);
    await page.waitForTimeout(100);
    await page.keyboard.down(key); await page.waitForTimeout(450); // walk into the wall
    if (mode === 'jump') { await page.keyboard.up(key); await page.keyboard.press('Space'); await page.waitForTimeout(120); await page.keyboard.down(key); await page.keyboard.down('Space'); }
    else await page.keyboard.down('Space');
    // hold until the climb starts (up to 3 s: on CI's software renderer a frame can take 100+ ms)
    await page.waitForFunction((P) => rg.player.mantle || rg.player.pos.y > -0.05, P, { timeout: 3000, polling: 30 }).catch(() => {});
    await page.waitForTimeout(150);
    await page.keyboard.up('Space'); await page.keyboard.up(key);
    // let the climb finish and settle (slow software-rendered frames on CI stretch it out)
    await page.waitForFunction(() => !rg.player.mantle && rg.player.grounded, null, { timeout: 4000, polling: 50 }).catch(() => {});
    await page.waitForTimeout(200);
    // on the ground where it lands, out of the pit (the night ground slopes since #114, so not always at 0)
    const s = await page.evaluate((P) => { const p = rg.player.pos; return { y: p.y, ground: rg.groundHeight(p.x, p.z), inPit: Math.abs(p.x - P.cx) < P.hx && Math.abs(p.z - P.cz) < P.hz }; }, P);
    check(s.y > s.ground - 0.05 && s.y > -0.25 && !s.inPit, `${cam === 'fp' ? 'first person' : 'over the shoulder'}: climbs out over the ${wall} wall (${mode}) -> y ${s.y.toFixed(2)}`);
  }
  // Space with no direction is still a plain jump (no climb out).
  await page.evaluate((P) => { rg.player.mantle = null; rg.player.pos.set(P.cx, -P.depth, P.cz); rg.player.vel.set(0, 0, 0); rg.player.grounded = true; }, P);
  // hold Space until it leaves the floor (a bare press can fall between two slow frames on CI)
  await page.waitForTimeout(100); await page.keyboard.down('Space');
  const rose = await page.waitForFunction((P) => rg.player.pos.y > -P.depth + 0.1, P, { timeout: 3000, polling: 16 }).then(() => true, () => false);
  await page.keyboard.up('Space');
  const landed = await page.waitForFunction((P) => rg.player.grounded && rg.player.pos.y < -P.depth + 0.05, P, { timeout: 3000, polling: 50 }).then(() => true, () => false);
  check(rose && landed, `Space alone in the grave is a plain jump (left the floor ${rose}, landed back on it ${landed})`);

  check(!errors.length, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close(); server.close();
  if (fails.length) { console.log(`\nNIGHT PLOT FAIL (${fails.length})`); process.exit(1); }
  console.log('\nNIGHT PLOT PASS');
})().catch((e) => { console.error(e); process.exit(1); });
