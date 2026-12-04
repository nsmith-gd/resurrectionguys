// #123 check: the churchyard as a space, in the Play page (index.html) and the audio gym's Old pass / New pass.
//   Play page, new pass   placed cues pan HRTF with the inverse model, a distance low-pass, the shared reverb loads,
//                         the bell (by the church) sends more than the dig; the M readout names the pass and the send
//   Play page, ?pass=old  equal-power, no reverb, the readout says old
//   gym                   New pass plays today's files through HRTF + reverb; Old pass plays assets/audio/cycle4/ dry;
//                         Reverb unticked: the reverb return goes to 0
// With --out <dir>: records the gym's 7:30 moment three ways (old, new dry, new with reverb) and screenshots.
// Run: node tests/space.test.cjs [--out <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg', '.wasm': 'application/wasm' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const oi = process.argv.indexOf('--out'), out = oi > 0 ? path.resolve(process.argv[oi + 1]) : null;
if (out) fs.mkdirSync(out, { recursive: true });
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };

const server = http.createServer((req, rsp) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
  rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(rsp);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });

  async function play(q) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/index.html?${q}`);
    await page.waitForFunction(() => window.rg && window.rg.nightMix, null, { timeout: 30000 });
    await page.evaluate(() => { document.getElementById('boot').hidden = true; window.rg.nightMix.start(); });
    await page.waitForFunction(() => window.rg.nightMix.state.loaded.bell, null, { timeout: 20000 });
    await page.evaluate(() => { // stand near the north wall, under the church
      const P = window.rg.player, z = -window.rg.layout.PLOT.d / 2 + 1.5; P.pos.set(0, window.rg.groundHeight(0, z), z); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0;
    });
    await sleep(1500);
    return { page, errors };
  }
  console.log('Play page, new pass');
  {
    const { page, errors } = await play('calm&nowatch&audiodebug');
    await page.waitForFunction(() => window.rg.nightMix.state.reverb !== 'loading', null, { timeout: 10000 }).catch(() => {});
    const s = await page.evaluate(() => {
      const { ch } = window.rg.nightMix._debug, st = window.rg.nightMix.state;
      return { pass: st.pass, reverb: st.reverb, here: st.hereSend, bell: { model: ch.bell.pan.panningModel, dm: ch.bell.pan.distanceModel, ref: ch.bell.pan.refDistance, send: ch.bell.sendAmt, lp: ch.bell.lp.frequency.value, d: ch.bell.d },
        dig: { model: ch.dig.pan.panningModel, ref: ch.dig.pan.refDistance, send: ch.dig.sendAmt, lp: ch.dig.lp.frequency.value, d: ch.dig.d }, text: document.getElementById('mixer').textContent };
    });
    console.log('  ', JSON.stringify({ ...s, text: undefined }));
    check(s.pass === 'new' && s.reverb === 'loaded', `the new pass, with the reverb's impulse response loaded (${s.pass}, ${s.reverb})`);
    check(s.bell.model === 'HRTF' && s.bell.dm === 'inverse' && s.dig.model === 'HRTF', 'placed cues pan HRTF with the inverse distance model');
    check(s.bell.ref > s.dig.ref, `the tower bell carries further (ref ${s.bell.ref} m)`);
    check(s.bell.send > s.dig.send, `the bell by the church sends more reverb than the dig in the yard (${s.bell.send.toFixed(2)} > ${s.dig.send.toFixed(2)})`);
    const g = await page.evaluate(async () => { // now at the grave: the dig close, the bell far off
      const P = window.rg.player, G = window.rg.layout.GRAVE; P.pos.set(G.cx, window.rg.groundHeight(G.cx, G.cz + 1.5), G.cz + 1.5); P.vel.set(0, 0, 0);
      await new Promise((r) => setTimeout(r, 1200));
      const { ch } = window.rg.nightMix._debug; return { bell: { d: ch.bell.d, lp: ch.bell.lp.frequency.value }, dig: { d: ch.dig.d, lp: ch.dig.lp.frequency.value }, here: window.rg.nightMix.state.hereSend };
    });
    check(g.bell.lp < g.dig.lp * 0.8, `at the grave the far bell is muffled, the dig is not (bell ${g.bell.d.toFixed(0)} m: ${g.bell.lp.toFixed(0)} Hz; dig ${g.dig.d.toFixed(1)} m: ${g.dig.lp.toFixed(0)} Hz)`);
    check(g.here < s.here, `out in the yard your send drops (${(g.here * 100).toFixed(0)}% vs ${(s.here * 100).toFixed(0)}% by the wall)`);
    check(s.here > 0.4, `by the north wall, your own send is up (${(s.here * 100).toFixed(0)}%)`);
    check(/Pass: new .*reverb send here \d+%/.test(s.text) && /Send/.test(s.text), 'the M readout names the pass and the reverb send');
    if (out) await page.screenshot({ path: path.join(out, 'play-readout-new-pass.png') });
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
    await page.close();
  }
  console.log('Play page, ?pass=old');
  {
    const { page, errors } = await play('calm&nowatch&audiodebug&pass=old');
    const s = await page.evaluate(() => { const { ch } = window.rg.nightMix._debug, st = window.rg.nightMix.state; return { pass: st.pass, reverb: st.reverb, model: ch.bell.pan.panningModel, send: !!ch.bell.send, text: document.getElementById('mixer').textContent }; });
    check(s.pass === 'old' && s.reverb === 'off' && s.model === 'equalpower' && !s.send, `old pass: equal-power and dry (${s.model}, reverb ${s.reverb})`);
    check(/Pass: old/.test(s.text), 'the M readout says old');
    check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
    await page.close();
  }
  console.log('gym: Old pass / New pass');
  {
    const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/gyms/audio.html`);
    const E = (fn, a) => page.evaluate(fn, a);
    const rec = (name) => E(() => { const d = gym.ctx.createMediaStreamDestination(); gym.master.connect(d); const m = new MediaRecorder(d.stream); const ch = []; m.ondataavailable = (e) => ch.push(e.data); m.start(); window.__rec = { m, ch, d }; });
    const stop = () => E(() => new Promise((res) => { const { m, ch, d } = window.__rec; m.onstop = async () => { gym.master.disconnect(d); const u = new Uint8Array(await new Blob(ch).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); res(btoa(s)); }; m.stop(); }));
    const moment = async (pass, reverb, file) => {
      await E(async ([pass, reverb]) => { document.querySelector('#reverb').checked = reverb; gym.state.reverb = reverb; const s = document.querySelector('#pass'); s.value = pass; gym.state.pass = pass; await gym.playRow(8); }, [pass, reverb]);
      await E(() => gym.reverb.ready);
      if (out) await rec();
      await sleep(out ? 9000 : 2500);
      const s = await E(() => ({ files: [...gym.buffers.keys()], wet: gym.reverb.wet.gain.value, pan: gym.nodes.r1.wet.gain.value, dry: gym.nodes.r1.dry.gain.value, send: gym.nodes.bell.send.gain.value, line: document.getElementById('passline').textContent }));
      if (out) { fs.writeFileSync(path.join(out, file + '.webm'), Buffer.from(await stop(), 'base64')); await page.screenshot({ path: path.join(out, file + '.png') }); }
      return s;
    };
    const nw = await moment('new', true, 'gym-7-30-new-pass-reverb');
    check(nw.pan > 0.9 && nw.dry < 0.1 && nw.wet > 1 && nw.send > 0.1, `New pass: through the HRTF panners, reverb on (return ${nw.wet.toFixed(2)}, bell send ${nw.send.toFixed(2)})`);
    check(/New pass/.test(nw.line) && /your send \d+%/.test(nw.line), `the gym names the pass and the send: "${nw.line}"`);
    const dry = await moment('new', false, 'gym-7-30-new-pass-dry');
    check(dry.wet < 0.05, `Reverb unticked: the return is off (${dry.wet.toFixed(3)})`);
    const old = await moment('old', true, 'gym-7-30-old-pass');
    const c4 = old.files.filter((f) => f.startsWith('cycle4/'));
    check(c4.length >= 4 && old.dry > 0.9 && old.pan < 0.1 && old.wet < 0.05, `Old pass: ${c4.length} cycle 4 files, flat and dry`);
    check(errors.length === 0, `gym: no page errors ${errors.join(' | ')}`);
    await page.close();
  }
  await browser.close(); server.close();
  console.log(fails ? `SPACE FAIL (${fails})` : 'SPACE PASS');
  process.exit(fails ? 1 : 0);
});
