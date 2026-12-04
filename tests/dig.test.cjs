// Dig check for index.html (#62): hold left mouse at the marked grave.
//   - the progress bar shows in reach; holding fills it, the dirt drops in 6-8 visible steps and the heap grows;
//   - letting go keeps the progress; coming back carries on from there;
//   - the player and the ragdoll stand on the current depth at every step (physics colliders follow the sim);
//   - at 100% a closed coffin sits at the bottom of a ~1.5 m pit and you can jump down onto it;
//   - full time ~20 s by default, ~3 s with ?dig=fast.
// Run: node tests/dig.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const si = process.argv.indexOf('--shots'), shots = si > 0 ? process.argv[si + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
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
  const open = async (q, opts = {}) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...opts });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html${q}`);
    await page.waitForFunction(() => window.rg && window.rg.dig, null, { timeout: 40000, polling: 100 });
    await page.evaluate(() => {
      document.getElementById('boot').hidden = true;
      const P = rg.player, L = rg.layout.PIT;
      // T: drive the sim by hand (host steps at 60 Hz, the walker at 120 Hz).
      window.T = {
        atRim() { P.pos.set(L.cx, 0, L.cz + L.hz + 0.7); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = -0.75; P.mantle = null; rg.updateCamera(); },
        hold(v) { rg.haul.setGrab(v); },
        run(secs) { for (let i = 0; i < Math.round(secs * 60); i++) { rg.step(1 / 120); rg.step(1 / 120); rg.updateCamera(); rg.haul.tick(1 / 60, rg.eyeRay()); rg.digView.update(); } },
      };
    });
    return { page, errors };
  };

  // ---- default speed: steps, keep progress, footing ----
  {
    const { page, errors } = await open('');
    const s0 = await page.evaluate(() => ({ ...rg.dig.state, steps: rg.dig.steps, seconds: rg.dig.p.seconds, buried: rg.haul.buried, top: rg.dig.fillTop() }));
    check(s0.progress === 0 && s0.level === 0 && s0.lidOn && s0.buried && s0.top === 0, `starts undug, body buried in the closed coffin (${JSON.stringify(s0)})`);
    check(s0.steps >= 6 && s0.steps <= 8 && Math.abs(s0.seconds - 20) < 0.01, `${s0.steps} steps over ${s0.seconds} s`);
    // Out of reach: no bar, holding does nothing.
    const far = await page.evaluate(() => { T.hold(true); T.run(1); T.hold(false); return { p: rg.dig.state.progress, bar: !document.getElementById('dig').hidden }; });
    check(far.p === 0, 'holding the mouse far from the grave does not dig');
    await page.evaluate(() => { T.atRim(); T.run(0.1); rg.haul.tick(0, rg.eyeRay()); });
    await page.evaluate(() => window.requestAnimationFrame(() => {}));
    await page.waitForTimeout(300);
    const inReach = await page.evaluate(() => ({ can: rg.canDig(rg.eyeRay()), bar: !document.getElementById('dig').hidden, label: document.getElementById('diglabel').textContent }));
    check(inReach.can && inReach.bar && /dig/i.test(inReach.label), `at the grave the bar shows ("${inReach.label}")`);
    if (shots) await page.screenshot({ path: path.join(shots, '0_at_the_grave.png') });

    // Hold for 9 s, recording each level change; then let go for 3 s.
    const first = await page.evaluate(() => {
      const seen = [], tops = []; let last = rg.dig.state.level;
      T.hold(true);
      for (let i = 0; i < 9 * 60; i++) { T.run(1 / 60); const s = rg.dig.state; if (s.level !== last) { seen.push(+(i / 60).toFixed(2)); tops.push(rg.dig.fillTop()); last = s.level; } }
      T.hold(false);
      const at = rg.dig.state.progress; T.run(3); const after = rg.dig.state.progress;
      return { seen, tops, at, after, level: rg.dig.state.level, heap: rg.dig.heapH(), mound: rg.dig.moundH() };
    });
    check(Math.abs(first.at - 9 / 20) < 0.02, `9 s of holding = ${(first.at * 100).toFixed(0)}% (about 45%)`);
    check(first.after === first.at, `letting go keeps the progress (${(first.after * 100).toFixed(0)}% after 3 s away)`);
    check(first.seen.length === first.level && first.tops.every((t, i) => i === 0 || t < first.tops[i - 1]), `the fill dropped in ${first.seen.length} steps so far at ${first.seen.join(', ')} s (tops ${first.tops.map((t) => t.toFixed(2)).join(', ')})`);
    check(first.heap > 0.2 && first.mound === 0, `spoil heap growing (${first.heap.toFixed(2)} m), grave mound gone`);
    if (shots) { await page.waitForTimeout(200); await page.screenshot({ path: path.join(shots, '1_halfway_let_go.png') }); }

    // Walk away and back, then stand in the half-dug pit: on the current fill.
    const foot = await page.evaluate(() => {
      const P = rg.player, L = rg.layout.PIT;
      P.pos.set(L.cx + 5, 0, L.cz + 4); T.run(1); T.atRim();
      P.pos.set(L.cx, 0.5, L.cz); P.vel.set(0, 0, 0); T.run(1.5);
      return { y: P.pos.y, top: rg.dig.fillTop() };
    });
    check(Math.abs(foot.y - foot.top) < 0.02, `standing in the half-dug pit on the current fill (feet ${foot.y.toFixed(2)}, fill ${foot.top.toFixed(2)})`);
    // The ragdoll lands on the current fill too (dropped in for the check; normally it waits in the coffin).
    const rag = await page.evaluate(() => {
      const H = rg.haul, L = rg.layout.PIT, Q = H.spawn.rot;
      H.body.unlock(); H.body.reset({ x: H.spawn.pos.x, y: 0.6, z: L.cz }, Q);
      for (let i = 0; i < 150; i++) H.step(rg.eyeRay());
      let minY = 1e9; for (const p of H.body.parts) minY = Math.min(minY, p.rb.translation().y - p.radius);
      return { minY, top: rg.dig.fillTop() };
    });
    check(rag.minY > rag.top - 0.06 && rag.minY < rag.top + 0.3, `ragdoll dropped in rests on the current fill (lowest part ${rag.minY.toFixed(2)}, fill ${rag.top.toFixed(2)})`);

    // Climb out, come back and finish; the body follows the fill down level by level.
    const done = await page.evaluate(() => {
      const t0 = rg.dig.state.progress; T.atRim(); T.hold(true);
      let secs = 0, lowest = []; let last = rg.dig.state.level;
      while (!rg.dig.done && secs < 30) {
        T.run(0.5); secs += 0.5;
        if (rg.dig.state.level !== last) { last = rg.dig.state.level; }
      }
      T.hold(false); T.run(2);
      let minY = 1e9; for (const p of rg.haul.body.parts) minY = Math.min(minY, p.rb.translation().y - p.radius);
      return { from: t0, secs, done: rg.dig.done, level: rg.dig.state.level, coffinTop: rg.dig.coffinTop, bodyMin: minY, fill: rg.digView && !rg.dig.fillTop(), heap: rg.dig.heapH(),
               bar: !document.getElementById('dig').hidden, fell: rg.haul.system.stats.fellThrough };
    });
    check(done.done && Math.abs(done.secs - (1 - done.from) * 20) <= 0.6, `finished from ${(done.from * 100).toFixed(0)}% in ${done.secs} s more`);
    check(done.coffinTop < -0.9 && done.coffinTop > -1.2, `coffin exposed: lid at ${done.coffinTop.toFixed(2)} m, pit floor ${(-1.45).toFixed(2)} m`);
    check(done.bodyMin > done.coffinTop - 0.06 && done.fell === 0, `the ragdoll followed the dirt down and lies on the coffin lid, never fell through (lowest ${done.bodyMin.toFixed(2)})`);
    // Put the body back where it waits (buried in the coffin) for the rest of the check.
    await page.evaluate(() => { const H = rg.haul; H.body.reset(H.spawn.pos, H.spawn.rot); H.body.lock(); });
    // Jump down onto the coffin from the rim.
    const jump = await page.evaluate(() => {
      const P = rg.player, L = rg.layout.PIT; T.atRim(); P.yaw = 0; rg.keys.add('KeyW'); T.run(0.6); rg.keys.delete('KeyW'); T.run(1);
      return { y: P.pos.y, x: P.pos.x, z: P.pos.z };
    });
    check(Math.abs(jump.y - done.coffinTop) < 0.02, `walked off the rim and landed on the coffin (feet ${jump.y.toFixed(2)})`);
    if (shots) {
      await page.evaluate(() => { const P = rg.player; P.pitch = -1.0; rg.setCam('ots'); T.run(0.05); });
      await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, '3_standing_on_the_coffin.png') });
      await page.evaluate(() => { const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx + 0.4, 0, L.cz + L.hz + 0.55); P.yaw = 0.15; P.pitch = -1.05; rg.setCam('fp'); T.run(0.05); });
      await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, '2_coffin_exposed.png') });
    }
    // Climb back out (jump + push into the wall).
    const out = await page.evaluate(() => { const P = rg.player; P.yaw = Math.PI; rg.keys.add('KeyW'); rg.keys.add('Space'); T.run(1.2); rg.keys.clear(); T.run(0.5); return P.pos.y; });
    check(out > -0.01, `climbs back out of the pit (feet ${out.toFixed(2)})`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }

  // ---- #73: dig from wherever you'd stand at the grave, looking ahead, not only aiming down ----
  {
    const { page, errors } = await open('');
    const r = await page.evaluate(() => {
      const P = rg.player, L = rg.layout.PIT, H = rg.dig.heap;
      const at = (x, z, yaw, pitch = -0.1) => { P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; P.mantle = null; rg.updateCamera(); return rg.canDig(rg.eyeRay()); };
      // yaw 0 faces -z, PI faces +z, PI/2 faces -x.
      return {
        overAhead: at(L.cx, L.cz, 0, 0), overSide: at(L.cx + L.hx * 0.6, L.cz, Math.PI / 2, -0.2), overAway: at(L.cx, L.cz, Math.PI, 0),
        nearRim: at(L.cx, L.cz + L.hz + 0.5, 0), farRim: at(L.cx, L.cz - L.hz - 0.5, Math.PI), endRim: at(L.cx + L.hx + 0.6, L.cz, Math.PI / 2),
        onHeap: at(H.cx, H.cz, Math.PI), rimFacingAway: at(L.cx, L.cz + L.hz + 0.5, Math.PI), tooFar: at(L.cx, L.cz + L.hz + 3, 0),
        skyward: at(L.cx, L.cz, 0, 1.0),
        dug: (() => { at(L.cx, L.cz, 0, 0); T.hold(true); T.run(2); T.hold(false); return rg.dig.state.progress; })(),
      };
    });
    check(r.overAhead && r.overSide && r.overAway, `standing over the grave digs whichever way you face (${r.overAhead}/${r.overSide}/${r.overAway})`);
    check(r.nearRim && r.farRim && r.endRim, `digs from either long side and the end, facing the grave, looking ahead (${r.nearRim}/${r.farRim}/${r.endRim})`);
    check(r.onHeap, 'digs standing on the spoil-heap side');
    check(!r.rimFacingAway && !r.tooFar && !r.skyward, `no dig facing away, 3 m off, or looking at the sky (${r.rimFacingAway}/${r.tooFar}/${r.skyward})`);
    check(r.dug > 0.05, `holding over the grave, looking ahead, digs (${Math.round(r.dug * 100)}% in 2 s)`);
    check(errors.length === 0, `no page errors (${errors.join('; ')})`);
    await page.close();
  }

  // ---- ?dig=fast: about 3 s, the steps seen in real time ----
  {
    const { page, errors } = await open('?dig=fast&calm&nowatch', shots ? { recordVideo: { dir: shots, size: { width: 960, height: 540 } } } : {});
    const sec = await page.evaluate(() => rg.dig.p.seconds);
    check(Math.abs(sec - 3) < 0.01, `?dig=fast digs in ${sec} s`);
    await page.evaluate(() => { T.atRim(); rg.player.pos.x += 0.6; rg.player.pos.z += 0.4; rg.player.pitch = -0.8; rg.haul.setGrab(true); });
    const t0 = Date.now();
    await page.waitForFunction(() => rg.dig.done, null, { timeout: 30000, polling: 50 });
    const real = (Date.now() - t0) / 1000;
    await page.evaluate(() => rg.haul.setGrab(false));
    check(real > 2 && real < 12, `real-time fast dig took ${real.toFixed(1)} s (3 s of game time)`);
    await page.waitForTimeout(1500);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    const v = page.video();
    await page.close();
    if (v && shots) fs.renameSync(await v.path(), path.join(shots, 'dig_fast.webm'));
  }
  // ---- ?dug: ready dug, lid off, body free in the coffin ----
  {
    const { page, errors } = await open('?dug&calm&nowatch');
    const s = await page.evaluate(() => { T.run(2); let minY = 1e9, maxY = -1e9; for (const p of rg.haul.body.parts) { const y = p.rb.translation().y; minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      return { done: rg.dig.done, lid: rg.dig.state.lidOn, buried: rg.haul.buried, minY, maxY }; });
    check(s.done && !s.lid && !s.buried && s.maxY < -0.9, `?dug: dug out, lid off, body lying in the coffin (y ${s.minY.toFixed(2)}..${s.maxY.toFixed(2)})`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  await browser.close(); server.close();
  console.log(fails ? `DIG FAIL (${fails})` : 'DIG PASS');
  process.exit(fails ? 1 : 0);
});
