// Headless check of gyms/audio.html: rank buttons in order, every moment row plays, and the 7:30 row
// (hunt + alarm + crewmate down + rising night + bed) mixes with the hunt on top, the alarm second and the
// bed at about 1/4; ducking off puts everything back to its distance gain. Crew talking ducks only the bed.
// Run: node tests/audio-gym.test.cjs [--rec <dir>]   (--rec saves 7:30 with ducking on, then off, as .webm)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ogg': 'audio/ogg' };
const serve = () => new Promise((res) => {
  const s = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(s));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const ri = process.argv.indexOf('--rec');
  const rec = ri > 0 ? process.argv[ri + 1] : null;
  const server = await serve();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/gyms/audio.html`);
  const fail = [...errors];
  const E = (fn, a) => page.evaluate(fn, a);

  const ranks = await E(() => [...document.querySelectorAll('#ranks button')].map((b) => +b.dataset.rank));
  if (ranks.join() !== '1,2,3,4,5,6,7,8,9,10') fail.push('rank buttons out of order: ' + ranks);
  const rows = await E(() => [...document.querySelectorAll('#row option')].length - 1);
  if (rows !== 11) fail.push(`moment rows ${rows}, expected 11`);

  // Every row: winner is its lowest rank, runner-up the next.
  for (let i = 0; i < 11; i++) {
    const r = await E(async (i) => { await gym.playRow(i); await new Promise((r) => setTimeout(r, 150)); const d = gym.duckFactors(); return { w: d.winner, r: d.runner, want: gym.ROWS[i].ranks }; }, i);
    if (r.w !== r.want[0] || r.r !== r.want[1]) fail.push(`row ${i}: winner ${r.w}/${r.r}, want ${r.want[0]}/${r.want[1]}`);
  }

  // 7:30 with ducking.
  let recOn, recOff;
  const startRec = () => E(() => { const d = gym.ctx.createMediaStreamDestination(); gym.master.connect(d); const m = new MediaRecorder(d.stream); const ch = []; m.ondataavailable = (e) => ch.push(e.data); m.start(); window.__rec = { m, ch, d }; });
  const stopRec = () => E(() => new Promise((res) => { const { m, ch, d } = window.__rec; m.onstop = async () => { gym.master.disconnect(d); const b = new Blob(ch); const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); res(btoa(s)); }; m.stop(); }));
  await E(() => gym.playRow(8));
  if (rec) await startRec();
  await sleep(3000);
  const on = await E(() => { const g = {}; for (const c of gym.CH) if (gym.nodes[c.id].playing) g[c.id] = +(gym.nodes[c.id].dist.gain.value * gym.nodes[c.id].duck.gain.value).toFixed(3); const d = gym.duckFactors(); return { g, duck: Object.fromEntries(Object.entries(d.f).map(([k, v]) => [k, +gym.nodes[k].duck.gain.value.toFixed(3)])), w: d.winner, r: d.runner }; });
  if (rec) { recOn = await stopRec(); }
  console.log('7:30 ducking on:', JSON.stringify(on));
  if (on.w !== 1 || on.r !== 2) fail.push('7:30 winner/runner wrong');
  if (Math.abs(on.duck.bed - 0.25) > 0.03) fail.push(`bed duck ${on.duck.bed}, want ~0.25`);
  if (Math.abs(on.duck.r1 - 1) > 0.01) fail.push('hunt ducked');
  if (!(on.duck.r2 > 0.6 && on.duck.r2 < 0.8)) fail.push(`alarm duck ${on.duck.r2}`);
  if (!(on.duck.r6 > 0.4 && on.duck.r6 < 0.6)) fail.push(`crewmate-down duck ${on.duck.r6}`);
  if (!(on.g.r1 > on.g.r2 && on.g.r2 > on.g.r6)) fail.push('hunt is not on top with the alarm second');
  if (shotDir(rec)) await page.screenshot({ path: path.join(rec, 'gym-7-30-ducking-on.png'), fullPage: true });

  await E(() => { document.querySelector('#duck').click(); });
  if (rec) await startRec();
  await sleep(3000);
  const off = await E(() => Object.fromEntries(gym.CH.filter((c) => gym.nodes[c.id].playing && gym.distGain(c) > 0.001).map((c) => [c.id, +gym.nodes[c.id].duck.gain.value.toFixed(3)])));
  if (rec) recOff = await stopRec();
  console.log('7:30 ducking off (duck gains):', JSON.stringify(off));
  if (Object.values(off).some((v) => Math.abs(v - 1) > 0.03)) fail.push('ducking off did not restore gains');
  if (shotDir(rec)) await page.screenshot({ path: path.join(rec, 'gym-7-30-ducking-off.png'), fullPage: true });

  // Crew talking at 0:30: ducks only the bed, never ducked itself.
  await E(() => { document.querySelector('#duck').click(); });
  await E(async () => { await gym.playRow(0); document.querySelector('#voice').click(); await new Promise((r) => setTimeout(r, 2500)); });
  const v = await E(() => ({ bed: gym.nodes.bed.duck.gain.value, r9: gym.nodes.r9.duck.gain.value, voice: gym.nodes.voice.duck.gain.value }));
  console.log('0:30 + crew talking:', JSON.stringify(v));
  if (Math.abs(v.bed - 0.5) > 0.05 || Math.abs(v.voice - 1) > 0.01) fail.push('voice ducking wrong');
  if (Math.abs(v.r9 - 1) > 0.01) fail.push('voice ducked rising night');

  const ph = await E(() => [...gym.buffers.entries()].filter(([, e]) => e.placeholder).map(([k]) => k));
  console.log('placeholders (files not in the build yet):', ph.length ? ph.join(', ') : 'none');

  if (rec) {
    fs.writeFileSync(path.join(rec, 'gym-7-30-ducking-on.webm'), Buffer.from(recOn, 'base64'));
    fs.writeFileSync(path.join(rec, 'gym-7-30-ducking-off.webm'), Buffer.from(recOff, 'base64'));
  }
  await browser.close(); server.close();
  fail.push(...errors.filter((e) => !fail.includes(e)));
  if (fail.length) { console.error('FAIL:\n' + fail.join('\n')); process.exit(1); }
  console.log('PASS');
})();
function shotDir(d) { return !!d; }
