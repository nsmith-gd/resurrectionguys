// #96 check, headless, in index.html: the roulette dig wheel at the marked grave.
//   - a click at the grave spins the wheel; the dirt drops on its own in steps while it spins; the grave is dug when it stops;
//   - the result shows big ('JACKPOT: Loot!', 'Punishment: Clinger!') and the pry gives what the wheel landed on:
//     Body (a body to carry), Loot (a gold sack, not a body; banked at the wagon on its own line), Empty (no body),
//     Chaser, Clinger (the #100 monster): punishments (#108) that burst out the moment the wheel stops, lid or no lid,
//     with the body still in the coffin underneath; Mimic ("Body?", #101): no burst, it lies there like a body and waits to be carried;
//   - ?wheel=<outcome> forces the landing; segment sizes follow the weights; zero weight leaves a segment out.
// Frames are pumped by hand at 60 fps. Run: node tests/wheel.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm' };
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };
const si = process.argv.indexOf('--shots'), shots = si > 0 ? process.argv[si + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const open = async (q) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      let q = [], t = performance.now();
      window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
      window.__pump = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(t)); } };
    });
    await page.goto(`${base}/index.html${q}`);
    await page.waitForFunction(() => window.rg && window.rg.dig, null, { timeout: 40000, polling: 100 });
    await page.evaluate(async () => {
      document.getElementById('boot').hidden = true;
      const { gameEvents } = await import('/web/game/events.js');
      window.__lid = null; gameEvents.on('lid:open', (d) => { window.__lid = d; });
      const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx, 0, L.cz + L.hz + 0.6); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = -0.6; window.__pump(3);
    });
    return { page, errors };
  };

  // ---- the segments follow the weights ----
  {
    const { page, errors } = await open('?mute&nowatch');
    const segs = await page.evaluate(async () => {
      const W = await import('/web/game/digWheel.js'); const w = rg.dig.p.wheel.weights, tot = Object.values(w).reduce((a, b) => a + b, 0);
      const s = W.segments(w).map((g) => ({ id: g.id, share: (g.a1 - g.a0) / (2 * Math.PI), want: w[g.id] / tot }));
      const noChaser = W.segments({ ...w, chaser: 0 }).map((g) => g.id);
      return { s, noChaser };
    });
    check(segs.s.length === 6 && segs.s.every((g) => Math.abs(g.share - g.want) < 1e-9), `six segments sized by their weights (${segs.s.map((g) => `${g.id} ${(g.share * 100).toFixed(0)}%`).join(', ')})`);
    check(segs.noChaser.length === 5 && !segs.noChaser.includes('chaser'), 'a weight of 0 leaves that segment off the wheel');
    // An unforced spin: 6-8 s, the dirt in steps, the coffin bare when it stops, and the pry matches the landing.
    const r = await page.evaluate(() => {
      const c = rg.digClick(); const levels = []; let t = 0, last = 0;
      while (!rg.dig.done && t < 12 * 60) { window.__pump(1); t++; if (rg.dig.state.level !== last) { levels.push(+(t / 60).toFixed(1)); last = rg.dig.state.level; } }
      return { c, secs: t / 60, levels, outcome: rg.dig.state.outcome, banner: document.getElementById('wheelbanner').textContent, lidOn: rg.dig.state.lidOn };
    });
    check(r.c === 'spin' && r.secs >= 6 && r.secs <= 8, `one click spins it; the spin digs the whole grave in ${r.secs.toFixed(1)} s`);
    check(r.levels.length >= 6, `the dirt drops in ${r.levels.length} steps on its own (at ${r.levels.join(', ')} s)`);
    check(!!r.outcome && r.lidOn, `it stopped on ${r.outcome} with the closed coffin bare ("${r.banner}")`);
    if (shots) await page.screenshot({ path: path.join(shots, '01-wheel-landed.png') });
    const p = await page.evaluate(() => { rg.dig.setPry('t', true); window.__pump(150); rg.dig.setPry('t', false); window.__pump(5); return { lid: window.__lid, outcome: rg.dig.state.outcome }; });
    check(p.lid && p.lid.kind === p.outcome, `the pry gives what the wheel landed on (lid:open ${JSON.stringify(p.lid)})`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }

  // ---- each outcome, forced with ?wheel= ----
  const BANNER = { body: 'Fresh: Body!', loot: 'JACKPOT: Loot!', empty: 'Bust: Empty!', chaser: 'Punishment: Chaser!', clinger: 'Punishment: Clinger!', mimic: 'Body?' }; // #101: the Mimic passes for a body
  for (const kind of ['body', 'loot', 'empty', 'chaser', 'clinger', 'mimic']) {
    const { page, errors } = await open(`?mute&nowatch&wheel=${kind}`);
    const r = await page.evaluate(() => {
      rg.digClick(); window.__pump(90); const nudged = rg.digClick();
      let t = 0; while (!rg.dig.done && t < 12 * 60) { window.__pump(1); t++; }
      const banner = document.getElementById('wheelbanner'), shown = !banner.hidden, text = banner.textContent;
      const wheel = rg.dig.wheel; const under = wheel.landing;
      window.__pump(2); // the frame after it stops: a punishment has burst out already (#108), before anything's pressed
      return { nudged, outcome: rg.dig.state.outcome, under, shown, text, lidOn: rg.dig.state.lidOn,
        chaser: !!rg.threats.state.chaser, clinger: rg.clinger?.state?.phase ?? null };
    });
    check(r.outcome === kind && r.under === kind && r.shown && r.text === BANNER[kind], `?wheel=${kind}: lands on ${r.under} even after a nudge (${r.nudged}), shows "${r.text}"`);
    if (kind === 'chaser') check(r.lidOn && r.chaser && !r.clinger, `${kind}: it bursts out as the wheel stops, lid still on`);
    else if (kind === 'clinger') check(r.lidOn && ['leap', 'on'].includes(r.clinger) && !r.chaser, `clinger: it leaps out as the wheel stops, lid still on (${r.clinger})`);
    else check(!r.chaser && !r.clinger, `${kind}: nothing comes out${kind === 'mimic' ? ' (the Mimic passes for a body)' : ''}`);
    if (shots && ['loot', 'clinger'].includes(kind)) await page.screenshot({ path: path.join(shots, `02-${kind}-banner.png`) });
    // Pry until the lid comes off, then look at once (the Mimic gets up on a real-time timer a few seconds later).
    const lid = await page.evaluate(() => { rg.dig.setPry('t', true); for (let i = 0; i < 300 && rg.dig.state.lidOn; i++) window.__pump(1); rg.dig.setPry('t', false); window.__pump(2);
      return { lid: window.__lid, body: !rg.haul.body.locked, sack: !rg.haul.sack.locked, down: !!rg.player.downed }; });
    check(lid.lid?.kind === kind, `?wheel=${kind}: the lid opens on ${lid.lid?.kind} (outcome ${lid.lid?.outcome})`);
    if (kind !== 'empty' && kind !== 'loot') check(lid.body, `${kind}: a body lies in the coffin to carry${['chaser', 'clinger'].includes(kind) ? ' (underneath what burst out)' : ''}`);
    if (['chaser', 'clinger'].includes(kind)) check(lid.lid?.outcome === 'body' && lid.lid?.burst, `${kind}: the lid gives a body, nothing more climbs out (${JSON.stringify(lid.lid)})`);
    if (kind === 'loot') check(lid.sack && !lid.body, 'loot: a gold sack lies in the coffin, not a body');
    if (kind === 'empty') check(!lid.body, 'empty: nothing in the coffin (a dead loss)');
    const poll = async (fn, secs) => { for (let k = 0; k < secs * 5; k++) { await page.waitForTimeout(200); const v = await page.evaluate(fn); if (v) return v; } return null; }; // real-time timers
    if (kind === 'mimic') { // #101: it lies there like a body and waits to be carried (tests/mimic.test.cjs has the rest)
      check(lid.body, 'mimic: looks like a fresh body');
      await page.waitForTimeout(1500);
      const m = await page.evaluate(() => { window.__pump(60); return { phase: rg.mimic?.state?.phase, chaser: !!rg.threats.state.chaser, body: !rg.haul.body.locked }; });
      check(m.phase === 'asleep' && !m.chaser && m.body, `mimic: it doesn't get up on its own: it waits to be carried (${JSON.stringify(m)})`);
    }
    if (kind === 'loot') { // drop the sack in the wagon: banked on its own line, and a charm is offered
      const b = await page.evaluate(() => {
        const H = rg.haul, W = rg.layout.WAGON; H.sack.reset({ x: W.cx, y: 1.6, z: W.cz }, H.spawn.rot); H.sack.unlock();
        for (let i = 0; i < 240; i++) window.__pump(1);
        return [document.getElementById('delivered').textContent, document.getElementById('loot').textContent, rg.charms.open];
      });
      check(b[0] === 'Bodies delivered: 0' && b[1] === 'Loot banked: 1' && b[2], `loot: banked at the wagon ("${b[1]}", "${b[0]}"), a charm offered`);
    }
    check(errors.length === 0, `?wheel=${kind}: no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  await browser.close(); server.close();
  console.log(fails ? `WHEEL FAIL (${fails})` : 'WHEEL PASS');
  process.exit(fails ? 1 : 0);
});
