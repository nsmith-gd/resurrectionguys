// Headless check of gyms/ragdoll.html: 24 grab/drag/drop cycles through the pit, against the
// fence and across the floor. Fails if the body ever sinks through the ground or stays stuck.
// Run: node tests/ragdoll-gym.test.cjs [--shots <dir>]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rsp) => {
      const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, () => res(s));
  });
}

(async () => {
  const shotsIdx = process.argv.indexOf('--shots');
  const shots = shotsIdx > 0 ? process.argv[shotsIdx + 1] : null;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/gyms/ragdoll.html`);
  await page.waitForFunction(() => window.gym && window.gym.ready, null, { timeout: 30000 });

  const result = await page.evaluate(async () => {
    const g = window.gym;
    g.manual = true;
    const { body, system, player, PIT } = g;
    const log = [];
    let worstSink = 0, stuckSteps = 0, maxStuck = 0, failures = [];
    const pel = () => body.parts[0].rb.translation();
    function watch() {
      // Sink check: any part centre more than its radius + 3 cm below the surface under it.
      for (const p of body.parts) {
        const t = p.rb.translation();
        const inPit = Math.abs(t.x) < PIT.hx && Math.abs(t.z) < PIT.hz;
        const floor = inPit ? -PIT.depth : 0;
        const sink = floor - (t.y - p.radius);
        if (sink > worstSink) worstSink = sink;
        if (sink > 0.08) failures.push(`sank ${sink.toFixed(2)}m (${p.name})`);
      }
      // Stuck check while dragging: stretched and not moving.
      const gr = system.grabs.get(g.PLAYER_ID);
      if (gr && gr.stretch > 0.6 && body.speed() < 0.35) { stuckSteps++; maxStuck = Math.max(maxStuck, stuckSteps); } else stuckSteps = 0;
    }
    function run(n, input) {
      player.setInput(input);
      for (let i = 0; i < n; i++) { g.step(1, false); watch(); }
    }
    function aimAt(t) {
      const e = player.eye().origin;
      const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    }
    function grab(partName) {
      const p = body.byName[partName].rb.translation();
      // walk/teleport to 1.3 m from the part, horizontally
      const e = player.position; let dx = e.x - p.x, dz = e.z - p.z; const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      let sx = p.x + dx * 1.3, sz = p.z + dz * 1.3;
      // Part down in the grave: stand at the long side beside it, like a player would.
      if (p.y < -0.4) { sx = (e.x >= 0 ? 1 : -1) * (PIT.hx + 0.4); sz = Math.max(-PIT.hz, Math.min(PIT.hz, p.z)); }
      // don't stand inside the pit
      else if (Math.abs(sx) < PIT.hx + 0.4 && Math.abs(sz) < PIT.hz + 0.4) { sz = p.z >= 0 ? PIT.hz + 0.6 : -PIT.hz - 0.6; sx = p.x; }
      player.teleport(sx, 0.86, sz);
      run(2, { f: 0, r: 0 });
      aimAt(p);
      g.setGrab(true);
      run(2, { f: 0, r: 0 });
      if (!system.isDragging(g.PLAYER_ID) && p.y < -0.4) {
        // edge blocks the view from this side of the grave: walk round to the other side
        g.setGrab(false); run(1, { f: 0, r: 0 });
        player.teleport(-sx, 0.86, sz); run(2, { f: 0, r: 0 });
        aimAt(p); g.setGrab(true); run(2, { f: 0, r: 0 });
      }
      // Something (fence, another limb) in the way: step round the body and try again.
      for (let a = 1; a < 4 && !system.isDragging(g.PLAYER_ID) && p.y > -0.4; a++) {
        g.setGrab(false); run(1, { f: 0, r: 0 });
        const ang = Math.atan2(dz, dx) + a * Math.PI / 2;
        player.teleport(p.x + Math.cos(ang) * 1.3, 0.86, p.z + Math.sin(ang) * 1.3); run(2, { f: 0, r: 0 });
        aimAt(p); g.setGrab(true); run(2, { f: 0, r: 0 });
      }
      return system.isDragging(g.PLAYER_ID);
    }
    function drop(settle = 90) { g.setGrab(false); run(settle, { f: 0, r: 0 }); }
    const limbs = ['head', 'forearmL', 'forearmR', 'shinL', 'shinR', 'torso', 'pelvis', 'upperArmL', 'thighR'];
    let cycles = 0, grabsOk = 0, liftedOut = 0, pitTries = 0;

    for (let i = 0; i < 24; i++) {
      const limb = limbs[i % limbs.length];
      const kind = ['floor', 'pit-in', 'pit-out', 'fence'][i % 4];
      if (kind === 'pit-out' && pel().y > -0.8) { body.reset(g.POSES.pit.pos, g.POSES.pit.rot); run(60, { f: 0, r: 0 }); }
      const start = pel();
      const ok = grab(kind === 'pit-out' ? 'head' : limb);
      if (!ok) { failures.push(`cycle ${i} (${kind}): could not grab ${kind === 'pit-out' ? 'head' : limb} at y ${body.byName[limb].rb.translation().y.toFixed(2)}`); cycles++; drop(10); continue; }
      grabsOk++;
      if (kind === 'floor') {
        player.pitch = -0.45; run(150, { f: -1, r: 0.3 });          // back away dragging across the floor
      } else if (kind === 'pit-in') {
        // drag toward and over the pit, then drop it in
        // walk toward the grave holding the body in front, then over it
        const pp = player.position; player.yaw = Math.atan2(pp.x, pp.z); player.pitch = -0.5;
        run(150, { f: 1, r: 0 });
      } else if (kind === 'pit-out') {
        pitTries++;
        // stand at the pit's end, look down, haul up while backing off
        const pp = player.position; player.yaw = Math.atan2(pp.x, pp.z); // face the pit centre
        const p0 = player.pitch;
        for (let k = 0; k < 40; k++) { player.pitch = p0 + (k / 40) * (-0.1 - p0); run(3, { f: 0, r: 0 }); }
        run(150, { f: -1, r: 0 });
      } else if (kind === 'fence') {
        // drag it hard into the fence and along it
        const pp = player.position; player.yaw = Math.atan2(pp.x, pp.z - g.FENCE_Z); player.pitch = -0.4;
        run(240, { f: 1, r: 0 });
        run(120, { f: 0, r: 1 });
        run(90, { f: -1, r: 0 });
      }
      const end = pel();
      if (kind === 'pit-out' && end.y > -0.6) liftedOut++;
      const moved = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
      log.push(`${i} ${kind.padEnd(7)} ${limb.padEnd(9)} moved ${moved.toFixed(2)}m end y ${end.y.toFixed(2)} unstuck ${system.stats.unstuck}`);
      drop();
      cycles++;
    }
    return { cycles, grabsOk, liftedOut, pitTries, worstSink, maxStuckSec: maxStuck / 60, stats: { ...system.stats }, failures, log };
  });
  if (shots) {
    await page.evaluate(() => { const g = window.gym; g.body.reset(g.POSES.floor.pos, g.POSES.floor.rot); g.player.teleport(0.9, 0.86, 5.2, 0, -0.38); g.player.setInput({ f: 0, r: 0 }); g.step(90); });
    await page.screenshot({ path: path.join(shots, 'gym-overview.png') });
  }
  await browser.close(); server.close();

  console.log(result.log.join('\n'));
  console.log(JSON.stringify({ ...result, log: undefined }, null, 1));
  const fail = [...errors, ...result.failures];
  if (result.maxStuckSec > 3) fail.push(`stuck for ${result.maxStuckSec.toFixed(1)}s`);
  if (result.stats.fellThrough) fail.push('fell through world');
  if (result.liftedOut < result.pitTries) fail.push(`lifted out of pit ${result.liftedOut}/${result.pitTries}`);
  if (fail.length) { console.error('FAIL:\n' + fail.join('\n')); process.exit(1); }
  console.log('PASS');
})();
