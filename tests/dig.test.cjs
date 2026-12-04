// Dig check for index.html (#62, #96): the roulette dig wheel at the marked grave.
//   - the progress bar and the wheel show in reach; holding the mouse does nothing; a click spins the wheel and the
//     dirt comes out on its own while it spins (6-8 s for the whole grave); a click while it spins nudges it (stops sooner);
//   - the dirt drops in 6-8 visible steps and the heap grows;
//   - the player and the ragdoll stand on the current depth at every step (physics colliders follow the sim);
//   - at 100% a closed coffin sits at the bottom of a ~1.5 m pit and you can jump down onto it;
//   - ?dig=fast still finishes quickly in real time.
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
        // Click once to spin (nudging `nudges` times, a second apart), run until the grave's dug. Returns the seconds.
        digOut(nudges = 0, max = 30) { rg.digClick(); let f = 0, n = 0; while (!rg.dig.done && f < max * 60) { T.run(1 / 60); f++; if (n < nudges && f === 60 * (n + 1)) { rg.digClick(); n++; } } return f / 60; },
        // Auto-dig (the test stand-in) to a fraction, recording each level change.
        autoTo(frac) { const seen = [], tops = []; let last = rg.dig.state.level, t = 0; rg.dig.setHeld('t', true);
          while (rg.dig.state.progress < frac && t < 60 * 60) { T.run(1 / 60); t++; if (rg.dig.state.level !== last) { seen.push(+(t / 60).toFixed(2)); tops.push(rg.dig.fillTop()); last = rg.dig.state.level; } }
          rg.dig.setHeld('t', false); return { seen, tops }; },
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

    // Holding the mouse at the grave does nothing: the wheel is clicks.
    const held = await page.evaluate(() => { T.hold(true); T.run(2); T.hold(false); return rg.dig.state.progress; });
    check(held === 0, 'holding the mouse at the grave does not dig (a click spins the wheel)');
    // One click: the wheel spins and the dirt comes out on its own, in steps.
    const spin = await page.evaluate(() => {
      const c = rg.digClick(); const seen = []; let last = rg.dig.state.level, t = 0, tops = [];
      for (; t < 2.5 * 60; t++) { T.run(1 / 60); if (rg.dig.state.level !== last) { seen.push(+(t / 60).toFixed(2)); tops.push(rg.dig.fillTop()); last = rg.dig.state.level; } }
      rg.updateHaulHud();
      return { c, spinning: rg.dig.state.wheel.spinning, p: rg.dig.state.progress, seen, tops, wheel: !document.getElementById('digwheel').hidden, label: document.getElementById('diglabel').textContent };
    });
    check(spin.c === 'spin' && spin.spinning && spin.wheel, `a click at the grave spins the wheel, shown on screen ("${spin.label}")`);
    check(spin.p > 0.25 && spin.p < 0.5 && spin.seen.length >= 2 && spin.tops.every((t, i) => i === 0 || t < spin.tops[i - 1]),
      `with no more clicks the dirt comes out on its own: ${(spin.p * 100).toFixed(0)}% after 2.5 s, dropping in steps at ${spin.seen.join(', ')} s`);
    if (shots) { await page.waitForTimeout(100); await page.screenshot({ path: path.join(shots, '0b_wheel_spinning.png') }); }
    const nudge = await page.evaluate(() => { const left0 = rg.dig.state.wheel.left; const c = rg.digClick(); return { c, left0, left1: rg.dig.state.wheel.left }; });
    check(nudge.c === 'nudge' && nudge.left1 < nudge.left0 * 0.85, `a click while it spins nudges it: ${nudge.left0.toFixed(1)} s left -> ${nudge.left1.toFixed(1)} s`);
    const land = await page.evaluate(async () => { let t = 0; while (!rg.dig.done && t < 20 * 60) { T.run(1 / 60); t++; } rg.updateHaulHud();
      const { OUTCOME_INFO } = await import('./web/game/digWheel.js'); // the banner each outcome shows (a Mimic says "Body?")
      return { done: rg.dig.done, outcome: rg.dig.state.outcome, want: OUTCOME_INFO[rg.dig.state.outcome]?.banner, banner: document.getElementById('wheelbanner').textContent, shown: !document.getElementById('wheelbanner').hidden }; });
    check(land.done && !!land.outcome && land.shown && land.banner === land.want, `it stops with the grave dug, on ${land.outcome}: "${land.banner}" shown big`);
    // A fresh grave, auto-dug (the test stand-in) to about 70%, for the step count and the footing checks.
    const first = await page.evaluate(() => {
      rg.digAgain(); rg.setGraveType('plain'); T.atRim(); T.run(0.1);
      const { seen, tops } = T.autoTo(0.7);
      return { seen, tops, at: rg.dig.state.progress, level: rg.dig.state.level, heap: rg.dig.heapH(), mound: rg.dig.moundH() };
    });
    check(first.level >= 4 && first.seen.length >= 1 && first.tops.every((t, i) => i === 0 || t < first.tops[i - 1]), `the fill dropped in steps (level ${first.level} now) (tops ${first.tops.map((t) => t.toFixed(2)).join(', ')})`);
    check(first.heap > 0.2 && first.mound === 0, `spoil heap growing (${first.heap.toFixed(2)} m), grave mound gone`);
    if (shots) { await page.waitForTimeout(200); await page.screenshot({ path: path.join(shots, '1_halfway.png') }); }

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
      const t0 = rg.dig.state.progress; T.atRim();
      const secs = T.digOut();
      T.run(2);
      let minY = 1e9; for (const p of rg.haul.body.parts) minY = Math.min(minY, p.rb.translation().y - p.radius);
      return { from: t0, secs, done: rg.dig.done, level: rg.dig.state.level, coffinTop: rg.dig.coffinTop, bodyMin: minY, fill: rg.digView && !rg.dig.fillTop(), heap: rg.dig.heapH(),
               bar: !document.getElementById('dig').hidden, fell: rg.haul.system.stats.fellThrough };
    });
    check(done.done && done.secs < 9, `one spin finished it from ${(done.from * 100).toFixed(0)}% in ${done.secs.toFixed(1)} s`);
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

  // ---- a full dig, start to coffin: one spin, and with nudges (game time) ----
  {
    const { page, errors } = await open('');
    const times = await page.evaluate(() => {
      const out = {};
      for (const n of [0, 1, 3]) { rg.digAgain(); rg.setGraveType('plain'); T.atRim(); T.run(0.1); out[n] = T.digOut(n); }
      return out;
    });
    console.log(`  full dig: one spin ${times[0].toFixed(1)} s, 1 nudge ${times[1].toFixed(1)} s, 3 nudges ${times[3].toFixed(1)} s (hold-to-dig was 20 s)`);
    check(times[0] >= 6 && times[0] <= 8, `one spin digs the whole grave in ${times[0].toFixed(1)} s (6-8 s)`);
    check(times[3] < times[1] && times[1] < times[0], 'nudges stop it sooner (a small say in where it lands)');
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
        dug: (() => { at(L.cx, L.cz, 0, 0); rg.digClick(); T.run(2); return rg.dig.state.progress; })(),
      };
    });
    check(r.overAhead && r.overSide && r.overAway, `standing over the grave digs whichever way you face (${r.overAhead}/${r.overSide}/${r.overAway})`);
    check(r.nearRim && r.farRim && r.endRim, `digs from either long side and the end, facing the grave, looking ahead (${r.nearRim}/${r.farRim}/${r.endRim})`);
    check(r.onHeap, 'digs standing on the spoil-heap side');
    check(!r.rimFacingAway && !r.tooFar && !r.skyward, `no dig facing away, 3 m off, or looking at the sky (${r.rimFacingAway}/${r.tooFar}/${r.skyward})`);
    check(r.dug > 0.05, `a click over the grave, looking ahead, spins the wheel and digs (${Math.round(r.dug * 100)}% in 2 s)`);
    check(errors.length === 0, `no page errors (${errors.join('; ')})`);
    await page.close();
  }

  // ---- ?dig=fast: a few clicks in real time ----
  {
    const { page, errors } = await open('?dig=fast&calm&nowatch', shots ? { recordVideo: { dir: shots, size: { width: 960, height: 540 } } } : {});
    const sec = await page.evaluate(() => rg.dig.p.seconds);
    check(Math.abs(sec - 3) < 0.01, `?dig=fast scales the dig to ${sec} s`);
    await page.evaluate(() => { T.atRim(); rg.player.pos.x += 0.6; rg.player.pos.z += 0.4; rg.player.pitch = -0.8; });
    const t0 = Date.now();
    await page.waitForFunction(() => { if (!rg.dig.spinning) rg.digClick(); return rg.dig.done; }, null, { timeout: 40000, polling: 30 });
    const real = (Date.now() - t0) / 1000;
    check(real < 30, `real-time fast dig (one short spin) took ${real.toFixed(1)} s`);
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
