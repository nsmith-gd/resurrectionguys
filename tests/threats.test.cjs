// #93 director check, headless, in plain index.html: the threat cues in the normal Play page.
//   - every file loads (Audio: running · N/N) and the stand-in watchman walks his patrol with his lantern cone
//   - dig the marked grave (restless by default): the coffin knocks past halfway (Coffin stirring, rank 4, wins)
//   - crack the lid: Creature rising (rank 3), then the stand-in chaser climbs out and Creature hunting (rank 1) wins
//   - it catches you: thud + groan at your body + the organ sting (Crewmate down, rank 6); you can't move;
//     8 s later you get back up and the groan stops
//   - walk into the watchman's lantern cone: Spotted alarm (rank 2) on him wins
//   - one M table ranks all of it with dig, lid and the bed; keys 1-4 are debug triggers only while it is open
//   - ?calm: the marked grave holds a plain body: no knocking, no rising, no chaser
// Saves screenshots, a video and an audio clip with --out <dir>.
// Run: node tests/threats.test.cjs [--out <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
let failed = false;
const check = (ok, m) => { console.log((ok ? '  ok   ' : '  FAIL ') + m); if (!ok) { failed = true; process.exitCode = 1; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : null;
  if (out) fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });

  async function open(q, video) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, ...(video && out ? { recordVideo: { dir: out, size: { width: 960, height: 540 } } } : {}) });
    page.on('pageerror', (e) => check(false, 'page error ' + e.message));
    await page.goto(base + '/index.html' + q);
    await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg && window.rg.nightMix && window.rg.threats, null, { timeout: 40000 });
    await page.click('#boot');
    await page.waitForFunction(() => /files loaded/.test(document.getElementById('audioline').textContent), null, { timeout: 25000 });
    await page.evaluate(() => document.exitPointerLock());
    return page;
  }

  // ================= plain index.html (dig=fast only to keep the run short) =================
  const page = await open('?dig=fast', true);
  const S = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (n) => { if (!out) return; await S(() => { document.getElementById('boot').style.visibility = 'hidden'; }); await page.screenshot({ path: path.join(out, n) }); await S(() => { document.getElementById('boot').style.visibility = ''; }); };
  const rows = () => S(() => window.rg.nightMix.rows().map((r) => ({ id: r.id, rank: r.rank, d: r.dist === null ? null : +r.dist.toFixed(1), inRange: r.inRange, winner: r.winner, rms: r.rms, duck: +r.duck.toFixed(2), si: r.standIn })));
  const st = () => S(() => window.rg.nightMix.state);
  const show = (label, R) => console.log('       ' + label.padEnd(14), R.map((r) => `${r.id}(${r.rank})${r.winner ? '*' : ''} ${r.d ?? '-'}m`).join(' | '));
  const heard = (R, id) => R.some((r) => r.id === id && r.inRange && r.rms > 1e-4);
  const place = (x, z, tx, tz) => S(([x, z, tx, tz]) => {
    const P = window.rg.player; P.pos.set(x, window.rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.mantle = null;
    P.yaw = Math.atan2(-(tx - x), -(tz - z)); P.pitch = -0.3;
  }, [x, z, tx, tz]);
  const L = await S(() => window.rg.layout), G = L.GRAVE;

  const line = await S(() => ({ t: document.getElementById('audioline').textContent, bad: document.getElementById('audioline').classList.contains('bad') }));
  check(/^Audio: running · 29\/29 files loaded$/.test(line.t) && !line.bad, `all the files load, threats included: "${line.t}"`);
  const w0 = await S(() => window.rg.threats.state.watch);
  await sleep(1500);
  const w1 = await S(() => window.rg.threats.state.watch);
  check((await rows()).some((r) => r.id === 'watch'), 'his footsteps play on him (Watchman, rank 5)');
  check(w0 && w1 && Math.hypot(w1.x - w0.x, w1.z - w0.z) > 0.8, `the watchman walks his patrol (${w0 && w0.x.toFixed(1)},${w0 && w0.z.toFixed(1)} -> ${w1 && w1.x.toFixed(1)},${w1 && w1.z.toFixed(1)})`);
  check(await S(() => window.rg.threats._debug.st.watch.g.visible && window.rg.threats._debug.st.watch.cone.visible), 'he is in the yard: a post with an orange lantern and his cone on the ground');
  // Record the whole sequence's sound.
  if (out) await S(() => {
    const { ctx, master } = window.rg.nightMix._debug; const dest = ctx.createMediaStreamDestination(); master.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' }); const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    window.__stopRec = async () => { rec.stop(); await new Promise((r) => (rec.onstop = r)); master.disconnect(dest);
      const b = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
  });
  // Park him on the patrol corner farthest from the grave while we dig, so his cone stays off us.
  await S(([gx, gz]) => {
    const t = window.rg.threats, w = t._debug.st.watch; t.STAND_IN.watchSpeed = 0;
    let best = 0, bd = -1; t.PATROL.forEach(([x, z], i) => { const d = Math.hypot(x - gx, z - gz); if (d > bd) { bd = d; best = i; } });
    w.seg = best; w.u = 0;
  }, [G.cx, G.cz]);

  // ---- dig: knocking past halfway ----
  await place(G.cx, G.cz + 1.3, G.cx, G.cz);
  await S(() => window.rg.nightMix.toggle(true));
  await S(() => window.rg.dig.setHeld('test', true));
  await page.waitForFunction(() => window.rg.dig.state.progress >= 0.3, null, { timeout: 20000 });
  check(!(await st()).knocking, `no knocking before halfway (${(await S(() => window.rg.dig.state.progress)).toFixed(2)})`);
  await page.waitForFunction(() => window.rg.dig.state.progress >= 0.55, null, { timeout: 20000 });
  await S(() => window.rg.dig.setHeld('test', false));
  await sleep(1200);
  // the knocks come in bursts: give it up to 5 s to catch one sounding (a single sample can land between knocks on slow CI)
  let R = await rows();
  for (let t = 0; t < 25 && !((await st()).knocking && heard(R, 'stirring')); t++) { await sleep(200); R = await rows(); }
  show('past halfway', R);
  check((await st()).knocking && heard(R, 'stirring'), 'past halfway the coffin knocks (Coffin stirring)');
  check((await st()).winner === 4, `Coffin stirring (rank 4) wins over the dig noise (${(await st()).winner})`);
  await shot('1_dig_past_halfway_knocking.png');
  await S(() => window.rg.dig.setHeld('test', true));
  await page.waitForFunction(() => window.rg.dig.done, null, { timeout: 20000 });
  await S(() => window.rg.dig.setHeld('test', false));

  // ---- crack the lid: rising, then the chaser hunts you ----
  await S(() => window.rg.dig.setPry('test', true));
  await page.waitForFunction(() => !window.rg.dig.state.lidOn, null, { timeout: 15000 });
  await S(() => window.rg.dig.setPry('test', false));
  await sleep(500);
  R = await rows(); show('lid off', R);
  check(!(await st()).knocking, 'the knocking stops when the lid comes off');
  check(heard(R, 'rising') && (await st()).winner === 3, `Creature rising (rank 3) at the coffin wins (${(await st()).winner})`);
  await shot('2_lid_off_creature_rising.png');
  // Step back from the grave so the chaser has to come after you.
  await place(G.cx + 6, G.cz + 5, G.cx, G.cz);
  await page.waitForFunction(() => window.rg.threats.state.chaser, null, { timeout: 6000 });
  await sleep(1300);
  R = await rows(); show('hunting', R);
  check(heard(R, 'hunting') && (await st()).winner === 1, `the chaser climbs out and Creature hunting (rank 1) wins (${(await st()).winner})`);
  const bed = R.find((r) => r.id === 'bed');
  check(bed && bed.duck <= 0.3, `the night bed ducks to 1/4 under it (${bed && bed.duck})`);
  const panel = await S(() => document.getElementById('mixer').textContent);
  check(/Who's winning: Creature hunting \(rank 1\)/.test(panel) && /Dig noise/.test(panel) && /Night bed/.test(panel), 'one M table ranks it with the dig and the bed');
  await shot('3_chaser_hunting_table.png');

  // ---- caught: man down, can't move, up again after 8 s ----
  await page.waitForFunction(() => window.rg.player.downed, null, { timeout: 15000 });
  const downAt = Date.now();
  await sleep(900);
  R = await rows(); show('down', R);
  check(heard(R, 'down'), 'caught: thud, groan and sting (Crewmate down) play');
  check(!(await st()).chaser, 'the chaser sinks back into the soil');
  const msg = await S(() => { const e = document.getElementById('threatmsg'); return e.hidden ? '' : e.textContent; });
  check(/You're down!/.test(msg), `a countdown says so: "${msg}"`);
  const p0 = await S(() => ({ x: window.rg.player.pos.x, z: window.rg.player.pos.z }));
  await S(() => window.rg.keys.add('KeyW')); await sleep(800); await S(() => window.rg.keys.delete('KeyW'));
  const p1 = await S(() => ({ x: window.rg.player.pos.x, z: window.rg.player.pos.z }));
  check(Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.01, 'you cannot walk while down');
  await shot('4_caught_man_down.png');
  await page.waitForFunction(() => !window.rg.player.downed, null, { timeout: 12000 });
  const downFor = (Date.now() - downAt) / 1000;
  check(downFor > 6.5 && downFor < 9.5, `you get back up after about 8 s (${downFor.toFixed(1)} s)`);
  await sleep(600);
  check(!(await st()).downed, 'the groan stops');

  // ---- the lantern: walk into his cone ----
  const w = await S(() => window.rg.threats.state.watch);
  const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw);
  await place(w.x + fx * 14, w.z + fz * 14, w.x, w.z);
  await sleep(300);
  check(!(await rows()).some((r) => r.id === 'alarm'), 'outside his cone: no alarm');
  await S(([x, z]) => { const P = window.rg.player; P.pos.set(x, window.rg.groundHeight(x, z), z); }, [w.x + fx * 5, w.z + fz * 5]);
  await sleep(600);
  R = await rows(); show('spotted', R);
  const al = R.find((r) => r.id === 'alarm');
  check(al && al.d !== null && al.d < 9, `the alarm plays on him, ${al && al.d} m away`);
  check(heard(R, 'alarm') && (await st()).winner === 2, `in his lantern cone: Spotted alarm (rank 2) on him wins (${(await st()).winner})`);
  await shot('5_lantern_spotted_alarm.png');
  await sleep(3000);
  if (out) fs.writeFileSync(path.join(out, 'threat-sequence-audio.webm'), Buffer.from(await S(() => window.__stopRec()), 'base64'));

  // ---- keys 1-4 are debug triggers only while the table is open ----
  await place(G.cx - 8, G.cz + 6, G.cx, G.cz);
  await S(() => window.rg.nightMix.toggle(false));
  await page.keyboard.press('Digit3'); await sleep(200);
  check(!(await S(() => window.rg.player.downed)), 'table closed: key 3 does nothing');
  await page.keyboard.press('KeyM');
  await page.keyboard.press('Digit3'); await sleep(300);
  check(await S(() => window.rg.player.downed), 'table open: key 3 puts you down (debug)');
  const video = page.video();
  await page.close();
  if (out && video) fs.renameSync(await video.path(), path.join(out, 'threat-sequence.webm'));

  // ================= ?calm: a plain body grave =================
  const calm = await open('?dig=fast&calm&nowatch');
  check(!(await calm.evaluate(() => window.rg.threats.state.watch)), '?nowatch: no watchman');
  await calm.evaluate(([x, z]) => { const P = window.rg.player; P.pos.set(x, 0, z); P.vel.set(0, 0, 0); }, [G.cx, G.cz + 1.3]);
  await calm.evaluate(() => window.rg.dig.setHeld('test', true));
  await calm.waitForFunction(() => window.rg.dig.done, null, { timeout: 25000 });
  await calm.evaluate(() => { window.rg.dig.setHeld('test', false); window.rg.dig.setPry('test', true); });
  await calm.waitForFunction(() => !window.rg.dig.state.lidOn, null, { timeout: 15000 });
  await sleep(3500);
  const cs = await calm.evaluate(() => ({ s: window.rg.nightMix.state, rows: window.rg.nightMix.rows().map((r) => r.id), chaser: window.rg.threats.state.chaser }));
  check(!cs.rows.includes('stirring') && !cs.rows.includes('rising') && !cs.chaser, `?calm: no knocking, no rising, no chaser (playing: ${cs.rows.join(', ')})`);
  await calm.close();

  await browser.close(); server.close();
  console.log(failed ? 'THREATS FAIL' : 'THREATS PASS');
})().catch((e) => { console.log('THREATS FAIL: ' + (e.stack || e)); process.exit(1); });
