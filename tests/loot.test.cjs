// #109 director check, headless, in index.html?wheel=loot: loot is a real sack you haul to the wagon, and it wins a charm.
//   - spin the wheel (it lands on Loot), crack the lid: a gold sack lies in the coffin, not a body;
//   - grab it from the rim and haul it up: it is carried in front of you, the same way as a body;
//   - heave it into the wagon: 'Loot banked: 1' on its own HUD line under 'Bodies delivered: 0';
//   - banking it opens a pick-1-of-3 charm offer in the middle of the screen, the night paused; key 2 takes the second;
//   - Dig again puts the sack back in the coffin for the next pass, the count kept.
// Frames are pumped by hand at 60 fps. Run: node tests/loot.test.cjs [--out <dir>]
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let q = [], t = performance.now();
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.__pump = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const c = q; q = []; c.forEach((f) => f(t)); } };
  });
  await page.goto(`http://localhost:${server.address().port}/index.html?wheel=loot&nowatch&mute`);
  await page.waitForFunction(() => window.rg && window.rg.dig && window.rg.haul, null, { timeout: 40000, polling: 100 });
  const S = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (n) => { if (!out) return;
    await S(() => { const O = window.rg.OTS; window.__ots = { ...O }; Object.assign(O, { right: 1.5, up: 0.3, back: 2.6 }); window.rg.setCam('ots'); window.rg.updateCamera(); window.__pump(1); });
    await page.screenshot({ path: path.join(out, n) });
    await S(() => { Object.assign(window.rg.OTS, window.__ots); window.rg.setCam('fp'); window.rg.updateCamera(); }); };

  await S(() => {
    document.getElementById('boot').hidden = true;
    const { rg } = window, P = rg.player;
    window.T = {
      run(n, keys = []) { rg.keys.clear(); keys.forEach((k) => rg.keys.add(k)); window.__pump(n); rg.keys.clear(); },
      place(x, z, yaw, pitch) { P.pos.set(x, rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; P.mantle = null; window.__pump(2); },
      aim(t) { const e = rg.eyeRay().origin; const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); window.__pump(1); },
    };
  });

  // 1. Dig (the wheel lands on Loot) and crack the lid.
  const lid = await S(() => {
    const { rg } = window, PIT = rg.layout.PIT, H = rg.haul;
    T.place(PIT.cx, PIT.cz + PIT.hz + 0.6, 0, -0.6);
    rg.digClick(); let t = 0; while (!rg.dig.done && t < 12 * 60) { window.__pump(1); t++; }
    rg.dig.setPry('t', true); for (let i = 0; i < 300 && rg.dig.state.lidOn; i++) window.__pump(1); rg.dig.setPry('t', false); window.__pump(5);
    const s = H.sack.byName.torso.rb.translation();
    return { outcome: rg.dig.state.outcome, lidOn: rg.dig.state.lidOn, sack: !H.sack.locked, body: !H.body.locked, sackInPit: s.y < -0.5 && Math.abs(s.x - PIT.cx) < PIT.hx,
      hud: [document.getElementById('delivered').textContent, document.getElementById('loot').textContent] };
  });
  check(lid.outcome === 'loot' && !lid.lidOn, 'the wheel lands on Loot and the lid comes off');
  check(lid.sack && !lid.body && lid.sackInPit, 'a gold sack lies in the coffin, not a body');
  check(lid.hud[0] === 'Bodies delivered: 0' && lid.hud[1] === 'Loot banked: 0', `the HUD has its own loot line under the bodies line ("${lid.hud.join('" / "')}")`);
  await S(() => { const P = window.rg.player, PIT = window.rg.layout.PIT; P.pos.set(PIT.cx + 1.6, 0, PIT.cz + PIT.hz + 1.4); P.yaw = 0.75; P.pitch = -0.45; window.__pump(2); });
  await shot('1_gold_sack_in_the_coffin.png');

  // 2. Haul it up from the rim: grabbed, then carried in front of you like a body.
  const carry = await S(() => {
    const { rg } = window, P = rg.player, H = rg.haul, PIT = rg.layout.PIT;
    T.place(PIT.cx, PIT.cz + PIT.hz + 0.45, 0, -1); T.aim(H.sack.byName.torso.rb.translation());
    H.setGrab(true); window.__pump(3);
    const grabbed = H.isDragging();
    for (let k = 0; k < 30; k++) { P.pitch = Math.min(-0.25, P.pitch + 0.03); window.__pump(2); }
    T.run(100, ['KeyS']);
    P.yaw = Math.PI; T.run(90, ['KeyW']);
    const s = H.sack.byName.torso.rb.translation(), C = H.system.carry;
    const hold = { x: P.pos.x - Math.sin(P.yaw) * C.ahead, z: P.pos.z - Math.cos(P.yaw) * C.ahead };
    return { grabbed, carrying: H.isCarrying(), y: s.y - P.pos.y, ahead: Math.hypot(s.x - hold.x, s.z - hold.z) };
  });
  check(carry.grabbed && carry.carrying, 'grabbed from the rim and hauled out: carried, the same way as a body');
  check(carry.y > 0.6 && carry.ahead < 0.5, `it rides in front of you at chest height (${carry.y.toFixed(2)} m up, ${carry.ahead.toFixed(2)} m off the hold point)`);
  await shot('2_carrying_the_sack.png');

  // 3. To the wagon, heave it over the side, let go: banked; the charm offer opens and the night pauses.
  const bank = await S(() => {
    const { rg } = window, P = rg.player, W = rg.layout.WAGON, H = rg.haul;
    const walkTo = (tx, tz) => { for (let i = 0; i < 900; i++) { const dx = tx - P.pos.x, dz = tz - P.pos.z; if (Math.hypot(dx, dz) < 0.25) return true; P.yaw = Math.atan2(-dx, -dz); P.pitch = 0; T.run(1, ['KeyW']); } return false; };
    walkTo(W.cx - W.bedW / 2 - 2.6, W.cz - 2.5); walkTo(W.cx - W.bedW / 2 - 1.5, W.cz);
    P.yaw = -Math.PI / 2; P.pitch = 0; T.run(40);
    for (let k = 0; k < 20; k++) { P.pitch = Math.min(0.5, P.pitch + 0.03); T.run(2); }
    T.run(60, ['KeyW']); T.run(30);
    H.setGrab(false); T.run(150);
    const offer = document.getElementById('charmoffer');
    return { bodies: H.state.bodiesDelivered, loot: H.state.lootDelivered, delivered: H.sack.delivered,
      hud: [document.getElementById('delivered').textContent, document.getElementById('loot').textContent],
      offer: !offer.hidden, cards: [...offer.querySelectorAll('.card .n')].map((n) => n.textContent), open: rg.charms.open };
  });
  check(bank.delivered && bank.loot === 1 && bank.bodies === 0, `heaved into the wagon: "${bank.hud[1]}", "${bank.hud[0]}"`);
  check(bank.offer && bank.open && bank.cards.length === 3 && new Set(bank.cards).size === 3, `a pick-1-of-3 charm offer opens (${bank.cards.join(', ')})`);
  // Paused: walking does nothing while the offer is up.
  const still = await S(() => { const P = window.rg.player, x = P.pos.x, z = P.pos.z; T.run(60, ['KeyW']); return Math.hypot(P.pos.x - x, P.pos.z - z); });
  check(still < 1e-6, `the night is paused while you choose (moved ${still.toFixed(3)} m holding W)`);
  if (out) await page.screenshot({ path: path.join(out, '3_loot_banked_charm_offer.png') });
  // Key 2 takes the second card.
  await page.keyboard.press('Digit2');
  const took = await S(() => { const { rg } = window; window.__pump(2); return { open: rg.charms.open, owned: rg.charms.state.owned.map((c) => c.name), hud: document.getElementById('charms').textContent, still: rg.camMode }; });
  check(!took.open && took.owned.length === 1 && took.owned[0] === bank.cards[1], `key 2 takes "${took.owned[0]}"; the offer closes ("${took.hud}")`);
  const moves = await S(() => { const P = window.rg.player, x = P.pos.x, z = P.pos.z; P.pitch = 0; T.run(30, ['KeyS']); return Math.hypot(P.pos.x - x, P.pos.z - z); });
  check(moves > 0.3, `and the night goes on (walked ${moves.toFixed(2)} m)`);

  // 4. Dig again: the sack goes back in the closed coffin, the counts kept.
  const again = await S(() => { const { rg } = window, H = rg.haul; rg.digAgain(); window.__pump(3);
    return { locked: H.sack.locked, hidden: H.sack && !H.sack.delivered, loot: H.state.lootDelivered, lid: rg.dig.state.lidOn }; });
  check(again.locked && again.hidden && again.loot === 1 && again.lid, 'Dig again: the sack is back in the closed coffin, Loot banked still 1');

  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await browser.close(); server.close();
  console.log(fails ? `LOOT FAIL (${fails})` : 'LOOT PASS');
  process.exit(fails ? 1 : 0);
});
