// "Hear it in the build" links (#94): every ranked cue's link in docs/audio/priorities.md opens index.html
// where the doc says, and doing what the doc says makes that cue play. Gym links pick the right button.
// Links and wording live in tools/audio/cues.cjs.
// Run: node tests/cue-links.test.cjs
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const CUES = require('../tools/audio/cues.cjs');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.ogg': 'audio/ogg' };
let fails = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails++; };

// What "doing what the doc says" means for each rank, and how we know the cue is playing.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (page, fn, secs, arg) => { for (let t = 0; t < secs * 10; t++) { if (await page.evaluate(fn, arg)) return true; await sleep(100); } return false; };
// Dig as a player does since #67: click when the timing marker is in the gold zone. The helper also moves the marker
// on in real time (as at a smooth frame rate): on a slow CI runner a frame can take seconds, and the marker jumps.
const clicker = (page, on) => page.evaluate((v) => { clearInterval(window.__clk); if (v) window.__clicks ||= { tries: 0, got: 0 }; window.__clk = setInterval(() => { rg.digTiming.update(0.016); if (!rg.digTiming.locked && rg.digTiming.judge() !== 'miss') { __clicks.tries++; if (rg.digClick()) __clicks.got++; } }, 16); }, on);
const digTo = async (page, frac) => { await clicker(page, true); const ok = await until(page, (f) => f >= 1 ? rg.dig.done : rg.dig.state.progress > f, 90, frac); await clicker(page, false); return ok; };
const digOut = (page) => digTo(page, 1);
const pry = async (page) => { await page.keyboard.down('KeyE'); const ok = await until(page, () => !rg.dig.state.lidOn, 15); await page.keyboard.up('KeyE'); return ok; }; // hold E, as the player does
const PLAYS = {
  // Since #93 the threat cues play in the plain Play page's one mix (rg.nightMix), from the stand-in actors.
  1: async (p) => (await digOut(p)) && (await pry(p)) && until(p, () => rg.nightMix.rows().some((r) => r.id === 'hunting' && r.inRange), 8),
  2: async (p) => until(p, () => rg.nightMix.rows().some((r) => r.id === 'alarm' && r.inRange), 30),
  3: async (p) => (await digOut(p)) && (await pry(p)) && until(p, () => rg.nightMix.rows().some((r) => r.id === 'rising' && r.inRange), 3),
  4: async (p) => (await digTo(p, 0.55)) && until(p, () => rg.nightMix.state.knocking && rg.nightMix.rows().some((r) => r.id === 'stirring' && r.inRange), 3),
  5: async (p) => until(p, () => rg.nightMix.rows().some((r) => r.id === 'watch' && r.inRange), 30),
  6: async (p) => { for (let i = 0; i < 8; i++) { await p.keyboard.press('Digit3'); if (await until(p, () => rg.nightMix.state.downed > 0, 1)) return true; } return false; },
  7: async (p) => (await digOut(p)) && (await pry(p)) && until(p, () => rg.nightMix.state.winner === 7, 3),
  8: async (p) => { await clicker(p, true); const ok = await until(p, () => rg.nightMix.state.winner === 8, 60); await clicker(p, false); return ok; }, // the first in-time stroke can take a while on a slow CI runner
  10: async (p) => until(p, () => rg.nightMix.state.started && rg.nightMix.state.winner === 10, 6),
};

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0, async () => {
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  for (const c of CUES) {
    for (const f of c.files) check(fs.existsSync(path.join(ROOT, 'assets/audio', f)), `${c.cue}: file assets/audio/${f} exists`);
    if (!c.link) { check(c.rank === 9 || c.rank === null, `${c.cue}: no build link (gym only)`); continue; }
    // One retry on a fresh page: on the shared CI runner a page now and then never lands a dig stroke (also seen on main).
    for (let attempt = 1; attempt <= 2; attempt++) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = []; page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${base}/index.html?${c.link}&lite`); // &lite: no shadows, so a software-GPU CI runner keeps a usable frame rate
      await page.waitForFunction(() => window.RGBoot && window.RGBoot.state === 'ready' && window.rg, null, { timeout: 40000, polling: 100 });
      const at = await page.evaluate(() => [rg.player.pos.x, rg.player.pos.z]);
      const q = new URLSearchParams(c.link);
      if (q.has('pos') && attempt === 1) { const [x, z] = q.get('pos').split(',').map(Number); check(Math.hypot(at[0] - x, at[1] - z) < 0.6, `rank ${c.rank} ${c.cue}: link puts you at (${x}, ${z}) (at ${at.map((v) => v.toFixed(1))})`); }
      await page.click('#boot .card'); // first click starts play and the sound
      await page.waitForTimeout(800);
      let ok = false;
      try { ok = await PLAYS[c.rank](page); } catch (e) { errors.push(e.message); }
      const why = await page.evaluate(() => JSON.stringify({ prog: rg.dig?.state.progress, lidOn: rg.dig?.state.lidOn, keyE: rg.keys.has('KeyE'), win: rg.audio?.state.winning, mix: rg.nightMix?.state.winner, d: rg.audio?.state.dist,
        canDig: rg.canDig?.(rg.eyeRay()), yaw: +rg.player.yaw.toFixed(2), pitch: +rg.player.pitch.toFixed(2), pos: [rg.player.pos.x, rg.player.pos.y, rg.player.pos.z].map((v) => +v.toFixed(2)),
        drag: rg.haul?.isDragging(), down: !!rg.player.downed, timing: rg.digTiming && { x: +rg.digTiming.x.toFixed(2), locked: rg.digTiming.locked, last: rg.digTiming.last?.q }, clicks: window.__clicks }));
      await page.close();
      if (!ok && attempt === 1) { console.log(`  note  rank ${c.rank}: no luck on the first page, trying a fresh one (${why})`); continue; }
      check(!!ok, `rank ${c.rank} ${c.cue}: plays from index.html?${c.link} (${why})`);
      check(errors.length === 0, `rank ${c.rank}: no page errors (${errors.join('; ')})`);
      break;
    }
  }
  // Gym links pick the cue's button and play it on the first click.
  const g = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  for (const c of CUES) {
    await g.goto(`${base}/gyms/audio.html?${c.gym}`);
    await g.waitForFunction(() => window.gym, null, { timeout: 20000 });
    const marked = await g.evaluate((voice) => voice ? document.getElementById('voice').parentElement.classList.contains('on') : document.querySelector('#ranks button.on')?.dataset.rank, c.gym === 'voice');
    await g.mouse.click(5, 5);
    const playing = await until(g, c.gym === 'voice' ? () => gym.state.voice && gym.nodes.voice?.playing : () => gym.state.solo != null && gym.CH.some((x) => x.r === gym.state.solo && gym.nodes[x.id]?.playing), 5);
    const solo = await g.evaluate(() => gym.state.solo);
    check(c.gym === 'voice' ? marked && playing : String(marked) === String(c.rank) && solo === c.rank && playing, `gym ?${c.gym}: picks ${c.cue} and plays it on the first click`);
  }
  await browser.close(); server.close();
  console.log(fails ? `CUE LINKS FAIL (${fails})` : 'CUE LINKS PASS');
  process.exit(fails ? 1 : 0);
});
