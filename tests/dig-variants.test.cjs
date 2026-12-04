// #69 check, headless: the kind of grave picks its dig minigame, and all of them feed the same dig progress.
//   - old grave (?grave=plain, the default): the roulette wheel (a click spins it);
//   - fresh grave (?grave=fresh): Sweet spot: hits in the moving gold patch dig a fifth each, a miss digs nothing;
//   - pauper's grave (?grave=pauper): Layers: three bars, a stop in the gold breaks a layer, a miss chips a third of it;
//   - each minigame dig is short; when it's dug the wheel gives a quick spin that decides the coffin, then the lid pries;
//   - Dig again moves the marked grave on: old -> fresh -> pauper's -> old.
// Frames are pumped by hand at 60 fps. Run: node tests/dig-variants.test.cjs [--shots <dir>]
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const open = async (q) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      let q = [], t = performance.now();
      window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
      window.__pump = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(t)); } };
    });
    await page.goto(`http://localhost:${server.address().port}/index.html${q}`);
    await page.waitForFunction(() => window.rg && window.rg.dig, null, { timeout: 40000, polling: 100 });
    await page.evaluate(() => {
      document.getElementById('boot').hidden = true;
      window.T = {
        atRim() { const P = rg.player, L = rg.layout.PIT; P.pos.set(L.cx - 0.3, 0, L.cz + L.hz + 0.9); P.vel.set(0, 0, 0); P.yaw = 0.1; P.pitch = -0.5; P.mantle = null; window.__pump(3); },
        // A player who clicks when the marker is in the gold (aim: 'hit'), or clicks at the wrong moment ('miss').
        dig(aim = 'hit', max = 20) {
          const M = rg.digMini; let t = 0, clicks = 0;
          while (!rg.dig.done && t < max * 60) { window.__pump(1); t++; if (!M.locked && M.judge() === aim) { rg.digClick(); clicks++; window.__pump(1); t++; } }
          return { secs: t / 60, clicks };
        },
        reveal() { let t = 0; while (rg.dig.spinning && t < 10 * 60) { window.__pump(1); t++; } rg.updateHaulHud(); return { secs: t / 60, outcome: rg.dig.state.outcome, banner: document.getElementById('wheelbanner').textContent }; },
        pry() { rg.dig.setPry('t', true); for (let i = 0; i < 300 && rg.dig.state.lidOn; i++) window.__pump(1); rg.dig.setPry('t', false); return !rg.dig.state.lidOn; },
      };
    });
    return { page, errors };
  };

  // ---- the old grave: the wheel ----
  {
    const { page, errors } = await open('?mute&nowatch');
    const r = await page.evaluate(() => { T.atRim(); const c = rg.digClick(); window.__pump(2); rg.updateHaulHud();
      return { type: rg.dig.type, mini: rg.digMini, c, wheel: !document.getElementById('digwheel').hidden, minishown: !document.getElementById('digmini').hidden }; });
    check(r.type === 'plain' && r.mini === null && r.c === 'spin' && r.wheel && !r.minishown, `the old grave (default) digs with the roulette wheel: a click spins it (${r.c})`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }

  // ---- fresh: Sweet spot; pauper's: Layers ----
  for (const [g, id, name] of [['fresh', 'sweet', 'Sweet spot'], ['pauper', 'layers', 'Layers']]) {
    const { page, errors } = await open(`?mute&nowatch&grave=${g}`);
    const a = await page.evaluate(() => { T.atRim(); window.__pump(2); rg.updateHaulHud();
      return { type: rg.dig.type, mini: rg.digMini?.id, shown: !document.getElementById('digmini').hidden, wheel: !document.getElementById('digwheel').hidden, label: document.getElementById('diglabel').textContent }; });
    check(a.type === g && a.mini === id && a.shown && !a.wheel, `${g} grave: the ${name} minigame shows, not the wheel ("${a.label}")`);
    // A miss: Sweet spot digs nothing and stumbles; Layers chips a third of the layer.
    const miss = await page.evaluate(() => { const p0 = rg.dig.state.progress; const M = rg.digMini; for (let i = 0; i < 200 && M.judge() !== 'miss'; i++) window.__pump(1); const q = rg.digClick(); return { q, add: rg.dig.state.progress - p0, locked: M.locked }; });
    if (g === 'fresh') check(miss.q === 'miss' && miss.add === 0 && miss.locked, 'Sweet spot: a miss digs nothing and the marker stops a moment');
    else check(miss.q === 'miss' && Math.abs(miss.add - 1 / 9) < 1e-9 && miss.locked, `Layers: a miss chips a third of the topsoil (${(miss.add * 100).toFixed(1)}% of the grave)`);
    if (shots) { await page.evaluate(() => { window.__pump(30); rg.updateHaulHud(); }); await page.screenshot({ path: path.join(shots, `0${g === 'fresh' ? 1 : 2}-${g}-grave-${id}.png`) }); }
    const d = await page.evaluate(() => T.dig('hit'));
    check(d.secs < 8, `${name}: clicking in the gold digs the grave in ${d.secs.toFixed(1)} s (${d.clicks} clicks)`);
    const rv = await page.evaluate(() => T.reveal());
    check(!!rv.outcome && rv.secs < 3, `then a quick ${rv.secs.toFixed(1)} s spin of the wheel decides the coffin: "${rv.banner}"`);
    check(await page.evaluate(() => T.pry()), 'and the lid pries off');
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  // A careless player still gets there (misses only): Layers by chipping; Sweet spot needs hits, so it never ends without them.
  {
    const { page } = await open('?mute&nowatch&grave=pauper');
    const d = await page.evaluate(() => { T.atRim(); return T.dig('miss'); });
    check(d.clicks === 9 && d.secs < 10, `Layers with every click a miss: 9 chips dig it out in ${d.secs.toFixed(1)} s`);
    await page.close();
  }

  // ---- Dig again moves on to the next kind of grave ----
  {
    const { page, errors } = await open('?mute&nowatch&dug');
    const seq = await page.evaluate(() => { const out = [rg.dig.type]; for (let i = 0; i < 3; i++) { rg.digAgain(); window.__pump(2); out.push(`${rg.dig.type}:${rg.digMini?.id ?? 'wheel'}`); } return out; });
    check(seq.join(' ') === 'plain fresh:sweet pauper:layers plain:wheel', `Dig again: ${seq.join(' -> ')}`);
    check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
    await page.close();
  }
  await browser.close(); server.close();
  console.log(fails ? `DIG VARIANTS FAIL (${fails})` : 'DIG VARIANTS PASS');
  process.exit(fails ? 1 : 0);
});
