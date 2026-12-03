// Threat cues in the churchyard, index.html?audio&restless (#84): the boss's grave knocks once the dig is past
// halfway, prying its lid plays Creature rising, the chaser carries Creature hunting (faster within 10 m) and
// downs you when it reaches you (thud, groan, organ sting), and the watchman on his patrol route spots you in his
// cone (alarm on him + your flat sting). Without &restless the boss's grave holds a body: no knocking, no rising.
// Records clips of both sequences for the shelf.
// Run: node tests/threat-audio.test.cjs [--out <dir>]   (default .ballast/media/t84)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
const fail = (m) => { console.log('THREAT AUDIO FAIL: ' + m); process.exitCode = 1; };
const ok = (m) => console.log('ok - ' + m);

async function open(browser, base, query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => fail('page error ' + e.message));
  await page.goto(`${base}/index.html?${query}`);
  await page.waitForFunction(() => window.rg && window.rg.audio && window.RGBoot.state === 'ready', null, { timeout: 30000 });
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.rg.audio._debug.nodes.watchPan, null, { timeout: 20000 });
  await page.evaluate(async () => {
    const { buses, ctx } = window.rg.audio._debug;
    const code = `registerProcessor('peak', class extends AudioWorkletProcessor {
      constructor() { super(); this.pk = 0; this.port.onmessage = () => { this.port.postMessage(this.pk); this.pk = 0; }; }
      process([inp]) { for (const ch of inp) for (const v of ch) { const a = Math.abs(v); if (a > this.pk) this.pk = a; } return true; } });`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const tap = (src) => { const n = new AudioWorkletNode(ctx, 'peak'); src.connect(n); n.connect(ctx.destination); return n; };
    const read = (n) => new Promise((res) => { n.port.onmessage = (e) => res(e.data); n.port.postMessage(0); });
    window.__an = Object.fromEntries(['stirring', 'world', 'hunt', 'down', 'ui', 'watch'].map((b) => [b, tap(buses[b])]));
    window.__measure = async (b, ms) => { await read(window.__an[b]); await new Promise((r) => setTimeout(r, ms)); return read(window.__an[b]); };
  });
  return page;
}
const at = (page, x, z, yaw = 0) => page.evaluate(([x, z, yaw]) => { const p = window.rg.player; p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.yaw = yaw; }, [x, z, yaw]);
const park = (page) => page.evaluate(() => { const a = window.rg.audio; a.STAND_IN.watchSpeed = 0; Object.assign(a.state.watch, { seg: 2, u: 0.5 }); }); // north leg, far from the grave

