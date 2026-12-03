// Headless check of the wagon delivery in index.html: haul the body out of the grave, drop it next
// to the wagon (must not count), lift it into the bed and let go (counts 1), then try to re-grab
// and shove it (must stay 1). Frames are pumped manually at 60 fps so the run is repeatable.
// Run: node tests/wagon-delivery.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});

(async () => {
  const si = process.argv.indexOf('--shots');
  const shots = si > 0 ? process.argv[si + 1] : null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Manual frame pump: rAF callbacks queue up and run when the test says so.
  await page.addInitScript(() => {
    let q = [], t = performance.now();
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__pump = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(t)); } };
  });
  await page.goto(`http://localhost:${server.address().port}/index.html?night`); // the night plot this test was written for
  await page.waitForFunction(() => window.rg && window.rg.haul, null, { timeout: 30000, polling: 100 }); // rAF is pumped by hand here
  const shot = async (name) => { if (shots) { await page.evaluate(() => window.__pump(1)); await page.screenshot({ path: path.join(shots, name) }); } };

  const S = (fn, arg) => page.evaluate(fn, arg);
  // helpers installed in the page
  await S(() => {
    const { rg } = window;
    const P = rg.player, H = rg.haul, L = rg.layout;
    window.T = {
      run(n, keys = []) { rg.keys.clear(); keys.forEach((k) => rg.keys.add(k)); window.__pump(n); rg.keys.clear(); },
      place(x, z, yaw, pitch) { P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; window.__pump(2); },
      aim(t) { const e = rg.eyeRay().origin; const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z;
        P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); window.__pump(1); },
      part(n) { return H.body.byName[n].rb.translation(); },
      pel() { const t = H.body.byName.pelvis.rb.translation(); return { x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2) }; },
      count() { return H.state.bodiesDelivered; },
      label() { return document.getElementById('delivered').textContent; },
    };
  });
  const log = [];
  const L = await S(() => rg.layout);
  const W = L.WAGON, PIT = L.PIT;
  log.push('start ' + JSON.stringify(await S(() => T.pel())) + ' ' + await S(() => T.label()));
  await shot('01-body-in-grave.png');

  // 1. Haul out of the grave from its long (north) side: grab the torso, look up, back off.
  await S((PIT) => { T.place(PIT.cx, PIT.cz - PIT.hz - 0.45, 0, -1); T.aim(T.part('torso')); rg.haul.setGrab(true); window.__pump(3); }, PIT);
  log.push('grabbed in grave: ' + await S(() => rg.haul.isDragging()));
  await S(() => { for (let k = 0; k < 30; k++) { rg.player.pitch = Math.min(-0.25, rg.player.pitch + 0.03); window.__pump(2); } });
  await S(() => T.run(100, ['KeyS']));
  log.push('after haul-out ' + JSON.stringify(await S(() => T.pel())));
  await shot('02-hauled-out.png');

  // 2. Drag it to the wagon's west side and drop it on the ground beside the wagon.
  await S((W) => {
    const P = rg.player;
    for (let i = 0; i < 600; i++) { // walk to 1.6 m west of the wagon bed, facing east
      const tx = W.cx - W.bedW / 2 - 1.6, tz = W.cz;
      const dx = tx - P.pos.x, dz = tz - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.15) break;
      P.yaw = Math.atan2(-dx, -dz); P.pitch = -0.35; T.run(1, ['KeyW']);
    }
    P.yaw = -Math.PI / 2; P.pitch = -0.45; window.__pump(60); // turn to face the wagon, body on the ground in front
  }, W);
  log.push('dragged to wagon ' + JSON.stringify(await S(() => T.pel())) + ' dragging ' + await S(() => rg.haul.isDragging()));
  await S(() => { rg.haul.setGrab(false); window.__pump(150); });
  const besideCount = await S(() => T.count());
  log.push('dropped beside wagon ' + JSON.stringify(await S(() => T.pel())) + ' count ' + besideCount);
  await shot('03-dropped-beside-wagon.png');

  // 3. Grab it again by the head, lift, walk into the wagon side, let go over the bed.
  await S((W) => {
    T.aim(T.part('head')); rg.haul.setGrab(true); window.__pump(3);
    const P = rg.player;
    for (let k = 0; k < 40; k++) { P.yaw = -Math.PI / 2; P.pitch = Math.min(0.35, P.pitch + 0.03); window.__pump(2); }
    T.run(90, ['KeyW']);            // up against the wagon side; the body goes over the boards
    window.__pump(30);
  }, W);
  log.push('over the bed ' + JSON.stringify(await S(() => T.pel())) + ' dragging ' + await S(() => rg.haul.isDragging()) + ' count ' + await S(() => T.count()));
  await shot('04-lifting-into-wagon.png');
  await S(() => { rg.haul.setGrab(false); window.__pump(120); });
  const deliveredCount = await S(() => T.count());
  log.push('released over bed: count ' + deliveredCount + ' label "' + await S(() => T.label()) + '" locked ' + await S(() => rg.haul.body.locked));
  await S((W) => { T.place(W.cx - W.bedW / 2 - 1.2, W.cz + 1.6, -Math.PI * 0.75, -0.35); rg.player.yaw = Math.atan2(-(W.cx - rg.player.pos.x), -(W.cz - rg.player.pos.z)); window.__pump(2); }, W);
  await shot('05-delivered.png');

  // 4. Nudge it: try to grab it again and walk about; it must not count twice.
  const regrab = await S(() => { T.aim(T.part('torso')); rg.haul.setGrab(true); window.__pump(5); const d = rg.haul.isDragging(); T.run(60, ['KeyS']); rg.haul.setGrab(false); window.__pump(60); return d; });
  const afterNudge = await S(() => T.count());
  log.push(`re-grab allowed: ${regrab}, count after nudge ${afterNudge}`);

  await browser.close(); server.close();
  console.log(log.join('\n'));
  const fail = [...errors];
  if (besideCount !== 0) fail.push('dropping next to the wagon counted');
  if (deliveredCount !== 1) fail.push(`delivery count ${deliveredCount}, expected 1`);
  if (regrab) fail.push('delivered body could be grabbed again');
  if (afterNudge !== 1) fail.push(`count after nudge ${afterNudge}`);
  if (fail.length) { console.error('FAIL:\n' + fail.join('\n')); process.exit(1); }
  console.log('PASS');
})();
