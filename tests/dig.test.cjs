// Dig check for index.html (#62, #67): timed shovel clicks at the marked grave.
//   - the progress bar and the timing meter show in reach; holding the mouse does nothing; each click is a stroke
//     judged on the meter: perfect > good > miss in dirt, a miss stumbles (the meter stops), hits in a row speed it up;
//   - the dirt drops in 6-8 visible steps and the heap grows; walking away keeps the progress;
//   - a full dig: a sharp player beats an average one, and clicking at random is slowest;
//   - the player and the ragdoll stand on the current depth at every step (physics colliders follow the sim);
//   - at 100% a closed coffin sits at the bottom of a ~1.5 m pit and you can jump down onto it;
//   - ?dig=fast still finishes in a few clicks in real time.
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
        run(secs) { for (let i = 0; i < Math.round(secs * 60); i++) { rg.step(1 / 120); rg.step(1 / 120); rg.updateCamera(); rg.haul.tick(1 / 60, rg.eyeRay()); rg.digView.update(); rg.digTiming.update(1 / 60); } },
        // Wait (up to 5 s) until a click would land as `kind`, then click. Returns the judgement.
        strokeAs(kind) { for (let i = 0; i < 300; i++) { if (!rg.digTiming.locked && rg.digTiming.judge() === kind) return rg.digClick(); T.run(1 / 60); } return 'timeout'; },
        // A player who clicks at the marker as it crosses their aim: 'sharp' aims dead centre, 'average' aims
        // within +-0.25 of it (about half land in the gold), 'random' clicks every 0.25 s without looking.
        player(kind, seed = 7) {
          let r = seed, target = null, n = 0; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
          return () => {
            const D = rg.digTiming; n++;
            if (kind === 'random') { if (n % 15 === 0) rg.digClick(); return; }
            if (D.locked) { target = null; return; }
            if (target === null) target = kind === 'sharp' ? 0.5 : 0.5 + (rnd() * 2 - 1) * 0.25;
            if (Math.abs(D.x - target) <= D.speed / D.t.sweep / 120 + 1e-9) { rg.digClick(); target = null; }
          };
        },
        digOut(kind, seed, max = 90) { const pl = T.player(kind, seed); let f = 0; while (!rg.dig.done && f < max * 60) { T.run(1 / 60); pl(); f++; } return f / 60; },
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

    // Holding the mouse at the grave does nothing now: digging is clicks.
    const held = await page.evaluate(() => { T.hold(true); T.run(2); T.hold(false); return rg.dig.state.progress; });
    check(held === 0, 'holding the mouse at the grave does not dig (clicks do)');
    // One stroke of each kind: dirt per stroke, the stumble after a miss, the streak speeding the meter up.
    const kinds = await page.evaluate(() => {
      const G = rg.dig.p.timing.gain, sec = rg.dig.p.seconds, out = {};
      for (const k of ['perfect', 'good', 'miss']) { const p0 = rg.dig.state.progress; const q = T.strokeAs(k); out[k] = { q, add: rg.dig.state.progress - p0, want: G[k] }; }
      out.lockedAfterMiss = rg.digTiming.locked; out.clickWhileLocked = rg.digClick();
      T.run(rg.dig.p.timing.stumble + 0.05); out.lockedLater = rg.digTiming.locked;
      out.speed0 = rg.digTiming.speed; for (let i = 0; i < 3; i++) T.strokeAs('good'); out.speed3 = rg.digTiming.speed; out.combo = rg.digTiming.combo;
      return out;
    });
    for (const k of ['perfect', 'good', 'miss']) check(kinds[k].q === k && Math.abs(kinds[k].add - kinds[k].want) < 1e-6, `a ${k} stroke digs ${(kinds[k].add * 100).toFixed(2)}% of the grave`);
    check(kinds.perfect.add > kinds.good.add && kinds.good.add > kinds.miss.add * 3, 'better timing pulls out more dirt (perfect > good > miss)');
    check(kinds.lockedAfterMiss && kinds.clickWhileLocked === null && !kinds.lockedLater, 'a miss: the shovel glances off and the meter stops for a moment, then carries on');
    check(kinds.speed0 === 1 && kinds.speed3 > 1.3 && kinds.combo === 3, `hits in a row speed the meter up (x${kinds.speed0} -> x${kinds.speed3.toFixed(2)} after 3 hits)`);
    if (shots) { await page.evaluate(() => { rg.updateHaulHud(); }); await page.waitForTimeout(100); await page.screenshot({ path: path.join(shots, '0b_timing_meter.png') }); }
    // Dig on to about 70%, recording each level change; then walk away for 3 s.
    const first = await page.evaluate(() => {
      rg.digAgain(); T.atRim(); T.run(0.1); // fresh grave for the step count
      const seen = [], tops = []; let last = rg.dig.state.level, t = 0;
      const pl = T.player('average', 3);
      while (rg.dig.state.progress < 0.7 && t < 60 * 60) { T.run(1 / 60); pl(); t++; const s = rg.dig.state; if (s.level !== last) { seen.push(+(t / 60).toFixed(2)); tops.push(rg.dig.fillTop()); last = s.level; } }
      const at = rg.dig.state.progress; T.run(3); const after = rg.dig.state.progress;
      return { seen, tops, at, after, level: rg.dig.state.level, heap: rg.dig.heapH(), mound: rg.dig.moundH() };
    });
    check(first.at >= 0.7 && first.at < 0.9, `clicked down to ${(first.at * 100).toFixed(0)}%`);
    check(first.after === first.at, `stopping keeps the progress (${(first.after * 100).toFixed(0)}% after 3 s)`);
    check(first.level >= 4 && first.seen.length >= 1 && first.tops.every((t, i) => i === 0 || t < first.tops[i - 1]), `the fill dropped in steps (level ${first.level} now, the last at ${first.seen.join(', ')} s) (tops ${first.tops.map((t) => t.toFixed(2)).join(', ')})`);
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
      const t0 = rg.dig.state.progress; T.atRim();
      const secs = T.digOut('average', 11);
      T.run(2);
      let minY = 1e9; for (const p of rg.haul.body.parts) minY = Math.min(minY, p.rb.translation().y - p.radius);
      return { from: t0, secs, done: rg.dig.done, level: rg.dig.state.level, coffinTop: rg.dig.coffinTop, bodyMin: minY, fill: rg.digView && !rg.dig.fillTop(), heap: rg.dig.heapH(),
               bar: !document.getElementById('dig').hidden, fell: rg.haul.system.stats.fellThrough };
    });
    check(done.done && done.secs < 15, `finished from ${(done.from * 100).toFixed(0)}% in ${done.secs.toFixed(1)} s more of clicking`);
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

  // ---- a full dig, start to coffin, for three players (game time) ----
  {
    const { page, errors } = await open('');
    const times = await page.evaluate(() => {
      const out = {};
      for (const [k, seeds] of [['sharp', [1]], ['average', [5, 9, 13, 21, 34]], ['random', [1]]]) {
        const ts = seeds.map((sd) => { rg.digAgain(); T.atRim(); T.run(0.1); return T.digOut(k, sd); });
        out[k] = ts.reduce((a, b) => a + b, 0) / ts.length;
      }
      return out;
    });
    console.log(`  full dig: sharp ${times.sharp.toFixed(1)} s, average ${times.average.toFixed(1)} s, random clicking ${times.random.toFixed(1)} s (hold-to-dig was 20 s)`);
    check(times.sharp < times.average && times.average < times.random, 'better timing digs faster: sharp < average < random clicking');
    check(times.average > 4 && times.average < 6.5, `an average player digs to the coffin in about a quarter of the old 20 s (${times.average.toFixed(1)} s)`);
    check(times.sharp < times.average * 0.7, `good timing is faster still (${times.sharp.toFixed(1)} s)`);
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
        dug: (() => { at(L.cx, L.cz, 0, 0); for (let i = 0; i < 120; i++) { T.run(1 / 60); if (!rg.digTiming.locked && rg.digTiming.judge() !== 'miss') rg.digClick(); } return rg.dig.state.progress; })(),
      };
    });
    check(r.overAhead && r.overSide && r.overAway, `standing over the grave digs whichever way you face (${r.overAhead}/${r.overSide}/${r.overAway})`);
    check(r.nearRim && r.farRim && r.endRim, `digs from either long side and the end, facing the grave, looking ahead (${r.nearRim}/${r.farRim}/${r.endRim})`);
    check(r.onHeap, 'digs standing on the spoil-heap side');
    check(!r.rimFacingAway && !r.tooFar && !r.skyward, `no dig facing away, 3 m off, or looking at the sky (${r.rimFacingAway}/${r.tooFar}/${r.skyward})`);
    check(r.dug > 0.05, `clicking in time over the grave, looking ahead, digs (${Math.round(r.dug * 100)}% in 2 s)`);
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
    await page.waitForFunction(() => { if (!rg.digTiming.locked && rg.digTiming.judge() !== 'miss') rg.digClick(); return rg.dig.done; }, null, { timeout: 40000, polling: 30 });
    const real = (Date.now() - t0) / 1000;
    check(real < 30, `real-time fast dig by clicking in the gold took ${real.toFixed(1)} s`);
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