(async () => {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : path.join(ROOT, '.ballast/media/t84');
  fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });

  // ---- without &restless: the boss's grave holds a body ----
  {
    const page = await open(browser, base, 'audio&view=x');
    const night = await page.evaluate(() => window.rg.layout.NIGHT);
    if (!night) fail('?audio alone should still open the night plot (#50)');
    await page.close();
    const yard = await open(browser, base, 'audio&restless');
    await yard.evaluate(() => window.rg.audio.events.emit('lid:open', { grave: 'boss', outcome: 'body' }));
    await yard.waitForTimeout(3000);
    if (await yard.evaluate(() => window.rg.audio.state.chasers.size)) fail('a body coffin should not raise a creature');
    await yard.close();
  }

  // ---- ?audio&restless ----
  const page = await open(browser, base, 'audio&restless');
  const L = await page.evaluate(() => window.rg.layout);
  if (L.NIGHT) fail('?audio&restless should be the churchyard'); else ok('?audio&restless opens the churchyard');
  const files = await page.evaluate(() => window.rg.audio.state.files);
  for (const k of ['stirring', 'rising', 'hunting', 'footsteps', 'humming', 'alarm', 'whistle', 'thud', 'groan', 'sting']) if (files[k] !== 'file') fail(`${k} should load its file`);
  await park(page);
  const G = L.GRAVE;
  // Stand at the boss's grave's foot. No knocking before the dig is past halfway.
  await at(page, G.cx + 1.6, G.cz, Math.PI / 2);
  const before = await page.evaluate(() => window.__measure('stirring', 2500));
  await page.evaluate(() => window.rg.audio.events.emit('dig:progress', { grave: 'boss', frac: 0.3 }));
  const early = await page.evaluate(() => window.__measure('stirring', 2500));
  if (before > 1e-4 || early > 1e-4) fail(`no knocking before halfway (got ${before}, ${early})`); else ok('silent before the dig is past halfway');
  // The real dig (#62) crossing halfway starts the knocking.
  await page.evaluate(() => { window.rg.dig.state.progress = 0.55; });
  const knock = await page.evaluate(() => window.__measure('stirring', 7000));
  if (!(knock > 0.01)) fail(`knocking should play past halfway (peak ${knock})`); else ok(`boss's grave knocks past halfway (peak ${knock.toFixed(3)})`);
  await at(page, G.cx + 9.5, G.cz, Math.PI / 2);
  const far = await page.evaluate(() => window.__measure('stirring', 7000));
  if (far > knock * 0.02) fail(`knocking should be gone ~8 m away (peak ${far})`); else ok('knocking gone 9 m from the coffin');

  // Pry the lid: Creature rising at the coffin, then the chaser with the hunting loop.
  await at(page, G.cx + 1.6, G.cz, Math.PI / 2);
  await page.keyboard.press('Digit1');
  await at(page, G.cx + 14, G.cz + 6, Math.PI / 2); // back off before it climbs out (it rises in 2.4 s)
  const rise = await page.evaluate(() => window.__measure('world', 2000));
  if (!(rise > 0.01)) fail(`Creature rising should play at the coffin (peak ${rise})`); else ok('Creature rising at the boss\'s grave');
  if (await page.evaluate(() => !!window.rg.audio.state.knocking)) fail('knocking should stop once the lid is off');
  await page.waitForFunction(() => window.rg.audio.state.chasers.size === 1, null, { timeout: 5000 }).catch(() => fail('no chaser after the creature rose'));
  // It follows you: far = normal rate, near = faster.
  await page.waitForTimeout(300);
  const rFar = await page.evaluate(() => { const c = [...window.rg.audio.state.chasers.values()][0]; return { d: window.rg.audio.state.dist.chaser, r: c.src.playbackRate.value }; });
  const hunt = await page.evaluate(() => window.__measure('hunt', 1500));
  if (!(hunt > 0.005)) fail(`Creature hunting should be heard on the chaser (peak ${hunt})`); else ok(`Creature hunting heard at ${rFar.d.toFixed(1)} m`);
  await page.waitForFunction(() => window.rg.audio.state.dist.chaser < 4, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const rNear = await page.evaluate(() => { const c = [...window.rg.audio.state.chasers.values()][0]; return c ? { d: window.rg.audio.state.dist.chaser, r: c.src.playbackRate.value } : null; });
  if (!rNear || !(rNear.r > rFar.r + 0.15)) fail(`hunting should speed up within 10 m (far ${JSON.stringify(rFar)}, near ${JSON.stringify(rNear)})`); else ok(`hunting rate ${rFar.r.toFixed(2)} at ${rFar.d.toFixed(0)} m -> ${rNear.r.toFixed(2)} at ${rNear.d.toFixed(1)} m`);
  const winning = await page.evaluate(() => window.rg.audio.state.winning);
  if (winning !== 'hunting') fail(`loudest-now readout should name Creature hunting, got ${winning}`);
  // It reaches you: you go down.
  await page.waitForFunction(() => window.rg.audio.state.downed.size === 1, null, { timeout: 10000 }).catch(() => fail('the chaser should down you'));
  const groan = await page.evaluate(() => window.__measure('down', 3000));
  if (!(groan > 0.01)) fail(`thud/groan should play at the downed body (peak ${groan})`); else ok('Crewmate down: thud + groan at the body');
  await page.waitForFunction(() => window.rg.audio.state.downed.size === 0, null, { timeout: 12000 }).catch(() => fail('stand-in downed should end'));

  // Watchman: step into his cone on the patrol route.
  await page.evaluate(() => { const a = window.rg.audio; a.STAND_IN.watchSpeed = 1.4; a.state.watch.lastSpot = -99; Object.assign(a.state.watch, { seg: 0, u: 0.25 }); });
  await page.waitForTimeout(200);
  const w = await page.evaluate(() => { const s = window.rg.audio.state.watch; return { x: s.x, z: s.wz }; });
  await at(page, w.x + 5, w.z, Math.PI / 2);
  await page.waitForFunction(() => window.rg.audio.state.oneShots.some((o) => o.cue === 'alarm'), null, { timeout: 4000 }).catch(() => fail('walking into his cone should fire the Spotted alarm'));
  const ui = await page.evaluate(() => window.__measure('ui', 1000));
  if (!(ui > 0.01)) fail(`spotted player should get the flat sting (peak ${ui})`); else ok('Spotted alarm on the watchman + flat sting');
  await page.screenshot({ path: path.join(out, 'spotted-by-the-stand-in-watchman.png') });

  // ---- clips for the shelf ----
  const record = (ms, script) => page.evaluate(async ([ms, script]) => {
    const { buses, ctx } = window.rg.audio._debug;
    const dest = ctx.createMediaStreamDestination(); buses.master.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' }); const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const t0 = performance.now();
    await new Promise((res) => { const iv = setInterval(() => { const k = (performance.now() - t0) / ms; new Function('k', 't', script)(k, (performance.now() - t0) / 1000); if (k >= 1) { clearInterval(iv); res(); } }, 30); });
    rec.stop(); await new Promise((r) => (rec.onstop = r)); buses.master.disconnect(dest);
    const b = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
  }, [ms, script]);
  // 1) The boss's grave: dig past halfway (knocking), pry at 9 s (rising), the creature comes for you and downs you.
  await page.evaluate(() => { const a = window.rg.audio; a.STAND_IN.watchSpeed = 0; Object.assign(a.state.watch, { seg: 2, u: 0.5 }); a.events.emit('lid:open', { grave: 'x', outcome: 'body' }); });
  await page.evaluate(() => { window.__step = 0; });
  await at(page, G.cx + 1.6, G.cz, Math.PI / 2);
  // The stand-in's knocking state from earlier was cleared by the lid; start the sequence fresh.
  const seq = await record(30000, `
    const a = window.rg.audio, p = window.rg.player;
    if (window.__step === 0) { a.events.emit('dig:progress', { grave: 'boss', frac: 0.6 }); window.__step = 1; }
    if (window.__step === 1 && t > 9) { a.trigger(1); window.__step = 2; }
    if (window.__step === 2 && t > 12) { p.pos.set(${G.cx + 14}, 0, ${G.cz + 6}); window.__step = 3; }`);
  fs.writeFileSync(path.join(out, 'bosss-grave-knock-rise-hunt-down.webm'), Buffer.from(seq, 'base64'));
  await page.waitForTimeout(9000);
  // 2) The watchman walks past on his patrol route, then you step into his lantern.
  await page.evaluate(() => { const a = window.rg.audio; a.STAND_IN.watchSpeed = 1.4; a.state.watch.lastSpot = 1e9; Object.assign(a.state.watch, { seg: 0, u: 0 }); });
  await at(page, 0, 10.5, 0);
  const patrol = await record(24000, `
    const a = window.rg.audio, w = a.state.watch, p = window.rg.player;
    if (t > 16 && w.lastSpot > 1e8) { w.lastSpot = -99; p.pos.set(w.x + 5, 0, w.wz); p.yaw = Math.PI / 2; }`);
  fs.writeFileSync(path.join(out, 'watchman-patrol-then-spotted.webm'), Buffer.from(patrol, 'base64'));
  // HUD screenshot with the stand-ins in view.
  await page.evaluate(() => { const a = window.rg.audio; a.STAND_IN.watchSpeed = 0; a.trigger(1); });
  await at(page, 3, 9, 0.35);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(out, 'creature-and-watchman-stand-ins.png') });
  await browser.close(); server.close();
  if (!process.exitCode) console.log('THREAT AUDIO PASS');
})();
