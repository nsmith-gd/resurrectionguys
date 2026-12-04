// #123 check, headless: the churchyard space (web/churchyardSpace.js) and where it's used.
//   - the synthesised impulse response: ~2 s stereo, decays, early reflections, the highs die first
//   - the law: HRTF panners with the inverse distance model; the low-pass closes and the level drops with distance;
//     the reverb send is higher near the fence and the church than in the middle of the yard
//   - Play (index.html): every placed cue goes through the space, and walking away from the grave makes the dig cue
//     quieter and duller; 5 (with M open) turns the reverb off and on
//   - the audio gym: Old pass plays the cycle 4 files dry, New pass today's files through the space, for any moment;
//     the reverb box; M shows the pass and the reverb send
// With --out <dir> it also renders listening clips through the real space (an OfflineAudioContext) into <dir>.
// Run: node tests/space.test.cjs [--out <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg', '.wasm': 'application/wasm', '.json': 'application/json' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
let failed = false;
const check = (ok, m) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${m}`); if (!ok) { failed = true; process.exitCode = 1; } };

(async () => {
  const oi = process.argv.indexOf('--out'), out = oi > 0 ? path.resolve(process.argv[oi + 1]) : null;
  if (out) fs.mkdirSync(out, { recursive: true });
  const server = await serve(), base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const watch = (p, tag) => {
    p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/build-info\.js|Failed to load resource/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
    p.on('response', (r) => { if (r.status() >= 400 && /\.(ogg|js)$/.test(r.url()) && !/build-info\.js/.test(r.url())) errors.push(`${tag}: HTTP ${r.status()} ${r.url()}`); });
  };

  // ---- the module itself ----
  let page = await browser.newPage(); watch(page, 'module');
  await page.goto(`${base}/gyms/audio.html`);
  await page.waitForFunction(() => window.RGSpace, null, { timeout: 15000, polling: 100 });
  const m = await page.evaluate(async () => {
    const S = await import('../web/churchyardSpace.js');
    const ctx = new OfflineAudioContext(2, 48000, 48000), ir = S.makeImpulse(ctx);
    const seg = (c, a, b) => { const x = ir.getChannelData(c); let e = 0; for (let i = Math.floor(a * 48000); i < Math.floor(b * 48000); i++) e += x[i] * x[i]; return Math.sqrt(e / ((b - a) * 48000)); };
    // high-frequency share: energy of the first difference over energy (rises with brightness)
    const bright = (a, b) => { const x = ir.getChannelData(0); let d = 0, e = 0; for (let i = Math.floor(a * 48000) + 1; i < Math.floor(b * 48000); i++) { d += (x[i] - x[i - 1]) ** 2; e += x[i] * x[i]; } return d / (e || 1); };
    const L = S.spaceLayout({ walls: { hx: 15, hz: 15 }, church: [0, -21] });
    const space = S.createSpace(ctx, { dest: ctx.destination, layout: L }), src = space.createSource([0, 1, -5]);
    return { ch: ir.numberOfChannels, dur: ir.duration, early: seg(0, 0.008, 0.1), mid: seg(0, 0.6, 0.8), late: seg(0, 1.6, 1.9), lr: seg(0, 0.2, 1) !== seg(1, 0.2, 1),
      brightEarly: bright(0.1, 0.4), brightLate: bright(1.3, 1.9),
      model: src.panner.panningModel, dist: src.panner.distanceModel, ref: src.panner.refDistance, roll: src.panner.rolloffFactor, keys: ['input', 'panner', 'lowpass', 'send', 'dispose'].filter((k) => !(k in src)),
      cut: [2, 10, 25, 45].map((d) => S.cutoffAt(d)), lvl: [2, 10, 25].map((d) => S.inverseGain(d)),
      sendMid: space.sendFor([0, 0, 0]), sendFence: space.sendFor([14, 0, 0]), sendChurch: space.sendFor([0, 0, -14]) };
  });
  console.log('impulse response and law:', JSON.stringify(m));
  check(m.ch === 2 && m.dur > 1.8 && m.dur < 2.3, `impulse response: stereo, ${m.dur.toFixed(2)} s`);
  check(m.early > m.mid * 3 && m.mid > m.late * 3, `it decays (rms ${m.early.toFixed(3)} -> ${m.mid.toFixed(4)} -> ${m.late.toFixed(5)})`);
  check(m.lr, 'left and right differ (a wide, stereo tail)');
  check(m.brightLate < m.brightEarly * 0.5, `the highs die first (brightness ${m.brightEarly.toFixed(3)} -> ${m.brightLate.toFixed(3)})`);
  check(m.model === 'HRTF' && m.dist === 'inverse' && m.ref > 0 && m.roll > 0, `panner: ${m.model}, ${m.dist}, refDistance ${m.ref}, rolloff ${m.roll}`);
  check(!m.keys.length, `createSource gives { input, panner, lowpass, send, dispose }${m.keys.length ? ' (missing ' + m.keys + ')' : ''}`);
  check(m.cut[0] > 15000 && m.cut[3] < 2000 && m.cut[1] > m.cut[2], `low-pass closes with distance: ${m.cut.map((c) => (c / 1000).toFixed(1) + ' kHz').join(', ')} at 2/10/25/45 m`);
  check(m.lvl[0] > m.lvl[1] && m.lvl[1] > m.lvl[2], `inverse law: ${m.lvl.map((g) => (20 * Math.log10(g)).toFixed(1) + ' dB').join(', ')} at 2/10/25 m`);
  check(m.sendFence > m.sendMid * 2 && m.sendChurch > m.sendMid * 1.5, `reverb send: ${Math.round(m.sendMid * 100)}% mid-yard, ${Math.round(m.sendFence * 100)}% by the fence, ${Math.round(m.sendChurch * 100)}% toward the church`);

  // ---- the gym: Old / New for every moment, reverb box, M readout ----
  const rowsN = await page.evaluate(() => gym.ROWS.length);
  let bad = [];
  for (const pass of ['old', 'new']) {
    for (let i = 0; i < rowsN; i++) {
      const r = await page.evaluate(async ([pass, i]) => {
        await gym.setPass(pass); await gym.playRow(i);
        await new Promise((res) => setTimeout(res, 250));
        const placeholders = [...gym.buffers].filter(([, v]) => v.placeholder).map(([k]) => k);
        const loaded = [...gym.buffers.keys()];
        const routed = gym.CH.filter((c) => gym.nodes[c.id].playing && gym.nodes[c.id].sp).map((c) => gym.nodes[c.id].send.send.gain.value);
        return { placeholders, old4: loaded.filter((k) => k.startsWith('cycle4/')).length, rev: gym.space.reverb, sends: routed };
      }, [pass, i]);
      if (r.placeholders.length) bad.push(`${pass} ${i}: placeholder ${r.placeholders}`);
      if (pass === 'old' && r.rev) bad.push(`old ${i}: reverb on`);
      if (pass === 'new' && !r.rev) bad.push(`new ${i}: reverb off`);
    }
  }
  check(!bad.length, `every moment plays in both passes with real files, Old dry, New with reverb${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`);
  const g = await page.evaluate(async () => {
    await gym.setPass('old'); await gym.playRow(7); await new Promise((r) => setTimeout(r, 400));
    const old = { cycle4: [...gym.buffers.keys()].filter((k) => k.startsWith('cycle4/')).length, entry: gym.nodes.r1.sp.input.numberOfInputs };
    gym.toggleReadout(); await new Promise((r) => setTimeout(r, 300));
    const roOld = document.getElementById('readout').innerText;
    await gym.setPass('new'); await new Promise((r) => setTimeout(r, 400));
    await new Promise((r) => setTimeout(r, 300));
    const roNew = document.getElementById('readout').innerText;
    const sendOn = gym.nodes.r1.send.send.gain.value;
    gym.setReverb(false); await new Promise((r) => setTimeout(r, 400));
    const sendOff = gym.nodes.r1.send.send.gain.value, roOff = document.getElementById('readout').innerText;
    gym.setReverb(true);
    return { old, roOld, roNew, roOff, sendOn, sendOff };
  });
  check(g.old.cycle4 >= 8, `Old pass loads the cycle 4 files (${g.old.cycle4} from assets/audio/cycle4)`);
  check(/Pass: Old/.test(g.roOld) && /Reverb: off/.test(g.roOld), 'M readout: "Pass: Old … Reverb: off"');
  check(/Pass: New/.test(g.roNew) && /Reverb: on/.test(g.roNew) && /\d+%/.test(g.roNew), 'M readout: "Pass: New … Reverb: on" with each cue\'s send');
  check(g.sendOn > 0.05 && g.sendOff < 0.01 && /Reverb: off/.test(g.roOff), `the Reverb box: send ${Math.round(g.sendOn * 100)}% -> ${Math.round(g.sendOff * 100)}%`);
  if (out) await page.screenshot({ path: path.join(out, 'gym-new-pass-readout.png'), fullPage: true });

  // ---- listening clips rendered through the real space ----
  if (out) {
    const clips = await page.evaluate(async () => {
      const S = await import('../web/churchyardSpace.js'), SR = 44100;
      const load = async (ctx, u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer());
      const wav = (buf) => { // 16-bit stereo WAV as base64
        const n = buf.length, ch = buf.numberOfChannels, b = new DataView(new ArrayBuffer(44 + n * ch * 2));
        const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
        w(0, 'RIFF'); b.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, ch, true);
        b.setUint32(24, SR, true); b.setUint32(28, SR * ch * 2, true); b.setUint16(32, ch * 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * ch * 2, true);
        let peak = 0; for (let c = 0; c < ch; c++) for (const v of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
        const k = peak > 0.89 ? 0.89 / peak : 1;
        for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) b.setInt16(44 + (i * ch + c) * 2, Math.max(-1, Math.min(1, buf.getChannelData(c)[i] * k)) * 32767, true);
        let s = ''; const u8 = new Uint8Array(b.buffer); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s);
      };
      // A cue that walks away from you: from 2 m in front, round your right side to behind you, out to `far` m.
      async function walk(file, { secs = 12, far = 25, carry = 30, space = true, reverb = true } = {}) {
        const ctx = new OfflineAudioContext(2, SR * secs, SR), b = await load(ctx, file);
        const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
        const fade = ctx.createGain(); fade.connect(ctx.destination);
        const at = (t) => { const u = t / secs, d = 2 + (far - 2) * u, a = Math.PI * Math.min(1, u * 1.6); return [Math.sin(a) * d, 0.5, -Math.cos(a) * d, d]; };
        let sp = null;
        if (space) {
          const sc = S.createSpace(ctx, { dest: ctx.destination, layout: S.spaceLayout({ walls: { hx: 15, hz: 15 }, church: [0, -21] }) });
          sc.setReverb(reverb); sp = sc.createSource(at(0)); s.connect(sp.input); sp.output.connect(fade); sp.tap(fade);
        } else s.connect(fade);
        const L = ctx.listener; L.positionY.value = 1.6;
        for (let t = 0; t <= secs; t += 0.05) { // automate the walk: position, carry fade, low-pass, send
          const [x, y, z, d] = at(t), carryG = (1 - Math.min(1, Math.max(0, (d - 1) / (carry - 1)))) ** 2;
          fade.gain.setValueAtTime(carryG, t);
          if (sp) { sp.panner.positionX.setValueAtTime(x, t); sp.panner.positionY.setValueAtTime(y, t); sp.panner.positionZ.setValueAtTime(z, t);
            sp.lowpass.frequency.setValueAtTime(S.cutoffAt(d), t); sp.send.gain.setValueAtTime(reverb ? S.sendFor([x, y, z], sp ? S.spaceLayout({ walls: { hx: 15, hz: 15 }, church: [0, -21] }) : null) : 0, t); }
        }
        s.start(); return wav(await ctx.startRendering());
      }
      return {
        'hunting-walk-away-old-pass.wav': await walk('../assets/audio/cycle4/tier1/creature_hunting_loop.ogg', { space: false }),
        'hunting-walk-away-new-pass.wav': await walk('../assets/audio/tier1/creature_hunting_loop.ogg'),
        'hunting-walk-away-new-pass-no-reverb.wav': await walk('../assets/audio/tier1/creature_hunting_loop.ogg', { reverb: false }),
        'dig-walk-away-new-pass.wav': await walk('../assets/audio/tier3/dig_stroke_2.ogg', { far: 18, carry: 20, secs: 10 }),
      };
    });
    for (const [name, b64] of Object.entries(clips)) fs.writeFileSync(path.join(out, name), Buffer.from(b64, 'base64'));
    console.log('  clips:', Object.keys(clips).join(', '));
  }
  await page.close();

  // ---- Play: the mix goes through the space; walking away makes the dig quieter and duller ----
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(page, 'play');
  await page.goto(`${base}/index.html?dig=fast&calm&nowatch`);
  await page.waitForFunction(() => window.rg && window.rg.nightMix, null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { document.getElementById('boot')?.remove?.(); window.rg.nightMix.start(); });
  await page.waitForFunction(() => window.rg.nightMix.status().text.includes('files loaded') && !/loading/.test(window.rg.nightMix.status().text), null, { timeout: 30000, polling: 100 });
  const play = await page.evaluate(async () => {
    const m = window.rg.nightMix, ch = m._debug.ch, P = window.rg.layout.GRAVE;
    const pans = Object.values(ch).filter((c) => c.pan).map((c) => `${c.pan.panningModel}/${c.pan.distanceModel}`);
    const at = async (d) => {
      window.rg.player.pos.set(P.cx, 0.9, P.cz + d); window.rg.step?.(0); await new Promise((r) => setTimeout(r, 500));
      const c = ch.dig; return { d: c.d, level: c.sp.level, cutoff: c.sp.cutoff, send: c.sp.sendLevel };
    };
    const near = await at(2), far = await at(15);
    m.toggle(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5' }));
    await new Promise((r) => setTimeout(r, 200));
    const off = { reverb: m.space.reverb, text: document.getElementById('mixer').innerText };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5' }));
    await new Promise((r) => setTimeout(r, 200));
    return { pans, near, far, off, on: m.space.reverb, status: m.status() };
  });
  console.log('Play:', JSON.stringify({ ...play, off: { reverb: play.off.reverb } }));
  check(play.pans.length >= 5 && play.pans.every((p) => p === 'HRTF/inverse'), `every placed cue pans HRTF with the inverse law (${play.pans.length} cues)`);
  check(play.far.level < play.near.level * 0.6 && play.far.cutoff < play.near.cutoff * 0.7, `walking away from the grave: the dig cue drops ${(20 * Math.log10(play.far.level / play.near.level)).toFixed(1)} dB and closes ${(play.near.cutoff / 1000).toFixed(1)} -> ${(play.far.cutoff / 1000).toFixed(1)} kHz`);
  check(play.off.reverb === false && /reverb off/.test(play.off.text) && play.on === true, 'M open, 5 turns the reverb off (the readout says so) and 5 again back on');
  check(!play.status.bad, `audio line: "${play.status.text}"`);
  if (out) { await page.evaluate(() => window.rg.nightMix.toggle(true)); await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, 'play-m-readout.png') }); }

  check(!errors.length, `no page or audio errors${errors.length ? ': ' + errors.slice(0, 4).join(' | ') : ''}`);
  await browser.close(); server.close();
  console.log(failed ? 'SPACE FAIL' : 'SPACE PASS');
})().catch((e) => { console.log('SPACE FAIL: ' + e.stack); process.exit(1); });
