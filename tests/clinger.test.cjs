// The Clinger (#100): index.html?wheel=clinger, dig the marked grave out and pry the lid: it leaps on your back.
// Checks: it clings (half speed, no jump, you drop the body), Space-mashing shakes it off, it comes back after 8 s,
// backing into a headstone scrapes it off, a shovel swing (F) knocks it off, a crewmate's pull (host hook) takes it off,
// and left on for its drain time it puts you down (crew:down). Also: chaser:spawn carries kind 'clinger'.
// Run: node tests/clinger.test.cjs [--shots .ballast/media/t100]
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
// Dig as a player does since #96: click to spin the dig wheel (?wheel=clinger makes it land on Clinger). Aim along the
// link's facing first, as a player at the grave would.
const clicker = (page, on) => page.evaluate((v) => {
  clearInterval(window.__clk); if (!v) return;
  const q = new URLSearchParams(location.search); if (q.has('yaw')) rg.player.yaw = +q.get('yaw'); if (q.has('pitch')) rg.player.pitch = +q.get('pitch');
  window.__clk = setInterval(() => { if (!rg.dig.spinning && !rg.dig.done) rg.digClick(); }, 16);
}, on);
const phase = (page) => page.evaluate(() => rg.clinger.state?.phase ?? null);
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name) }); } };

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: SHOTS ? 2 : 1, ...(SHOTS ? { recordVideo: { dir: SHOTS, size: { width: 960, height: 540 } } } : {}) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${base}/index.html?wheel=clinger&nowatch&dig=fast&cam=ots&pos=1.6,-3&yaw=1.5708&pitch=-0.35`);
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });
    check(await page.evaluate(() => !!rg.clinger), 'the Clinger is set up in the Play page');
    await page.evaluate(() => { window.__ev = []; import('./web/game/events.js').then(({ gameEvents }) => {
      for (const n of ['chaser:spawn', 'crew:down', 'lid:open', 'grave:burst']) gameEvents.on(n, (d) => window.__ev.push({ n, kind: d.kind, outcome: d.outcome })); }); });
    // #108: it leaps on as the wheel stops, before the lid, so it has been on your back all through the pry. Give the
    // drain room for the first checks (it is put back to 20 s for the drain-down check below).
    await page.evaluate(() => { rg.clinger.CLINGER.drainFor = 120; });
    await page.click('#boot .card');
    await sleep(600);

    // Dig it out and pry the lid, as a player does.
    await clicker(page, true); const dug = await until(page, () => rg.dig.done, 40); await clicker(page, false);
    check(dug, 'the marked grave digs out');
    await page.keyboard.down('KeyE'); const pried = await until(page, () => !rg.dig.state.lidOn, 15); await page.keyboard.up('KeyE');
    check(pried, 'the lid comes off');
    // Grab the body quickly: the Clinger will make you drop it.
    await page.evaluate(() => { const t = rg.haul.body.byName.torso.rb.translation(), e = rg.eyeRay().origin;
      const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z; rg.player.yaw = Math.atan2(-dx, -dz); rg.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); rg.haul.setGrab(true); });
    const carried = await until(page, () => rg.haul.isDragging(), 1.2);
    await shot(page, '1-lid-off.png');
    const leapt = await until(page, () => ['leap', 'on'].includes(rg.clinger.state?.phase), 3);
    check(leapt, 'it leaps out of the coffin');
    await shot(page, '2-leaping.png');
    check(await until(page, () => rg.clinger.state?.phase === 'on', 3), 'it lands on your back');
    const ev = await page.evaluate(() => window.__ev);
    // #108: it bursts out as the wheel stops (grave:burst), before the lid; the lid then gives the body underneath.
    check(ev.some((e) => e.n === 'grave:burst' && e.outcome === 'clinger'), 'grave:burst says the grave held a clinger');
    check(ev.some((e) => e.n === 'lid:open' && e.kind === 'clinger' && e.outcome === 'body'), 'and the lid, after, gives the body underneath');
    check(ev.some((e) => e.n === 'chaser:spawn' && e.kind === 'clinger'), 'chaser:spawn fires with kind: clinger');
    const on = await page.evaluate(() => ({ slow: rg.player.clingSlow, noJump: rg.player.noJump, drag: rg.haul.isDragging(), noGrab: rg.haul.noGrab, hud: !document.getElementById('clingerhud').hidden }));
    check(on.slow === 0.5 && on.noJump && on.noGrab && on.hud, `while it clings: half speed, no jump, can't grab, the shake-off meter shows (${JSON.stringify(on)})`);
    if (carried) check(!on.drag, 'you were carrying the body and it made you drop it');
    else console.log('  note  could not pick the body up before it landed (drop not checked)');
    await page.evaluate(() => rg.haul.setGrab(false));
    // Half speed: walk forward 1 s and measure.
    const sp = await page.evaluate(async () => { rg.player.yaw = Math.PI / 2; rg.keys.add('KeyW'); await new Promise((r) => setTimeout(r, 1000)); const v = Math.hypot(rg.player.vel.x, rg.player.vel.z); rg.keys.delete('KeyW'); return v; });
    check(sp > 1.3 && sp < 1.9, `walking with it on: ${sp.toFixed(2)} m/s (walk is 3.2 m/s; half is 1.6)`);
    // Steering drifts: yaw wanders with no mouse input.
    // 2.5 s of game time (it drains as it clings), not wall time: a slow runner steps the game slower than the clock.
    const sw = await page.evaluate(() => new Promise((res) => { const y = []; const d0 = rg.clinger.state.drained, t0 = performance.now();
      const f = () => { y.push(rg.player.yaw); const s = rg.clinger.state; if (s?.phase === 'on' && s.drained - d0 < 2.5 && performance.now() - t0 < 20000) requestAnimationFrame(f); else res(Math.max(...y) - Math.min(...y)); }; f(); }));
    check(sw > 0.05, `your steering drifts on its own (yaw wandered ${sw.toFixed(2)} rad in 2.5 s of game time with no mouse)`);
    await shot(page, '3-on-your-back.png');

    // 1. Mash Space.
    for (let i = 0; i < 16 && (await phase(page)) === 'on'; i++) { await page.keyboard.press('Space'); await sleep(40); }
    check(await until(page, () => rg.clinger.state.phase === 'flee', 1), 'mashing Space shakes it off');
    await sleep(500); await shot(page, '4-shaken-off.png');
    check(await page.evaluate(() => rg.player.clingSlow === 1 && !rg.player.noJump && !rg.haul.noGrab), 'off your back: full speed, jump and grab again');
    // Time the gap in the page (wall-clock polling from here is too coarse on a slow runner).
    const gap = await page.evaluate(() => new Promise((res) => { const t0 = performance.now(); const f = () => rg.clinger.state.phase === 'on' ? res((performance.now() - t0) / 1000) : performance.now() - t0 > 20000 ? res(-1) : requestAnimationFrame(f); f(); }));
    check(gap >= 7 && gap < 13, `it comes back and re-clings about 8 s after being knocked off (${gap.toFixed(1)} s after the shake-off showed)`);

    // 2. Back hard into a headstone.
    const stone = await page.evaluate(() => { const [x, z] = rg.layout.GRAVES[0]; const hx = x - 0.95 - 0.12; const px = hx + 0.1 + 0.28 + 0.9;
      rg.player.pos.set(px, rg.groundHeight(px, z), z); rg.player.vel.set(0, 0, 0); rg.player.yaw = -Math.PI / 2; rg.player.pitch = -0.1; return [hx, z]; });
    await page.keyboard.down('KeyS');
    const scraped = await until(page, () => rg.clinger.state.phase === 'flee', 3);
    await page.keyboard.up('KeyS');
    check(scraped && (await page.evaluate(() => rg.clinger.state.escapes.at(-1))) === 'scrape', `backing into the headstone at (${stone.map((v) => v.toFixed(1))}) scrapes it off`);
    await sleep(300); await shot(page, '5-scraped-off.png');

    // 3. Shovel swing (left click).
    check(await until(page, () => rg.clinger.state.phase === 'on', 10), 'it re-clings again');
    await page.evaluate(() => { rg.player.yaw = 0; rg.player.pitch = 0; });
    await page.keyboard.press('KeyF'); // the shovel swing (#98): right-click or F
    check(await until(page, () => rg.clinger.state.phase === 'flee', 1) && (await page.evaluate(() => rg.clinger.state.escapes.at(-1))) === 'shovel', 'a shovel swing (F) knocks it off');

    // 4. Co-op hook: a crewmate pressing E next to you.
    check(await until(page, () => rg.clinger.state.phase === 'on', 10), 'and re-clings');
    const far = await page.evaluate(() => rg.clinger.pullOff([rg.player.pos.x + 3, 0, rg.player.pos.z]));
    const near = await page.evaluate(() => rg.clinger.pullOff([rg.player.pos.x + 1, 0, rg.player.pos.z]));
    check(!far && near, 'a crewmate 1 m away pulls it off instantly; 3 m away is too far');

    // 5. Leave it on: it drains you down (drain shortened to 3 s for the check; it is 20 s in the game).
    check(await until(page, () => rg.clinger.state.phase === 'on', 10), 'and re-clings');
    await page.evaluate(() => { rg.clinger.CLINGER.drainFor = 3; });
    check(await until(page, () => !!rg.threats.state.down, 5), 'left on, it drains you and you go down');
    check((await page.evaluate(() => window.__ev)).some((e) => e.n === 'crew:down'), 'crew:down fires');
    await shot(page, '6-drained-down.png');
    await page.evaluate(() => { rg.clinger.CLINGER.drainFor = 20; });

    // 6. The wagon light: it won't come back for you there.
    await until(page, () => !rg.threats.state.down, 10);
    await page.evaluate(() => { const W = rg.layout.WAGON; const z = W.cz - 2.4; rg.player.pos.set(W.cx, rg.groundHeight(W.cx, z), z); rg.player.vel.set(0, 0, 0); });
    await sleep(9000);
    check(await page.evaluate(() => rg.clinger.state.phase !== 'on'), `in the wagon light it hangs back (${await phase(page)})`);
    await shot(page, '7-wagon-light.png');
  } catch (e) { errors.push(e.message); }
  check(errors.length === 0, `no page errors (${errors.join('; ')})`);
  const video = page.video(); await ctx.close();
  if (video) fs.renameSync(await video.path(), path.join(SHOTS, 'clinger-run.webm'));
  await browser.close(); server.close();
  console.log(fails ? `CLINGER FAIL (${fails})` : 'CLINGER PASS');
  process.exit(fails ? 1 : 0);
});
