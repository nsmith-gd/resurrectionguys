// #108 check, headless, in index.html?wheel=mimic: punishments strike on landing and curse the wheel for the night.
//   - landing on the Mimic curses the wheel at once, though the Mimic itself doesn't burst (#101: it passes for a body);
//   - the HUD reads 'Curses: 1' and the Mimic slice carries a skull; on the next grave the Mimic slice is bigger (+6);
//   - curses stack, and the lid of a punishment grave still gives a body;
//   - Empty (a bust, no creature) adds a smaller curse (+3); Body and Loot add none.
// Frames are pumped by hand at 60 fps. Run: node tests/curses.test.cjs [--out <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.json': 'application/json' };
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };
const oi = process.argv.indexOf('--out'), out = oi > 0 ? process.argv[oi + 1] : null;
if (out) fs.mkdirSync(out, { recursive: true });

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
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
      window.__burst = () => gameEvents.emit('grave:burst', { grave: 'boss', kind: 'mimic', outcome: 'creature' }); // replay the stop's burst for the capture
      window.__ev = []; for (const n of ['grave:burst', 'lid:open']) gameEvents.on(n, (d) => window.__ev.push([n, d]));
      window.__stand = () => { const P = rg.player, L = rg.layout.PIT; P.downed = false; P.pos.set(L.cx, 0, L.cz + L.hz + 0.6); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = -0.6; };
      window.__stand(); window.__pump(3);
      // one grave: spin, let it stop, report what happened in the frame it stopped and the next
      window.__grave = () => {
        window.__ev = []; window.__stand();
        const share = (id) => { const s = rg.dig.wheel.segs.find((g) => g.id === id); return s ? (s.a1 - s.a0) / (2 * Math.PI) : 0; };
        const before = { mimic: share('mimic'), empty: share('empty') };
        rg.digClick(); let t = 0; while (!rg.dig.done && t < 12 * 60) { window.__pump(1); t++; }
        window.__pump(1);
        const w = rg.dig.state.wheel;
        return { outcome: rg.dig.state.outcome, lidOn: rg.dig.state.lidOn, chaser: !!rg.threats.state.chaser, ev: window.__ev.map((e) => e[0]),
          hud: document.getElementById('curses').textContent, hudShown: !document.getElementById('curses').hidden,
          curses: { ...w.curses }, count: w.curseCount, before, after: { mimic: share('mimic'), empty: share('empty') } };
      };
      // the crew deals with it and goes again: the chaser gone, the grave filled back in (curses stay)
      window.__next = () => { rg.threats._debug.st.chaser = null; const cm = rg.threats._debug.st; if (rg.threats.state.chaser) rg.threats.swing?.(); rg.digAgain(); rg.setGraveType('plain'); window.__stand(); window.__pump(3); };
    });
    return { page, errors };
  };
  const shot = async (page, n) => { if (out) { await page.evaluate(() => window.__pump(2)); await page.screenshot({ path: path.join(out, n) }); } };

  {
    const { page, errors } = await open('?mute&nowatch&wheel=mimic');
    const hud0 = await page.evaluate(() => ({ t: document.getElementById('curses').textContent, shown: !document.getElementById('curses').hidden }));
    check(hud0.shown && hud0.t === 'Curses: 0', `the HUD shows "${hud0.t}" from the start`);
    const g1 = await page.evaluate(() => window.__grave());
    // (Chaser and Clinger burst out on landing: tests/wheel.test.cjs. The Mimic, #101, doesn't: it passes for a body.)
    check(g1.outcome === 'mimic' && g1.lidOn && !g1.chaser && !g1.ev.includes('grave:burst') && !g1.ev.includes('lid:open'),
      `the Mimic doesn't burst out: it waits in the coffin, lid still on (events: ${g1.ev.join(', ') || 'none'})`);
    check(g1.hud === 'Curses: 1' && g1.count === 1 && g1.curses.mimic === 1, `the wheel is cursed: HUD "${g1.hud}", a skull on the Mimic slice`);
    check(Math.abs(g1.after.mimic - g1.before.mimic) < 1e-9, `the slice doesn't jump under the pointer as it stops (${(g1.before.mimic * 100).toFixed(1)}% still)`);
    if (out) { // the night running (as after the first click), seen over the shoulder a moment after the stop
      await page.evaluate(() => { rg.setCam('ots'); const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx - 1.3, 0, L.cz + L.hz + 2.8); P.yaw = -0.35; P.pitch = -0.2; });
      await page.evaluate(() => document.querySelector('canvas').dispatchEvent(new MouseEvent('click'))); // the night starts on the first click into the game
      await page.evaluate(() => { document.getElementById('boot').hidden = true; window.__burst(); window.__pump(30); }); // fresh from the coffin, as at the stop
      await shot(page, '1_mimic_bursts_out_on_landing.png');
      await page.evaluate(() => { rg.setCam('fp'); window.__stand(); });
    }
    // the lid of this grave still gives a body
    const lid = await page.evaluate(() => { rg.dig.setPry('t', true); for (let i = 0; i < 300 && rg.dig.state.lidOn; i++) window.__pump(1); rg.dig.setPry('t', false); window.__pump(2);
      return { lid: window.__ev.find((e) => e[0] === 'lid:open')?.[1], body: !rg.haul.body.locked }; });
    check(lid.lid?.outcome === 'mimic' && lid.body, `prying it open after: what looks like a body ("Body?") lies there (${JSON.stringify(lid.lid)})`);

    // the next grave: the Mimic slice is bigger
    await page.evaluate(() => window.__next());
    const g2pre = await page.evaluate(() => { const s = rg.dig.wheel.segs.find((g) => g.id === 'mimic'); const w = rg.dig.wheel.weights; return { share: (s.a1 - s.a0) / (2 * Math.PI), w: w.mimic, base: rg.dig.p.wheel.weights.mimic }; });
    check(g2pre.w === g2pre.base + 6 && g2pre.share > g1.before.mimic * 1.5, `next grave: the Mimic slice is bigger (weight ${g2pre.base} -> ${g2pre.w}, ${(g1.before.mimic * 100).toFixed(0)}% -> ${(g2pre.share * 100).toFixed(0)}% of the wheel)`);
    // show the wheel at the grave, before spinning (it comes up when you're in reach)
    await page.evaluate(() => window.__pump(3));
    const wheelUp = await page.evaluate(() => !document.getElementById('digwheel').hidden);
    check(wheelUp, 'the wheel is up at the grave for the next dig');
    await shot(page, '2_next_grave_mimic_slice_bigger_curses_1.png');
    const g2 = await page.evaluate(() => window.__grave());
    check(g2.hud === 'Curses: 2' && g2.curses.mimic === 2, `curses stack: "${g2.hud}"`);
    await page.evaluate(() => window.__next());
    const w3 = await page.evaluate(() => rg.dig.wheel.weights.mimic);
    check(w3 === g2pre.base + 12, `two curses, +12 on the Mimic slice (${w3})`);
    await shot(page, '3_two_curses.png');
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  for (const [kind, add] of [['empty', 3], ['body', 0], ['loot', 0], ['chaser', 6], ['clinger', 6]]) {
    const { page, errors } = await open(`?mute&nowatch&wheel=${kind}`);
    const g = await page.evaluate(() => window.__grave());
    await page.evaluate(() => window.__next());
    const w = await page.evaluate((k) => ({ now: rg.dig.wheel.weights[k], base: rg.dig.p.wheel.weights[k] }), kind);
    const n = add ? 1 : 0;
    check(g.count === n && g.hud === `Curses: ${n}` && w.now - w.base === add,
      `${kind}: ${add ? `a curse (+${add} on its slice)` : 'no curse'}; HUD "${g.hud}"${kind === 'empty' ? ', and nothing bursts out' : ''}`);
    if (kind === 'empty') check(!g.ev.includes('grave:burst') && !g.chaser, 'empty: a bust, no creature');
    check(errors.length === 0, `${kind}: no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  await browser.close(); server.close();
  console.log(fails ? `CURSES FAIL (${fails})` : 'CURSES PASS');
  process.exit(fails ? 1 : 0);
});
