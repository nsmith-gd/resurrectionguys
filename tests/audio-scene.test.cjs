// Night-audio check for index.html?audio (#50): files load, the coffin knocking fades out by 8 m,
// and the watchman's footsteps pass from left to right as heard from the spawn view.
// Also records two short clips of the scene's own audio output for the shelf.
// Run: node tests/audio-scene.test.cjs [--out <dir>]   (default .ballast/media/t50)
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
const fail = (m) => { console.log('AUDIO FAIL: ' + m); process.exitCode = 1; };

(async () => {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : path.join(ROOT, '.ballast/media/t50');
  fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => fail('page error ' + e.message));
  await page.goto(`${base}/index.html?audio`);
  await page.waitForFunction(() => window.rg && window.rg.audio);
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.rg.audio._debug.nodes.watchPan, null, { timeout: 20000 });
  const files = await page.evaluate(() => window.rg.audio.state.files);
  console.log('cue sources:', JSON.stringify(files));
  for (const k of ['footsteps', 'humming', 'alarm']) if (files[k] !== 'file') fail(`${k} should load its tier 2 file`);

  // Tap the stirring bus (after the panner, so its level is the distance roll-off) and the watch bus in stereo.
  await page.evaluate(async () => {
    const { buses, ctx } = window.rg.audio._debug;
    // An AudioWorklet runs on the audio thread and sees every sample, so short knocks are never missed
    // however busy the (software-rendered) page is. It reports each channel's peak since the last reset.
    const code = `registerProcessor('peak', class extends AudioWorkletProcessor {
      constructor() { super(); this.pk = [0, 0]; this.port.onmessage = () => { this.port.postMessage(this.pk); this.pk = [0, 0]; }; }
      process([inp]) { for (let c = 0; c < Math.min(2, inp.length); c++) for (const v of inp[c]) { const a = Math.abs(v); if (a > this.pk[c]) this.pk[c] = a; }
        if (inp.length === 1 && this.pk[0] > this.pk[1]) this.pk[1] = this.pk[0]; return true; } });`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    const tap = (src) => { const n = new AudioWorkletNode(ctx, 'peak', { channelCount: 2, channelCountMode: 'explicit' }); src.connect(n); n.connect(ctx.destination); return n; };
    const read = (n) => new Promise((res) => { n.port.onmessage = (e) => res(e.data); n.port.postMessage(0); });
    window.__an = { stir: tap(buses.stirring), watch: tap(buses.watch) };
    window.__measure = async (n, ms) => { await read(n); await new Promise((r) => setTimeout(r, ms)); return read(n); };
    window.rg.audio.state.watch.walking = false; window.rg.audio.state.watch.until = 1e9; // park the watchman for the knock test
  });
  const { PIT } = await page.evaluate(() => window.rg.layout);
  const knock = {};
  for (const d of [1, 3, 5, 6.5]) {
    await page.evaluate(([x, z]) => { window.rg.player.pos.set(x, 0, z); window.rg.player.vel.set(0, 0, 0); }, [PIT.cx + PIT.hx + 0.3 + d, PIT.cz]);
    knock[d] = await page.evaluate(() => window.__measure(window.__an.stir, 7000).then(([l, r]) => Math.max(l, r)));
  }
  console.log('knocking peak level by distance from the pit edge (m):', Object.entries(knock).map(([d, v]) => `${d}: ${v.toFixed(4)}`).join(', '));
  if (!(knock[1] > knock[3] && knock[3] > knock[5])) fail('knocking should get quieter with distance');
  // 6.5 m from the pit edge is ~8.3 m from the coffin (it lies 1.45 m down in the middle of the pit).
  if (knock[6.5] > knock[1] * 0.02) fail('knocking should be gone ~8 m from the coffin');

  // Watchman pass from the spawn view: left/right balance over time.
  await page.evaluate(() => {
    const a = window.rg.audio; window.rg.player.pos.set(-6.2, 0, 2.4); window.rg.player.yaw = -1.2; window.rg.player.pitch = -0.2;
    a.PATH.speed = 6; Object.assign(a.state.watch, { z: -30, walking: true, until: 0 });
    a._debug.nodes.stepsGain.gain.value = 1;
  });
  const samples = [];
  for (let i = 0; i < 20; i++) {
    const s = await page.evaluate(async () => { const [L, R] = await window.__measure(window.__an.watch, 400); return { z: window.rg.audio.state.watch.z, bal: L / (L + R + 1e-9) }; });
    samples.push(s);
  }
  console.log('watchman z -> left share:', samples.map((s) => `${s.z.toFixed(0)}:${s.bal.toFixed(2)}`).join(' '));
  const early = samples.filter((s) => s.z < -4 && s.z > -25), late = samples.filter((s) => s.z > 4 && s.z < 25);
  const avg = (a) => a.reduce((s, v) => s + v.bal, 0) / Math.max(1, a.length);
  if (!(early.length && late.length && avg(early) > 0.55 && avg(late) < 0.45)) fail(`footsteps should move left to right (left share ${avg(early).toFixed(2)} -> ${avg(late).toFixed(2)})`);

  // Clips for the shelf: record the scene's master output while walking away from the pit, and while the watchman passes.
  const record = (ms, script) => page.evaluate(async ([ms, script]) => {
    const { buses, ctx } = window.rg.audio._debug;
    const dest = ctx.createMediaStreamDestination(); buses.master.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' }); const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    const t0 = performance.now();
    await new Promise((res) => { const iv = setInterval(() => { const k = (performance.now() - t0) / ms; new Function('k', script)(k); if (k >= 1) { clearInterval(iv); res(); } }, 30); });
    rec.stop(); await new Promise((r) => (rec.onstop = r)); buses.master.disconnect(dest);
    const b = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
  }, [ms, script]);
  await page.evaluate(([x, z]) => { const a = window.rg.audio; a.state.watch.walking = false; a.state.watch.until = 1e9; a._debug.nodes.stepsGain.gain.value = 0;
    window.rg.player.pos.set(x, 0, z); window.rg.player.yaw = -Math.PI / 2; }, [PIT.cx + PIT.hx + 0.3, PIT.cz]);
  const walk = await record(16000, `const p = window.rg.player.pos; p.x = ${PIT.cx + PIT.hx + 0.3} + Math.min(1, k * 1.15) * 10; window.rg.player.yaw = Math.PI / 2;`);
  fs.writeFileSync(path.join(out, 'walk-away-from-the-pit.webm'), Buffer.from(walk, 'base64'));
  await page.evaluate(() => { const a = window.rg.audio; window.rg.player.pos.set(-6.2, 0, 2.4); window.rg.player.yaw = -1.2; window.rg.player.pitch = -0.2;
    a.PATH.speed = 1.6; Object.assign(a.state.watch, { z: -26, walking: true, until: 0 }); a._debug.nodes.stepsGain.gain.value = 1; });
  const pass = await record(32000, '');
  fs.writeFileSync(path.join(out, 'watchman-passes-left-to-right.webm'), Buffer.from(pass, 'base64'));
  await page.evaluate(() => window.rg.audio.trigger(1));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'audio-hud.png') });
  await browser.close(); server.close();
  if (!process.exitCode) console.log('AUDIO PASS');
})();
