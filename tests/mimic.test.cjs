// The Mimic (#101): index.html?wheel=mimic. Dig the marked grave, pry the lid: it looks like a body ("Body?" wobbles).
// Checks, on three fresh pages:
//   A  carry it: it twitches (the body jolts, your view jerks); drop it and whack it twice (F): down for good; carry it to
//      the wagon: "Bodies delivered: 1".
//   B  carry it to the wagon unwoken and drop it in: a bust (still 0), it climbs out and chases (chaser:spawn kind
//      'mimic'); it grabs you, mash Space to throw it down; it gets up, grabs you again and bites: you go down.
//   C  carry it long enough (wake time shortened for the check) and it wakes in your arms and grabs you.
// Run: node tests/mimic.test.cjs [--shots .ballast/media/t101]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = process.argv.includes('--shots') ? path.resolve(process.argv[process.argv.indexOf('--shots') + 1]) : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.ogg': 'audio/ogg', '.png': 'image/png' };
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (page, fn, secs, arg) => { const end = Date.now() + secs * 1000; do { if (await page.evaluate(fn, arg)) return true; await sleep(100); } while (Date.now() < end); return false; };

// In-page helpers: aim, grab, walk while carrying, load over the wagon side (as tests/haul-passes.test.cjs does).
const HELPERS = () => {
  const P = rg.player, H = rg.haul, L = rg.layout;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frames = async (n = 2) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)); }; // the eye follows on the next frame
  const part = (n) => H.body.byName[n].rb.translation();
  window.T = {
    part,
    async place(x, z, yaw = 0, pitch = 0) { P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; P.mantle = null; await frames(); },
    aim(t) { const e = rg.eyeRay().origin; const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
    async grab() { // from where you stand, else step round it
      T.aim(part('torso')); await frames(); H.setGrab(true); await frames(3); if (H.isDragging()) return true; H.setGrab(false);
      const b = part('pelvis');
      for (const d of [1.2, 0.9, 1.6]) for (let a = 0; a < 8; a++) {
        const ang = a * Math.PI / 4, x = b.x + Math.cos(ang) * d, z = b.z + Math.sin(ang) * d;
        const inPit = Math.abs(x - L.PIT.cx) < L.PIT.hx + 0.3 && Math.abs(z - L.PIT.cz) < L.PIT.hz + 0.3;
        if (inPit && b.y > -0.5) continue;
        await T.place(x, z); T.aim(part('torso')); await frames();
        if (H.canGrab(rg.eyeRay())) { H.setGrab(true); await frames(3); if (H.isDragging()) return true; H.setGrab(false); }
      }
      return false;
    },
    async haulOut() { // out of the pit from its south rim: look up and back off
      await T.place(L.PIT.cx, L.PIT.cz + L.PIT.hz + 0.45, 0, -1); T.aim(part('torso')); await frames(); H.setGrab(true); await frames(3);
      for (let k = 0; k < 25; k++) { P.pitch = Math.min(-0.25, P.pitch + 0.04); await wait(30); }
      rg.keys.add('KeyS'); await wait(900); rg.keys.delete('KeyS');
      return H.isDragging();
    },
    async walkTo(tx, tz, pitch = -0.3, ms = 15000) {
      const end = performance.now() + ms; rg.keys.add('KeyW');
      while (performance.now() < end) { const dx = tx - P.pos.x, dz = tz - P.pos.z; if (Math.hypot(dx, dz) < 0.3) break; P.yaw = Math.atan2(-dx, -dz); P.pitch = pitch; await wait(16); }
      rg.keys.delete('KeyW'); return Math.hypot(tx - P.pos.x, tz - P.pos.z) < 0.4;
    },
    async load() { // over the wagon's west side: face the bed, lift, walk in, let go
      const W = L.WAGON;
      await T.walkTo(W.cx - W.bedW / 2 - 1.6, W.cz);
      P.yaw = -Math.PI / 2; P.pitch = -0.45; await wait(400);
      for (let k = 0; k < 40; k++) { P.yaw = -Math.PI / 2; P.pitch = Math.min(0.35, P.pitch + 0.03); await wait(25); }
      rg.keys.add('KeyW'); await wait(1300); rg.keys.delete('KeyW'); await wait(400);
      H.setGrab(false); await wait(1500);
    },
  };
};

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  let ctx = null;
  const open = async (label, video = false) => {
    ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: SHOTS ? 2 : 1, ...(SHOTS && video ? { recordVideo: { dir: SHOTS, size: { width: 960, height: 540 } } } : {}) });
    const page = await ctx.newPage();
    page.__errors = []; page.on('pageerror', (e) => page.__errors.push(e.message));
    await page.goto(`${base}/index.html?wheel=mimic&nowatch&dig=fast&pos=1.6,-3&yaw=1.5708&pitch=-0.35`);
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });
    await page.evaluate(() => { window.__ev = []; import('./web/game/events.js').then(({ gameEvents }) => {
      for (const n of ['chaser:spawn', 'crew:down', 'lid:open', 'mimic:twitch']) gameEvents.on(n, (d) => window.__ev.push({ n, kind: d.kind, outcome: d.outcome })); }); });
    await page.evaluate(HELPERS);
    await page.click('#boot .card'); await sleep(500);
    // Dig it out and pry the lid, as a player does.
    // Dig as a player does since #96: click to spin the dig wheel (?wheel=mimic makes it land there), aiming along the link first.
    await page.evaluate(() => { rg.player.yaw = 1.5708; rg.player.pitch = -0.35; window.__clk = setInterval(() => { if (!rg.dig.spinning && !rg.dig.done) rg.digClick(); }, 16); });
    const dug = await until(page, () => rg.dig.done, 40); await page.evaluate(() => clearInterval(window.__clk));
    // The wheel's result banner, while it shows.
    page.__banner = await page.evaluate(() => { const b = document.getElementById('wheelbanner'); return { shown: !b.hidden, text: b.textContent, cls: b.className, anim: getComputedStyle(b).animationName }; });
    if (label === 'A') await shot(page, '0-wheel-says-body.png');
    await page.keyboard.down('KeyE'); const pried = await until(page, () => !rg.dig.state.lidOn, 15); await page.keyboard.up('KeyE');
    check(dug && pried, `${label}: the marked grave digs out and the lid comes off`);
    return page;
  };
  // Over the shoulder for the picture only (shows the crew member); play stays first person, where the eye ray aims.
  const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true });
    await page.evaluate(() => { rg.setCam('ots'); rg.updateCamera(); }); await sleep(250);
    await page.screenshot({ path: path.join(SHOTS, name) }); await page.evaluate(() => rg.setCam('fp')); };
  const closeAll = async (page, label, videoName) => {
    check(page.__errors.length === 0, `${label}: no page errors (${page.__errors.join('; ')})`);
    const v = page.video(); await ctx.close();
    if (v && videoName) fs.renameSync(await v.path(), path.join(SHOTS, videoName));
  };

  try {
    // ---------- A: twitches, two whacks, then it's a plain body worth +1 ----------
    let page = await open('A', true);
    const A = await page.evaluate(() => ({ phase: rg.mimic.state?.phase, ev: window.__ev.find((e) => e.n === 'lid:open')?.outcome, buried: rg.haul.buried }));
    check(A.phase === 'asleep' && !A.buried, `A: a body lies in the coffin (the Mimic, asleep: ${A.phase})`);
    const bn = page.__banner;
    check(bn.shown && bn.text === 'Body?' && bn.anim === 'mimicwobble', `A: the wheel's result reads "Body?" with a wobble (${JSON.stringify(bn)})`);
    check(A.ev === 'mimic', 'A: lid:open says mimic');
    await shot(page, '1-body-question.png');
    check(await page.evaluate(() => T.haulOut()), 'A: you pick it up and haul it out of the grave');
    // Carry it about for a while (wake time pushed out so this part sees twitches, not the wake-up).
    await page.evaluate(() => { rg.mimic._debug.st.wakeAt = 60; });
    const tw = await page.evaluate(async () => {
      const yaws = []; let jerks = 0, last = rg.player.yaw; const t0 = performance.now(), before = rg.mimic.state.twitches;
      const L = rg.layout, x = L.GRAVE.cx + 4, z = L.GRAVE.cz + 3;
      const walking = T.walkTo(x, z, -0.3, 6000);
      while (performance.now() - t0 < 15000 && rg.mimic.state.twitches - before < 2) { await new Promise((r) => setTimeout(r, 16)); } // game time runs slow on a slow page
      await walking;
      return { twitches: rg.mimic.state.twitches - before, secs: (performance.now() - t0) / 1000, carrying: rg.haul.isDragging(), ev: window.__ev.filter((e) => e.n === 'mimic:twitch').length };
    });
    check(tw.twitches >= 2 && tw.ev >= 2, `A: carried about, it twitches now and then (${tw.twitches} twitches in ${tw.secs.toFixed(1)} s, mimic:twitch fired ${tw.ev} times)`);
    check(tw.carrying, 'A: you can keep carrying it through the twitches');
    // The view jerks: a twitch nudges your yaw and pitch.
    const jerk = await page.evaluate(() => { const y = rg.player.yaw, p = rg.player.pitch; rg.mimic._debug.twitch(); return [rg.player.yaw - y, rg.player.pitch - p]; });
    check(Math.abs(jerk[0]) > 0.03 && jerk[1] > 0.02, `A: a twitch jerks your view (yaw ${jerk[0].toFixed(2)}, pitch ${jerk[1].toFixed(2)} rad)`);
    await shot(page, '2-twitch-while-carried.png');
    // Drop it and whack it twice.
    await page.evaluate(() => rg.haul.setGrab(false)); await sleep(1500);
    await page.evaluate(async () => { const t = T.part('pelvis'); await T.place(t.x + 1.2, t.z); T.aim(T.part('pelvis')); });
    await page.keyboard.press('KeyF'); await sleep(250);
    const w1 = await page.evaluate(() => rg.mimic.state);
    check(w1.whacks === 1 && w1.phase !== 'dead', `A: one whack (F): it shrieks and curls up (${w1.phase}, ${w1.whacks} whack)`);
    await sleep(1100);
    await page.evaluate(() => T.aim(T.part('pelvis'))); await page.keyboard.press('KeyF'); await sleep(250);
    check(await page.evaluate(() => rg.mimic.state.phase === 'dead'), 'A: the second whack puts it down for good');
    await shot(page, '3-whacked-twice.png');
    // Now it's just a body: carry it to the wagon for +1.
    check(await page.evaluate(() => T.grab()), 'A: pick the body up again');
    // Over the side and let go; on a slow page the walk can stop short, so pick it up and try again (up to 3 goes).
    let delivered = false;
    for (let go = 0; go < 3 && !delivered; go++) {
      if (go > 0 && !(await page.evaluate(() => T.grab()))) break;
      await page.evaluate(() => T.load());
      delivered = await until(page, () => rg.haul.state.bodiesDelivered === 1, 4);
      if (!delivered) console.log(`  note  load ${go + 1} missed the bed: pelvis ${JSON.stringify(await page.evaluate(() => T.part('pelvis')))}`);
    }
    const lbl = await page.evaluate(() => document.getElementById('delivered')?.textContent);
    check(delivered && lbl === 'Bodies delivered: 1', `A: delivered: "${lbl}"`);
    await shot(page, '4-delivered.png');
    await closeAll(page, 'A', 'mimic-whack-and-deliver.webm');

    // ---------- B: a bust at the wagon; it climbs out, grabs you, Space throws it down; then it bites ----------
    page = await open('B');
    await page.evaluate(() => { rg.mimic.MIMIC.wakeMin = 60; rg.mimic.MIMIC.wakeMax = 60; rg.mimic._debug.st.wakeAt = 60; });
    check(await page.evaluate(() => T.haulOut()), 'B: you haul it out');
    await page.evaluate(() => T.load());
    const bust = await until(page, () => rg.mimic.state.phase === 'chase', 4);
    const B = await page.evaluate(() => ({ count: rg.haul.state.bodiesDelivered, busts: rg.mimic.state.busts, spawn: window.__ev.some((e) => e.n === 'chaser:spawn' && e.kind === 'mimic') }));
    check(bust && B.count === 0 && B.busts === 1, `B: dropped in the wagon unwoken it's a bust: the count stays at ${B.count} and it climbs out`);
    check(B.spawn, 'B: chaser:spawn fires with kind: mimic');
    await sleep(400); await shot(page, '5-bust-climbs-out.png');
    check(await until(page, () => rg.mimic.state.phase === 'grab', 10), 'B: it comes for you and grabs you');
    await page.evaluate(() => { rg.mimic._debug.st.gripT = 0; rg.mimic.MIMIC.biteAfter = 5; }); // hold the bite while the picture is taken
    await shot(page, '6-grabbed.png');
    await page.evaluate(() => { rg.mimic._debug.st.gripT = 0; rg.mimic.MIMIC.biteAfter = 8; }); // time to mash on a slow test page (3 s in the game)
    for (let i = 0; i < 16 && (await page.evaluate(() => rg.mimic.state.phase)) === 'grab'; i++) { await page.keyboard.press('Space'); await sleep(40); }
    check(await until(page, () => rg.mimic.state.phase === 'stunned', 1), 'B: mashing Space throws it down');
    check(await page.evaluate(() => !rg.threats.state.down), 'B: and you are still on your feet');
    await shot(page, '7-thrown-down.png');
    await page.evaluate(() => { rg.mimic.MIMIC.biteAfter = 3; });
    check(await until(page, () => rg.mimic.state.phase === 'grab', 12), 'B: it gets up and grabs you again');
    check(await until(page, () => !!rg.threats.state.down, 4.5), 'B: left alone it bites: you go down');
    check(await page.evaluate(() => window.__ev.some((e) => e.n === 'crew:down')), 'B: crew:down fires');
    await shot(page, '8-bitten.png');
    await closeAll(page, 'B');

    // ---------- C: it wakes in your arms after its carry time ----------
    page = await open('C');
    await page.evaluate(() => { rg.mimic._debug.st.wakeAt = 60; });
    check(await page.evaluate(() => T.haulOut()), 'C: you haul it out');
    await page.evaluate(() => { const st = rg.mimic._debug.st; st.wakeAt = st.carried + 2; }); // wakes 2 s from now (10-15 s in the game)
    const woke = await until(page, () => rg.mimic.state.phase === 'grab', 5);
    check(woke && (await page.evaluate(() => !rg.haul.isDragging())), 'C: after its carry time it wakes up in your arms and grabs you');
    const wake = await page.evaluate(() => [rg.mimic.MIMIC.wakeMin, rg.mimic.MIMIC.wakeMax]);
    check(wake[0] === 10 && wake[1] === 15, `C: in the game it wakes after ${wake[0]}-${wake[1]} s of carrying`);
    await closeAll(page, 'C');
  } catch (e) { console.log('  FAIL ' + e.message); fails++; }
  await browser.close(); server.close();
  console.log(fails ? `MIMIC FAIL (${fails})` : 'MIMIC PASS');
  process.exit(fails ? 1 : 0);
});
