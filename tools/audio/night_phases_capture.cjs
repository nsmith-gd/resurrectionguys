// #122 captures: the rising night as you hear it in the Play page (index.html), phase by phase. Stands you at the
// wagon in the gate (bed, horse and lychgate in earshot), starts the mix, records 20 s of each phase from the master
// bus and screenshots the M readout (phase, graves opened, N). Each phase step is one grave opened (key 5).
//   node tools/audio/night_phases_capture.cjs <out_dir>
// Writes <out_dir>/play-<n>-<phase>.webm and readout-<n>-<phase>.png.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.resolve(process.argv[2] || 'night-phases');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECS = +(process.env.PHASE_SECS || 20);

const server = http.createServer((req, rsp) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
  rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(rsp);
}).listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html?calm&nowatch&audiodebug`);
  await page.waitForFunction(() => window.rg && window.rg.nightMix, null, { timeout: 30000 });
  const S = (fn, arg) => page.evaluate(fn, arg);
  await S(() => { document.getElementById('boot').hidden = true; window.rg.nightMix.start(); });
  await page.waitForFunction(() => window.rg.nightMix.state.loaded.early, null, { timeout: 20000 });
  await S(() => { // between the wagon and the gate, looking in at the grave
    const { WAGON, GRAVE } = window.rg.layout, P = window.rg.player, x = WAGON.cx + 2, z = WAGON.cz - 3;
    P.pos.set(x, window.rg.groundHeight(x, z), z); P.vel.set(0, 0, 0); P.yaw = Math.atan2(-(GRAVE.cx - x), -(GRAVE.cz - z)); P.pitch = -0.1;
  });
  const phases = ['early', 'mid', 'late', 'dawn'];
  for (let i = 0; i < phases.length; i++) {
    if (i) await S(() => window.rg.nightMix.graveOpened());
    await sleep(i ? 2500 : 500); // let the crossfade land
    const st = await S(() => window.rg.nightMix.state);
    console.log(`${i + 1} ${st.phase}: graves opened ${st.opened}, one phase every ${st.phaseEvery}`);
    if (st.phase !== phases[i]) { console.log(`  FAIL expected ${phases[i]}`); process.exitCode = 1; }
    await S(() => {
      const { ctx, master } = window.rg.nightMix._debug; const dest = ctx.createMediaStreamDestination(); master.connect(dest);
      const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' }); const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
      window.__stopRec = async () => { rec.stop(); await new Promise((r) => (rec.onstop = r)); master.disconnect(dest);
        const b = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
    });
    await sleep(SECS * 1000);
    await page.screenshot({ path: path.join(OUT, `readout-${i + 1}-${phases[i]}.png`) });
    fs.writeFileSync(path.join(OUT, `play-${i + 1}-${phases[i]}.webm`), Buffer.from(await S(() => window.__stopRec()), 'base64'));
  }
  if (errors.length) { console.log('page errors: ' + errors.join(' | ')); process.exitCode = 1; }
  await browser.close(); server.close();
  console.log(process.exitCode ? 'NIGHT PHASES CAPTURE FAIL' : 'NIGHT PHASES CAPTURE PASS');
});
