// #64 director check, headless, in the churchyard (index.html): dig the marked grave, crack the
// lid, haul the body out, drop it and grab it again 6 times on the way (once back into the pit,
// once against the fence, once by the wagon wheel), deliver it (counter 1), press R ("Dig again":
// grave filled in, lid on, body back in the coffin), dig and pry again, deliver (counter 2).
// Also: the body never ends up below the ground or the pit floor, and it's always re-grabbable.
// Frames are pumped by hand at 60 fps so the run is repeatable.
// Run: node tests/haul-passes.test.cjs [--shots <dir>]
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
  await page.addInitScript(() => {
    let q = [], t = performance.now();
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__pump = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(t)); window.__watch?.(); } };
  });
  await page.goto(`http://localhost:${server.address().port}/index.html?dig=fast&calm&nowatch`);
  await page.waitForFunction(() => window.rg && window.rg.haul, null, { timeout: 30000, polling: 100 });
  const S = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (name) => { if (shots) {
    // Over the shoulder for the picture only (shows the crew member); play continues in first person.
    await S(() => { document.getElementById('boot').hidden = true; window.rg.setCam('ots'); window.rg.updateCamera(); window.__pump(1); });
    await page.screenshot({ path: path.join(shots, name) });
    await S(() => { window.rg.setCam('fp'); window.rg.updateCamera(); }); } };

  await S(() => {
    const { rg } = window;
    const P = rg.player, H = rg.haul, L = rg.layout, PIT = L.PIT;
    // Lowest any body part gets relative to the surface under it (pit floor inside the pit, ground outside).
    window.__low = 0;
    window.__watch = () => {
      if (H.body.locked) return;
      for (const p of H.body.parts) {
        const t = p.rb.translation();
        const inPit = Math.abs(t.x - PIT.cx) < PIT.hx && Math.abs(t.z - PIT.cz) < PIT.hz;
        const floor = inPit ? -PIT.depth : 0;
        window.__low = Math.min(window.__low, t.y - p.radius - floor);
      }
    };
    window.T = {
      run(n, keys = []) { rg.keys.clear(); keys.forEach((k) => rg.keys.add(k)); window.__pump(n); rg.keys.clear(); },
      place(x, z, yaw, pitch) { P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; P.mantle = null; window.__pump(2); },
      aim(t) { const e = rg.eyeRay().origin; const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z;
        P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); window.__pump(1); },
      part(n) { return H.body.byName[n].rb.translation(); },
      pel() { const t = H.body.byName.pelvis.rb.translation(); return { x: +t.x.toFixed(2), y: +t.y.toFixed(2), z: +t.z.toFixed(2) }; },
      count() { return H.state.bodiesDelivered; },
      label() { return document.getElementById('delivered').textContent; },
      // Stand `d` m from the body on the side facing (fx, fz), aim at a part and grab it.
      grab(part = 'torso') {
        const b = T.part('pelvis');
        for (const d of [1.3, 1.0, 1.7, 0.8]) for (let a = 0; a < 8; a++) {
          const ang = a * Math.PI / 4, x = b.x + Math.cos(ang) * d, z = b.z + Math.sin(ang) * d;
          const inPit = Math.abs(x - PIT.cx) < PIT.hx + 0.3 && Math.abs(z - PIT.cz) < PIT.hz + 0.3;
          if (inPit && b.y > -0.5) continue; // body up top: stand on solid ground
          if (Math.abs(z) > L.PLOT.d / 2 - 0.6 || Math.abs(x) > L.PLOT.w / 2 - 0.6) continue;
          T.place(x, z, 0, 0); T.aim(T.part(part));
          if (H.canGrab(rg.eyeRay())) { H.setGrab(true); window.__pump(3); if (H.isDragging()) return true; H.setGrab(false); }
        }
        return false;
      },
      // Walk (dragging) toward (tx, tz) looking slightly down; stop within 0.25 m.
      walkTo(tx, tz, pitch = -0.3, max = 900) {
        for (let i = 0; i < max; i++) {
          const dx = tx - P.pos.x, dz = tz - P.pos.z; if (Math.hypot(dx, dz) < 0.25) return true;
          P.yaw = Math.atan2(-dx, -dz); P.pitch = pitch; T.run(1, ['KeyW']);
        }
        return false;
      },
      drop(frames = 120) { H.setGrab(false); window.__pump(frames); },
      // Dig the marked grave down to the coffin and crack the lid (the dig/lid sims, held directly).
      digAndPry() {
        T.place(PIT.cx + PIT.hx + 0.6, PIT.cz, Math.PI / 2, -0.8);
        const D = rg.dig; if (!D) return 'no dig';
        D.setHeld('test', true); for (let i = 0; i < 900 && !D.done; i++) window.__pump(1); D.setHeld('test', false);
        D.setPry('test', true); for (let i = 0; i < 600 && D.state.lidOn; i++) window.__pump(1); D.setPry('test', false);
        window.__pump(60);
        return D.done && !D.state.lidOn && !H.buried ? 'ok' : `dug ${D.done} lid ${D.state.lidOn} buried ${H.buried}`;
      },
      // Haul up out of the pit from its south rim (the spoil heap is on the north side): grab, look up, walk back.
      haulOut() {
        T.place(PIT.cx, PIT.cz + PIT.hz + 0.45, 0, -1); T.aim(T.part('torso'));
        H.setGrab(true); window.__pump(3);
        for (let k = 0; k < 30; k++) { P.pitch = Math.min(-0.25, P.pitch + 0.03); window.__pump(2); }
        T.run(100, ['KeyS']);
        return H.isDragging();
      },
      // Over the wagon side: face the bed, look up, walk in, let go.
      load() {
        const W = L.WAGON;
        T.walkTo(W.cx - W.bedW / 2 - 1.6, W.cz);
        P.yaw = -Math.PI / 2; P.pitch = -0.45; window.__pump(30);
        for (let k = 0; k < 40; k++) { P.yaw = -Math.PI / 2; P.pitch = Math.min(0.35, P.pitch + 0.03); window.__pump(2); }
        T.run(90, ['KeyW']); window.__pump(30);
        T.drop(120);
      },
    };
  });

  const log = [];
  const fail = [...errors];
  const L = await S(() => rg.layout);
  const PIT = L.PIT, W = L.WAGON;
  let regrabs = 0;
  const regrab = async (where) => {
    log.push(`  dropped ${where}: pelvis ${JSON.stringify(await S(() => T.pel()))}`);
    const ok = await S(() => T.grab('torso'));
    log.push(`  re-grab after drop ${where}: ${ok ? 'ok' : 'FAILED'} at ${JSON.stringify(await S(() => T.pel()))}`);
    if (ok) regrabs++; else fail.push(`couldn't re-grab the body dropped ${where}`);
    return ok;
  };

  for (const pass of [1, 2]) {
    log.push(`pass ${pass}: start ${JSON.stringify(await S(() => T.pel()))} "${await S(() => T.label())}"`);
    const dp = await S(() => T.digAndPry());
    log.push(`  dig + crack the lid: ${dp}`);
    if (dp !== 'ok') fail.push(`pass ${pass}: dig/pry failed (${dp})`);
    if (pass === 1) await shot('01-body-in-the-dug-grave.png');
    if (!(await S(() => T.haulOut()))) fail.push(`pass ${pass}: couldn't grab the body in the grave`);
    const out = await S(() => T.pel());
    log.push(`  hauled out in one go: pelvis ${JSON.stringify(out)}`);
    if (out.y < -0.3) fail.push(`pass ${pass}: haul up the pit wall failed (pelvis y ${out.y})`);
    if (pass === 1) {
      await shot('02-hauled-out.png');
      // 1. dropped on the rim, then 2. pushed back into the pit, regrabbed from the rim and hauled out again.
      await S(() => T.drop()); await regrab('on the rim');
      await S((PIT) => { T.walkTo(PIT.cx, PIT.cz + PIT.hz + 0.5, -0.9); rg.player.yaw = 0; rg.player.pitch = -1.1; window.__pump(30); T.run(25, ['KeyW']); }, PIT);
      await S(() => T.drop(150));
      const inPit = await S(() => T.pel());
      log.push(`  dropped back into the pit: pelvis ${JSON.stringify(inPit)}`);
      if (inPit.y > -0.6) fail.push('the body did not go back into the pit');
      await shot('03-dropped-back-into-the-pit.png');
      await S(() => T.haulOut()) ? regrabs++ : fail.push("couldn't re-grab the body from the pit floor");
      log.push(`  re-grab from the pit floor + haul out: ${JSON.stringify(await S(() => T.pel()))}`);
      // 3. in the open, on the way south
      await S(() => T.walkTo(2.5, 4.0));
      log.push(`  in the open: player ${JSON.stringify(await S(() => [+rg.player.pos.x.toFixed(2), +rg.player.pos.z.toFixed(2), rg.haul.isDragging()]))}`);
      await S(() => T.drop()); await regrab('in the open');
      // 4. against the fence (south-east of the wagon)
      await S((L) => { T.walkTo(4.0, L.PLOT.d / 2 - 1.2); rg.player.yaw = Math.PI; rg.player.pitch = -0.5; window.__pump(90); T.run(40, ['KeyW']); window.__pump(40); }, L);
      await S(() => T.drop()); await regrab('against the fence');
      await shot('04-dropped-against-the-fence.png');
      // 5. by the wagon wheel (the wagon's west end)
      await S((W) => { T.walkTo(W.cx + 2.2, W.cz - W.bedL / 2 - 1.6); T.walkTo(W.cx - W.bedW / 2 - 1.6, W.cz - W.bedL / 2 - 1.4); // round the wagon's front
        T.walkTo(W.cx - W.bedW / 2 - 1.1, W.cz - W.bedL / 2 + 0.3); rg.player.yaw = -Math.PI / 2; rg.player.pitch = -0.5; window.__pump(120); T.run(40, ['KeyW']); window.__pump(60); }, W);
      log.push(`  at the wagon: player ${JSON.stringify(await S(() => [+rg.player.pos.x.toFixed(2), +rg.player.pos.z.toFixed(2), rg.haul.isDragging()]))}`);
      await S(() => T.drop()); await regrab('by the wagon wheel');
      await shot('05-dropped-by-the-wagon.png');
      // 6. once more beside the wagon
      await S(() => T.drop()); await regrab('beside the wagon');
    }
    await S(() => T.load());
    const c = await S(() => T.count()), lab = await S(() => T.label());
    const btn = await S(() => !document.getElementById('digagain').hidden);
    log.push(`  delivered: count ${c} "${lab}", Dig again button shown: ${btn}`);
    if (c !== pass) fail.push(`pass ${pass}: counter ${c}, expected ${pass}`);
    if (!btn) fail.push(`pass ${pass}: no Dig again button after delivery`);
    // Shoving the delivered body must not count it again.
    await S(() => { T.grab('torso'); T.run(40, ['KeyS']); T.drop(60); });
    if (await S(() => T.count()) !== pass) fail.push(`pass ${pass}: counted twice`);
    if (pass === 1) await shot('06-delivered-1.png');
    else await shot('08-delivered-2.png');
    // R: dig again.
    await S(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' })); window.__pump(90); });
    const back = await S(() => T.pel()), btn2 = await S(() => !document.getElementById('digagain').hidden);
    const grave = await S(() => ({ progress: rg.dig.state.progress, lidOn: rg.dig.state.lidOn, buried: rg.haul.buried }));
    log.push(`  R: body back in the grave ${JSON.stringify(back)}, grave ${JSON.stringify(grave)}, count ${await S(() => T.count())}, button hidden: ${!btn2}`);
    if (back.y > -1.0) fail.push(`pass ${pass}: R didn't put the body back in the grave`);
    if (grave.progress !== 0 || !grave.lidOn || !grave.buried) fail.push(`pass ${pass}: R didn't refill the grave and close the lid`);
    if (await S(() => T.count()) !== pass) fail.push(`pass ${pass}: R changed the counter`);
    if (pass === 1) await shot('07-after-dig-again.png');
  }
  const low = await S(() => window.__low), stats = await S(() => rg.haul.system.stats);
  log.push(`drops re-grabbed: ${regrabs}; lowest part below its floor: ${(-low).toFixed(3)} m; un-stuck ${stats.unstuck}, fell through ${stats.fellThrough}`);
  if (regrabs < 5) fail.push(`only ${regrabs} re-grabs`);
  if (low < -0.08) fail.push(`a body part sank ${(-low).toFixed(2)} m below the ground/pit floor`);
  if (stats.fellThrough) fail.push('the body fell through the world');
  await browser.close(); server.close();
  console.log(log.join('\n'));
  if (fail.length) { console.error('FAIL:\n' + fail.join('\n')); process.exit(1); }
  console.log('PASS');
})();
