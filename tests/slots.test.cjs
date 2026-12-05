// The slot machine dig (#111): index.html?dig=slots. Checks: the pay rules (three Loot = loot + a free charm, two of a
// kind = that, a lone creature = that punishment, mixed = body); a pull at the grave digs while the reels spin and they
// stop one by one, left to right; a click while they spin stops the next reel early; the banner matches the reels and
// the coffin (lid:open) holds the same; curses put more creature symbols on the reels and Rabbit's Foot more Body;
// ?wheel=jackpot pays "JACKPOT" and puts up a free charm pick.
// Run: node tests/slots.test.cjs [--shots .ballast/media/t111]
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
const until = async (page, fn, secs, arg) => { for (let t = 0; t < secs * 10; t++) { if (await page.evaluate(fn, arg)) return true; await sleep(100); } return false; };
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name) }); } };
const LINK = '&nowatch&charms=none&pos=1.6,-3&yaw=1.5708&pitch=-0.35';
const aim = (page) => page.evaluate(() => { const q = new URLSearchParams(location.search); rg.player.yaw = +q.get('yaw'); rg.player.pitch = +q.get('pitch'); });

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const errors = [];
  const open = async (q) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${base}/index.html?${q}`);
    await p.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });
    await p.evaluate(() => { window.__ev = []; return import('./web/game/events.js').then(({ gameEvents }) => { gameEvents.on('lid:open', (d) => window.__ev.push(d.kind)); }); });
    await p.click('#boot .card'); await sleep(400); await aim(p);
    return p;
  };
  try {
    // ---------- the pay rules ----------
    const p = await open('dig=slots' + LINK);
    const rules = await p.evaluate(async () => {
      const { slotResult } = await import('./web/game/slotMachine.js');
      const r = (a) => { const x = slotResult(a); return x.outcome + (x.jackpot ? '+charm' : ''); };
      return [r(['loot', 'loot', 'loot']), r(['empty', 'body', 'empty']), r(['chaser', 'chaser', 'loot']), r(['body', 'clinger', 'loot']),
        r(['loot', 'body', 'empty']), r(['mimic', 'loot', 'loot']), r(['body', 'body', 'body'])];
    });
    check(rules.join() === 'loot+charm,empty,chaser,clinger,body,loot,body',
      `pays: LLL ${rules[0]}, E B E ${rules[1]}, C C L ${rules[2]}, B Cl L ${rules[3]}, L B E ${rules[4]}, M L L ${rules[5]}, BBB ${rules[6]}`);
    check(await p.evaluate(() => rg.dig.variant === 'slots'), '?dig=slots digs with the slot machine');

    // ---------- a pull at the grave ----------
    check(await until(p, () => !document.getElementById('digwheel').hidden && /pull the lever/.test(document.getElementById('diglabel').textContent), 5), 'at the grave: the machine shows, "Click: pull the lever and dig"');
    await shot(p, '0-at-the-grave.png');
    const pull = await p.evaluate(() => rg.digClick());
    check(pull === 'spin', 'a click pulls the lever');
    const run = await p.evaluate(() => new Promise((res) => {
      const stops = [], t0 = performance.now(), prog = []; let last = [false, false, false];
      const f = () => { const w = rg.dig.state.wheel, t = (performance.now() - t0) / 1000;
        w.stopped.forEach((s, i) => { if (s && !last[i]) stops.push([i, +t.toFixed(2), rg.dig.state.progress]); }); last = [...w.stopped];
        prog.push(rg.dig.state.progress);
        if (rg.dig.done || t > 30) res({ stops, done: rg.dig.done, mid: prog[Math.floor(prog.length / 2)] }); else requestAnimationFrame(f); };
      f(); }));
    check(run.done && run.stops.map((s) => s[0]).join() === '0,1,2' && run.stops[0][1] < run.stops[1][1] && run.stops[1][1] < run.stops[2][1],
      `the reels stop one by one, left to right (${run.stops.map((s) => `reel ${s[0] + 1} at ${s[1]} s`).join(', ')})`);
    check(run.stops[0][2] > 0.2 && run.stops[0][2] < 1 && run.mid > 0.2, `the dirt comes out while they spin (${Math.round(run.stops[0][2] * 100)}% dug when the first reel stopped)`);
    await sleep(100);
    const res = await p.evaluate(async () => { const { slotResult } = await import('./web/game/slotMachine.js'); const { OUTCOME_INFO } = await import('./web/game/digWheel.js');
      const w = rg.dig.state.wheel; return { syms: w.symbols, pay: slotResult(w.symbols).outcome, outcome: rg.dig.state.outcome, banner: document.getElementById('wheelbanner').textContent, want: OUTCOME_INFO[rg.dig.state.outcome].banner, shown: !document.getElementById('wheelbanner').hidden }; });
    check(res.outcome === res.pay && res.shown && (res.banner === res.want || /JACKPOT/.test(res.banner)), `the reels show ${res.syms.join(' | ')}, so it pays ${res.pay}: banner "${res.banner}"`);
    await shot(p, '1-reels-stopped.png');
    await p.keyboard.down('KeyE'); const pried = await until(p, () => !rg.dig.state.lidOn, 30); await p.keyboard.up('KeyE');
    const ev = await p.evaluate(() => window.__ev);
    check(pried && ev.includes(res.outcome), `the coffin holds the same (lid:open ${ev.join()}${pried ? '' : '; the lid never came off'})`);
    await p.close();

    // ---------- a click stops the next reel early ----------
    const q = await open('dig=slots&wheel=empty' + LINK);
    await until(q, () => rg.canDig(rg.eyeRay()), 5);
    const early = await q.evaluate(async () => {
      rg.digClick(); await new Promise((r) => setTimeout(r, 500));
      const before = rg.dig.state.wheel.stopAt[0]; const c = rg.digClick(); const after = rg.dig.state.wheel.stopAt[0];
      // wait for reel 1 to stop by the game's clock, not a fixed 400 ms: CI's slow frames run the game clock slowly
      for (let i = 0; i < 100 && !rg.dig.state.wheel.stopped[0]; i++) await new Promise((r) => setTimeout(r, 50));
      return { c, before, after, stopped: [...rg.dig.state.wheel.stopped], label: document.getElementById('diglabel').textContent };
    });
    check(early.c === 'nudge' && early.after < early.before - 1 && early.stopped[0] && !early.stopped[2], `a click while they spin stops reel 1 early (due at ${early.before.toFixed(1)} s, stopped at ${early.after.toFixed(1)} s; "${early.label}")`);
    await shot(q, '2-first-reel-stopped-early.png');
    await q.close();

    // ---------- curses and charms tilt the strips ----------
    const r = await open('dig=slots,fast&charms=rabbit&nowatch&pos=1.6,-3&yaw=1.5708&pitch=-0.35');
    const strips = await r.evaluate(async () => {
      const { makeStrip } = await import('./web/game/slotMachine.js');
      const count = (w, id) => { let n = 0; for (let i = 0; i < 50; i++) n += makeStrip(w, 24).filter((x) => x === id).length; return n / 50; };
      const base = rg.dig.p.wheel.weights;
      const W = rg.dig.wheel; W.mods = rg.dig.modsFor('local');
      const rabbit = W.weights;
      for (let i = 0; i < 3; i++) W.curse('chaser'); W.state.pendingCurse = null; // three Chaser curses in force (#108)
      const cursed = W.weights;
      rg.digClick(); const strip = rg.dig.state.wheel.strips[0];
      return { body0: count(base, 'body'), body1: count(rabbit, 'body'), ch0: count(rabbit, 'chaser'), ch1: count(cursed, 'chaser'), onReel: strip.filter((x) => x === 'chaser').length, hud: (rg.updateHaulHud(), document.getElementById('curses').textContent) };
    });
    check(strips.body1 > strips.body0 + 1, `Rabbit's Foot: more Body symbols on a reel (${strips.body0.toFixed(1)} -> ${strips.body1.toFixed(1)} of 24)`);
    check(strips.ch1 > strips.ch0 + 2 && strips.onReel >= 5, `3 curses on Chaser: more Chaser symbols (${strips.ch0.toFixed(1)} -> ${strips.ch1.toFixed(1)}; ${strips.onReel} on the pulled reel; curses HUD "${strips.hud}")`);
    await sleep(1500); await shot(r, '3-cursed-reels.png');
    await r.close();

    // ---------- jackpot: loot + a free charm ----------
    const j = await open('dig=slots,fast&wheel=jackpot' + LINK);
    await until(j, () => rg.canDig(rg.eyeRay()), 5);
    await j.evaluate(() => rg.digClick());
    const jack = await until(j, () => rg.dig.done, 10);
    await sleep(200);
    const jp = await j.evaluate(() => ({ syms: rg.dig.state.wheel.symbols, outcome: rg.dig.state.outcome, banner: document.getElementById('wheelbanner').textContent, pick: !document.getElementById('charmoffer').hidden, offer: rg.charmOffer }));
    check(jack && jp.syms.join() === 'loot,loot,loot' && jp.outcome === 'loot' && /JACKPOT/.test(jp.banner), `three Loot: "${jp.banner}" (pays ${jp.outcome})`);
    check(jp.pick && jp.offer?.length === 3, `and a free charm pick goes up (${jp.offer})`);
    await shot(j, '4-jackpot.png');
    await j.keyboard.press('Digit1'); await sleep(200);
    check((await j.evaluate(() => rg.loadout.charms('local').length)) === 1, 'key 1 takes the free charm');
    await j.close();
    // ---------- a minigame grave (#69) reveals its coffin with a quick pull ----------
    const m = await open('dig=slots,fast&grave=fresh' + LINK);
    const mini = await m.evaluate(async () => {
      rg.dig.stroke('local', 1); const spun = rg.dig.state.wheel.spinning;
      for (let t = 0; t < 100 && !rg.dig.state.outcome; t++) await new Promise((r) => setTimeout(r, 100));
      return { type: rg.dig.type, spun, outcome: rg.dig.state.outcome, syms: rg.dig.state.wheel.symbols };
    });
    check(mini.type === 'fresh' && mini.spun && !!mini.outcome && mini.syms.every(Boolean), `a fresh grave dug with its minigame: a quick pull decides the coffin (${mini.syms.join(' | ')} -> ${mini.outcome})`);
    await m.close();
  } catch (e) { check(false, 'threw: ' + (e.stack || e)); }
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); server.close();
  console.log(fails ? `SLOTS FAIL (${fails})` : 'SLOTS PASS');
  process.exit(fails ? 1 : 0);
});
