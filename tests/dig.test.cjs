// Dig check for index.html (#62, timing game after playtest 2): at the marked grave a marker sweeps a bar;
//   - a click in the gold zone takes a full shovel, a mistimed click half (and fumbles), no click nothing;
//   - good clickers dig the grave in about half the time of button-mashers, in about 10 s;
//   - walking away keeps the progress; the dirt drops in 6-8 steps down to a closed coffin;
//   - the player and the ragdoll stand on the current depth (physics colliders follow the sim);
//   - ?dig=fast needs 2 shovels.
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

  // ---- the timing game: good / bad / missed clicks, keep progress, perfect vs mashing, footing ----
  {
    const { page, errors } = await open('');
    await page.evaluate(() => {
      // Click helpers: good = wait for the marker to reach the middle of the gold zone; mash = click the moment you can.
      T.rig = () => rg.haul.rig;
      T.good = () => { for (let i = 0; i < 600; i++) { const r = T.rig(); if (r && r.active && r.swing === 0 && rg.dig.inZone(r) && r.t >= r.zone + rg.dig.p.zoneW / 2) break; T.run(1 / 60); } rg.haul.shovel(); T.run(1 / 60); return rg.haul.lastShovel; };
      T.mash = () => { for (let i = 0; i < 600; i++) { const r = T.rig(); if (r && r.active && r.swing === 0) break; T.run(1 / 60); } rg.haul.shovel(); T.run(1 / 60); return rg.haul.lastShovel; };
      T.timeTo = (how) => { let n = 0; const t0 = performance.now(); let secs = 0;
        while (!rg.dig.done && n < 200) { const before = rg.dig.state.progress; const steps0 = T._steps; T[how](); n++; } return n; };
    });
    const s0 = await page.evaluate(() => ({ ...rg.dig.state, players: undefined, steps: rg.dig.steps, shovels: rg.dig.p.shovels, buried: rg.haul.buried, top: rg.dig.fillTop() }));
    check(s0.progress === 0 && s0.level === 0 && s0.lidOn && s0.buried && s0.top === 0, 'starts undug, body buried in the closed coffin');
    check(s0.steps >= 6 && s0.steps <= 8 && s0.shovels === 12, `${s0.steps} steps, ${s0.shovels} full shovels to the coffin`);
    const far = await page.evaluate(() => { const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx + 5, 0, L.cz + 5); T.run(0.2); for (let i = 0; i < 5; i++) { rg.haul.shovel(); T.run(0.3); }
      return { p: rg.dig.state.progress, bar: !document.getElementById('dig').hidden }; });
    check(far.p === 0, 'clicking away from the grave does not dig');
    // At the grave: the sweep bar shows and the marker moves.
    const at = await page.evaluate(() => { T.atRim(); T.run(0.1); const a = T.rig().t; T.run(0.3); const b = T.rig().t; return { a, b, active: T.rig().active }; });
    await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    const hud = await page.evaluate(() => ({ bar: !document.getElementById('dig').hidden, sweep: !document.getElementById('digsweep').hidden, label: document.getElementById('diglabel').textContent }));
    check(at.active && at.b > at.a && hud.bar && hud.sweep && /gold/.test(hud.label), `at the grave the sweep bar shows and the marker runs ("${hud.label}")`);
    if (shots) await page.screenshot({ path: path.join(shots, '0_at_the_grave_sweep_bar.png') });
    // One good click = a full shovel, one bad = half, a click mid-swing doesn't count, running off the end = nothing.
    const clicks = await page.evaluate(() => {
      const N = rg.dig.p.shovels, out = {};
      let p0 = rg.dig.state.progress; out.good = T.good(); out.goodGain = (rg.dig.state.progress - p0) * N;
      p0 = rg.dig.state.progress; rg.haul.shovel(); T.run(1 / 60); out.duringSwing = rg.haul.lastShovel; out.swingGain = (rg.dig.state.progress - p0) * N;
      p0 = rg.dig.state.progress; out.bad = T.mash(); out.badGain = (rg.dig.state.progress - p0) * N; out.badSwing = T.rig().swing;
      for (let i = 0; i < 300 && T.rig().swing > 0; i++) T.run(1 / 60);
      p0 = rg.dig.state.progress; T.run(1.3); out.miss = T.rig().last; out.missGain = (rg.dig.state.progress - p0) * N;
      return out;
    });
    check(clicks.good === 'good' && Math.abs(clicks.goodGain - 1) < 1e-6, 'a click in the gold zone takes a full shovel');
    check(clicks.duringSwing === null && clicks.swingGain === 0, 'a click while the shovel is swinging does nothing');
    check(clicks.bad === 'bad' && Math.abs(clicks.badGain - 0.5) < 1e-6 && clicks.badSwing > 0.6, `a mistimed click takes half a shovel and fumbles (${clicks.badSwing.toFixed(2)} s)`);
    check(clicks.miss === 'miss' && clicks.missGain === 0, 'letting the marker run off the end takes nothing');
    // Streak: good clicks in a row make the marker quicker.
    const streak = await page.evaluate(() => { const r = T.rig(); const s0 = rg.dig.sweepFor(r); T.good(); T.good(); T.good(); return { s0, s3: rg.dig.sweepFor(r), n: r.streak }; });
    check(streak.n === 3 && streak.s3 < streak.s0 * 0.8, `three good clicks in a row: the marker crosses in ${streak.s3.toFixed(2)} s instead of ${streak.s0.toFixed(2)} s`);
    if (shots) { await page.evaluate(() => new Promise((r) => setTimeout(r, 120))); await page.screenshot({ path: path.join(shots, '1_full_shovel_streak.png') }); }
    // Walk away: progress kept, marker stops; back again, carry on.
    const away = await page.evaluate(() => {
      const P = rg.player, L = rg.layout.PIT, p = rg.dig.state.progress;
      P.pos.set(L.cx + 5, 0, L.cz + 4); T.run(3); const kept = rg.dig.state.progress, active = T.rig().active;
      T.atRim(); T.run(0.2); return { p, kept, active, back: T.rig().active, steps: rg.dig.state.level };
    });
    check(away.kept === away.p && !away.active && away.back, `walking away keeps the grave at ${(away.p * 100).toFixed(0)}%; back at it the marker runs again`);
    // Footing on the current fill, for the player and the ragdoll.
    const foot = await page.evaluate(() => {
      while (rg.dig.state.level < 3) T.good();
      const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx, 0.5, L.cz); P.vel.set(0, 0, 0); T.run(1.5);
      const y = P.pos.y, top = rg.dig.fillTop();
      const H = rg.haul; H.body.unlock(); H.body.reset({ x: H.spawn.pos.x, y: 0.6, z: L.cz }, H.spawn.rot);
      for (let i = 0; i < 150; i++) H.step(rg.eyeRay());
      let minY = 1e9; for (const p of H.body.parts) minY = Math.min(minY, p.rb.translation().y - p.radius);
      return { y, top, minY };
    });
    check(Math.abs(foot.y - foot.top) < 0.02, `standing in the half-dug pit on the current fill (feet ${foot.y.toFixed(2)}, fill ${foot.top.toFixed(2)})`);
    check(foot.minY > foot.top - 0.06 && foot.minY < foot.top + 0.3, `ragdoll dropped in rests on the current fill (lowest ${foot.minY.toFixed(2)})`);
    // Finish; the dropped-in body follows the dirt down onto the coffin lid.
    const done = await page.evaluate(() => {
      T.atRim(); while (!rg.dig.done) T.good(); T.run(2);
      let minY = 1e9; for (const p of rg.haul.body.parts) minY = Math.min(minY, p.rb.translation().y - p.radius);
      return { done: rg.dig.done, coffinTop: rg.dig.coffinTop, bodyMin: minY, fell: rg.haul.system.stats.fellThrough, bar: !document.getElementById('dig').hidden };
    });
    check(done.done && done.coffinTop < -0.9 && done.coffinTop > -1.2, `coffin exposed: lid at ${done.coffinTop.toFixed(2)} m`);
    check(done.bodyMin > done.coffinTop - 0.06 && done.fell === 0, `the ragdoll followed the dirt down onto the coffin lid (lowest ${done.bodyMin.toFixed(2)})`);
    await page.evaluate(() => { const H = rg.haul; H.body.reset(H.spawn.pos, H.spawn.rot); H.body.lock(); });
    const jump = await page.evaluate(() => { const P = rg.player; T.atRim(); P.yaw = 0; rg.keys.add('KeyW'); T.run(0.6); rg.keys.delete('KeyW'); T.run(1); return P.pos.y; });
    check(Math.abs(jump - done.coffinTop) < 0.02, `walked off the rim and landed on the coffin (feet ${jump.toFixed(2)})`);
    if (shots) {
      await page.evaluate(() => { const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx + 0.4, 0, L.cz + L.hz + 0.55); P.yaw = 0.15; P.pitch = -1.05; rg.setCam('fp'); T.run(0.05); });
      await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, '3_coffin_exposed.png') });
    }
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }

  // ---- good diggers finish in about half the time of button-mashers ----
  {
    const race = {};
    for (const how of ['good', 'mash']) {
      const { page } = await open('');
      race[how] = await page.evaluate((how) => {
        const r0 = () => rg.haul.rig, zw = rg.dig.p.zoneW;
        T.atRim(); let frames = 0, clicks = 0;
        while (!rg.dig.done && frames < 60 * 120) {
          const r = r0();
          if (r && r.active && r.swing === 0 && (how === 'mash' || (rg.dig.inZone(r) && r.t >= r.zone + zw / 2))) { rg.haul.shovel(); clicks++; }
          T.run(1 / 60); frames++;
        }
        return { secs: frames / 60, clicks };
      }, how);
      await page.close();
    }
    check(race.good.secs <= 12, `clicking in the gold every time: grave dug in ${race.good.secs.toFixed(1)} s (${race.good.clicks} clicks)`);
    check(race.good.secs / race.mash.secs <= 0.6, `mashing the button: ${race.mash.secs.toFixed(1)} s (${race.mash.clicks} clicks), so good timing takes ${(100 * race.good.secs / race.mash.secs).toFixed(0)}% of the time`);
  }

  // ---- ?dig=fast, played in real time with clicks timed on screen ----
  {
    const { page, errors } = await open('?dig=fast', shots ? { recordVideo: { dir: shots, size: { width: 960, height: 540 } } } : {});
    check(await page.evaluate(() => rg.dig.p.shovels) === 2, '?dig=fast needs 2 full shovels');
    await page.evaluate(() => { T.atRim(); rg.player.pos.x += 0.6; rg.player.pos.z += 0.4; rg.player.pitch = -0.8; });
    const t0 = Date.now();
    // A real-time player: watches the marker each frame and clicks in the gold (one mistimed click first, to show it).
    await page.evaluate(() => new Promise((done) => { let first = true;
      const tick = () => { const r = rg.haul.rig, zw = rg.dig.p.zoneW;
        if (r && r.active && r.swing === 0 && (first ? r.t > 0.1 && r.t < r.zone - 0.05 : rg.dig.inZone(r) && r.t >= r.zone + zw / 2)) { rg.haul.shovel(); first = false; }
        if (rg.dig.done) setTimeout(done, 1200); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick); }));
    const real = (Date.now() - t0) / 1000 - 1.2;
    check(real > 0.5 && real < 12, `real-time fast dig took ${real.toFixed(1)} s`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    const v = page.video();
    await page.close();
    if (v && shots) fs.renameSync(await v.path(), path.join(shots, 'dig_fast_clicks.webm'));
  }
  // ---- ?dug: ready dug, lid off, body free in the coffin ----
  {
    const { page, errors } = await open('?dug');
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
