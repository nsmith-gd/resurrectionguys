// #107 check, headless: the sounds of cracking the coffin lid, the moment the body comes out, have nothing in them that
// sounds like a voice. The old lid clatter (lid_crack_pop_clatter.ogg, replaced in #121) rang at a steady 184 Hz on each
// of three bounces, which players heard as a voice saying "twenty-six"; this check fails on it (120 ms at 182 Hz).
// It reads the lid cue's clips from web/game/nightMix.js (FILES.squeal while prying, FILES.thunk as the lid comes off),
// decodes each in the browser and looks for voice-like stretches: 80 ms or more of strong periodicity at a speaking
// pitch (80-400 Hz). Wood, nails and thuds have none. It also checks that a body under the lid adds no other cue.
// Run: node tests/lid-sound.test.cjs [file.ogg ...]   (default: the lid cue's clips and the lid_crack_full audition clip)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const mix = fs.readFileSync(path.join(ROOT, 'web/game/nightMix.js'), 'utf8');
const group = (k) => [...(mix.match(new RegExp(`\\b${k}:\\s*\\[([^\\]]*)\\]`)) || [, ''])[1].matchAll(/'([^']+\.ogg)'/g)].map((m) => `assets/audio/${m[1]}`);
const lidFiles = [...group('squeal'), ...group('thunk')];
const files = process.argv.slice(2).length ? process.argv.slice(2).map((f) => path.resolve(f))
  : [...lidFiles, 'assets/audio/tier3/lid_crack_full.ogg'].map((f) => path.join(ROOT, f));
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    if (req.url === '/') { rsp.writeHead(200, { 'Content-Type': 'text/html' }); rsp.end('<!doctype html><title>lid</title>'); return; }
    const f = files[+req.url.slice(1)];
    if (!f || !fs.existsSync(f)) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': 'audio/ogg' }); fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});

(async () => {
  let failed = false;
  const bad = (m) => { console.log('LID SOUND FAIL: ' + m); failed = true; };
  if (lidFiles.length < 2) bad(`nightMix should name the lid's squeal and thunk clips (found: ${lidFiles.join(', ') || 'none'})`);
  if (/lid_crack_pop_clatter/.test(mix)) bad('nightMix still plays the old lid clatter');
  // On lid-open only a creature adds a cue (rising); a body (or loot, or empty) adds none.
  const onLid = (mix.match(/'lid:open':[\s\S]*?\n {4}\},/) || [''])[0];
  if (!onLid) bad("couldn't find nightMix's lid:open handler");
  else if ((onLid.match(/play\(/g) || []).length !== 1 || !/outcome === 'creature'[^\n]*play\('rising'/.test(onLid)) bad("lid:open should play only 'rising', and only for a creature");
  const server = await serve();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  for (let i = 0; i < files.length; i++) {
    const r = await page.evaluate(async (url) => {
      const SR = 16000, ctx = new OfflineAudioContext(1, SR, SR);
      const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      // Resample to 16 kHz mono.
      const off = new OfflineAudioContext(1, Math.ceil(buf.duration * SR), SR), src = off.createBufferSource();
      src.buffer = buf; src.connect(off.destination); src.start();
      const x = (await off.startRendering()).getChannelData(0);
      const W = Math.round(0.04 * SR), H = Math.round(0.02 * SR), lo = Math.floor(SR / 400), hi = Math.floor(SR / 80);
      let run = 0, longest = 0, at = 0, f0 = 0;
      for (let i = 0; i + W < x.length; i += H) {
        let mean = 0; for (let j = 0; j < W; j++) mean += x[i + j]; mean /= W;
        const f = new Float32Array(W); let e = 0; for (let j = 0; j < W; j++) { f[j] = x[i + j] - mean; e += f[j] * f[j]; }
        let best = 0, bk = 0;
        if (Math.sqrt(e / W) >= 0.01) for (let k = lo; k <= hi; k++) { let a = 0; for (let j = 0; j + k < W; j++) a += f[j] * f[j + k]; if (a / e > best) { best = a / e; bk = k; } }
        if (best > 0.75) { run++; if (run > longest) { longest = run; at = (i / SR) - (run - 1) * H / SR; f0 = SR / bk; } } else run = 0;
      }
      return { dur: buf.duration, longest: longest * H / SR, at, f0 };
    }, `/${i}`);
    const name = path.relative(ROOT, files[i]);
    const voice = r.longest >= 0.08;
    console.log(`${voice ? 'FAIL' : 'ok  '} ${name}: ${r.dur.toFixed(2)} s, longest voice-like stretch ${(r.longest * 1000).toFixed(0)} ms` + (r.longest ? ` (at ${r.at.toFixed(2)} s, ~${r.f0.toFixed(0)} Hz)` : ''));
    if (voice) failed = true;
  }
  await browser.close(); server.close();
  console.log(failed ? 'LID SOUND FAIL' : 'LID SOUND PASS: cracking the lid (squeal, then thunk) has nothing voice-like in it, and a body adds no other sound');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.log('LID SOUND FAIL: ' + e.message); process.exit(1); });
