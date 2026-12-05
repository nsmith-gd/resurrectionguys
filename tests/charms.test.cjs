// Wheel charms (#110). Gym (gyms/digwheel.html): the charm toggles and the curse counter redraw the slices from base
// weights + curses + charms (Rabbit's Foot grows Body, Gambler's Coin doubles Loot and grows Chaser, Lucky Horseshoe
// halves Empty, curses grow a creature, Salt Pouch cancels one, Iron Shovel gives 2 more nudges, the Dowsing Rod makes
// the landing slice glow while it spins). Play page (index.html): the night starts with a pick of 3 (Rabbit's Foot
// always offered), key 1 takes it, its badge shows on the HUD, and the first wheel at the grave has a bigger Body slice
// than the gym's wheel with no charms; ?charms=shovel,dowsing starts with those (no pick); banked loot offers another.
// Run: node tests/charms.test.cjs [--shots .ballast/media/t110]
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
const shot = async (page, name, el) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await (el ? page.locator(el) : page).screenshot({ path: path.join(SHOTS, name) }); };
const share = (segs, id) => { const g = segs.find((s) => s.id === id); return g ? (g.a1 - g.a0) / (2 * Math.PI) : 0; };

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
  const open = async (url) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + url); return p; };
  let gymBody = 0;
  try {
    // ---------- the gym ----------
    const g = await open('/gyms/digwheel.html');
    await g.waitForFunction(() => window.gym, null, { timeout: 40000, polling: 100 });
    const segs = () => g.evaluate(() => gym.segments());
    const charmBoxes = await g.evaluate(() => document.querySelectorAll('#charms input[type=checkbox]').length);
    check(charmBoxes >= 5, `the gym has a toggle per charm (${charmBoxes})`);
    gymBody = share(await segs(), 'body');
    check(Math.abs(gymBody - 0.4) < 0.005, `no charms: Body is ${(gymBody * 100).toFixed(1)}% of the wheel`);
    await shot(g, 'gym-0-no-charms.png');
    await g.click('#c-rabbit');
    const rab = share(await segs(), 'body');
    check(rab > gymBody + 0.08, `Rabbit's Foot: Body grows to ${(rab * 100).toFixed(1)}% (weight x1.5)`);
    const drawn = await g.evaluate(() => gym.dig.wheel.weights.body);
    check(drawn === 60, `the idle wheel redraws with it (Body weight ${drawn})`);
    await g.evaluate(() => window.requestAnimationFrame(() => {})); await sleep(150);
    await shot(g, 'gym-1-rabbits-foot.png');
    await g.click('#c-rabbit');
    await g.click('#c-coin');
    let s = await segs();
    const w = await g.evaluate(() => gym.weights());
    check(w.loot === 30 && w.chaser === 18, `Gambler's Coin: Loot ${w.loot} (x2), Chaser ${w.chaser} (+50%)`);
    await g.click('#c-coin');
    await g.click('#c-horseshoe');
    check((await g.evaluate(() => gym.weights().empty)) === 7.5, "Lucky Horseshoe: Empty halved");
    await g.click('#c-horseshoe');
    // Curses (#108, on the wheel, +6 each): + twice on Chaser grows it; Salt Pouch cancels one.
    await g.click('#curses button[data-k="chaser"][data-d="1"]'); await g.click('#curses button[data-k="chaser"][data-d="1"]');
    const cur = await g.evaluate(() => ({ w: gym.weights().chaser, label: document.getElementById('cursecount').textContent }));
    check(cur.w === 24 && /Curses: 2/.test(cur.label), `two curses on Chaser: its weight is ${cur.w} ("${cur.label}")`);
    await g.click('#c-salt');
    const salt = await g.evaluate(() => ({ w: gym.weights().chaser, label: document.getElementById('cursecount').textContent }));
    check(salt.w === 18 && /after Salt/.test(salt.label), `Salt Pouch cancels one: Chaser ${salt.w} ("${salt.label}")`);
    await shot(g, 'gym-2-curses-and-salt.png');
    await g.click('#c-salt'); await g.evaluate(() => gym.setCurse('chaser', 0));
    // Iron Shovel: 5 nudges a spin.
    await g.click('#c-shovel');
    const nud = await g.evaluate(() => { gym.resetGrave(); gym.spin(); let n = 0; for (let i = 0; i < 8; i++) if (gym.dig.click('gym') === 'nudge') n++; return n; });
    check(nud === 5, `Iron Shovel: ${nud} nudges in one spin (3 without it)`);
    await g.click('#c-shovel');
    // Dowsing Rod: while it spins, the slice it will land on glows (a pale halo on the wheel).
    await g.evaluate(() => gym.resetGrave());
    await g.click('#c-dowsing');
    const glow = await g.evaluate(async () => {
      gym.spin(); await new Promise((r) => setTimeout(r, 400));
      const land = gym.dig.wheel.landing, c = document.getElementById('wheel'), x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let pale = 0; for (let i = 0; i < x.length; i += 4) if (x[i] > 230 && x[i + 1] > 220 && x[i + 2] > 140 && x[i + 2] < 215) pale++;
      return { land, pale, dowse: gym.dig.wheel.mods.dowse };
    });
    check(glow.dowse && glow.pale > 200, `Dowsing Rod: the ${glow.land} slice glows while it spins (${glow.pale} glow pixels)`);
    await shot(g, 'gym-3-dowsing-glow.png');
    await g.close();

    // ---------- the Play page: pick at the start of the night ----------
    const p = await open('/index.html?nowatch&dig=fast&pos=1.6,-3&yaw=1.5708&pitch=-0.35');
    await p.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });
    check(await p.evaluate(() => document.getElementById('charmoffer').hidden), 'no pick before the night starts');
    await p.click('#boot .card'); await sleep(500);
    const offer = await p.evaluate(() => ({ paused: rg.charms.paused, shown: !document.getElementById('charmoffer').hidden, ids: rg.charmOffer, names: [...document.querySelectorAll('#charmoffer .card .n')].map((e) => e.textContent) }));
    check(offer.shown && offer.ids?.length === 3 && offer.ids[0] === 'rabbit' && !offer.paused, `the night starts with a pick of 3 (the night not paused): ${offer.names.join(', ')}`);
    await shot(p, 'game-0-pick.png');
    await p.keyboard.press('Digit1'); await sleep(200);
    const picked = await p.evaluate(() => ({ hidden: document.getElementById('charmoffer').hidden, held: rg.loadout.charms('local'), hud: document.getElementById('charms').textContent, hudShown: !document.getElementById('charms').hidden }));
    check(picked.hidden && picked.held.join() === 'rabbit', `key 1 takes Rabbit's Foot (held: ${picked.held})`);
    check(picked.hudShown && picked.hud.includes("Rabbit's Foot"), `its badge shows on the HUD ("${picked.hud}")`);
    // At the grave: the wheel on screen has the bigger Body slice.
    await p.evaluate(() => { const q = new URLSearchParams(location.search); rg.player.yaw = +q.get('yaw'); rg.player.pitch = +q.get('pitch'); });
    const shown = await until(p, () => !document.getElementById('digwheel').hidden, 5);
    const game = await p.evaluate(() => { const g = rg.dig.wheel.segs.find((s) => s.id === 'body'); return (g.a1 - g.a0) / (2 * Math.PI); });
    check(shown && game > gymBody + 0.08, `the first wheel at the grave: Body is ${(game * 100).toFixed(1)}% (the gym with no charms: ${(gymBody * 100).toFixed(1)}%)`);
    await shot(p, 'game-1-rabbit-wheel.png');
    // Spin it: the spin uses the same tilted wheel.
    const spun = await p.evaluate(() => { const r = rg.digClick(); return { r, body: rg.dig.wheel.weights.body }; });
    check(spun.r === 'spin' && spun.body === 60, `spinning at the grave uses it (Body weight ${spun.body})`);
    await sleep(300); await shot(p, 'game-2-spinning.png');
    // Banked loot offers another charm (none you hold).
    const more = await p.evaluate(() => { rg.offerCharm(); return { ids: rg.charmOffer, paused: rg.charms.paused, title: document.querySelector('#charmoffer .head').textContent }; });
    check(more.ids?.length === 3 && !more.ids.includes('rabbit') && /loot is banked/.test(more.title) && more.paused, `banked loot offers another pick, the night paused (#109): ${more.ids}`);
    await p.keyboard.press('Digit2'); await sleep(200);
    check((await p.evaluate(() => rg.loadout.charms('local').length)) === 2, 'key 2 adds a second charm');
    await shot(p, 'game-3-two-charms.png');
    await p.close();

    // ---------- ?charms= preset: no pick ----------
    const q = await open('/index.html?nowatch&charms=shovel,dowsing');
    await q.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });
    await q.click('#boot .card'); await sleep(400);
    const pre = await q.evaluate(() => ({ pick: !document.getElementById('charmoffer').hidden, held: rg.loadout.charms('local'), max: (rg.dig.wheel.mods = rg.dig.modsFor('local'), rg.dig.wheel.maxNudges) }));
    check(!pre.pick && pre.held.join() === 'shovel,dowsing' && pre.max === 5, `?charms=shovel,dowsing: no pick, both held, ${pre.max} nudges`);
    await q.close();
  } catch (e) { check(false, 'threw: ' + (e.stack || e)); }
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); server.close();
  console.log(fails ? `CHARMS FAIL (${fails})` : 'CHARMS PASS');
  process.exit(fails ? 1 : 0);
});
