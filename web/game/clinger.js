// The Clinger (#100): a greybox stand-in monster (a small hunched box) that leaps out of the coffin onto your back.
// Comes out of the boss's grave when what it holds is 'clinger' (?wheel=clinger until the dig wheel #96 rolls it).
//
// While it clings:   you walk at half speed, your steering drifts, you can't carry a body (you drop it), and it drains
//                    you: 20 s on your back and you go down, as when the chaser catches you.
// Solo escapes:      mash Space (a meter fills; you can't jump with it on your back, so Space doesn't jump), swing the
//                    shovel (#98: right-click or F, the 'shovel:swing' event), or back hard into a headstone or wall.
// Knocked off:       it scuttles away and comes back for another go after 8 s, unless you're in the wagon light.
// Co-op hook:        pullOff(byPos): another crew body pressing E within 1.5 m of you pulls it off at once. Host-side,
//                    not wired to a second player yet (no networking this cycle).
// Replication:       state is a plain snapshot (phase, position, facing, meter, drain), like the chaser's.
// Events:            chaser:spawn { id: 'clinger', kind: 'clinger', ... } when it leaps out, crew:down (via goDown).
import * as THREE from 'three';
import { gameEvents } from './events.js';

export const CLINGER = {
  leapDelay: 0.8,  // s after the lid comes off before it springs
  leapTime: 0.7,   // s in the air, homing on your back
  slow: 0.5,       // your walking speed while it clings
  drift: 0.55,     // rad/s at most: how hard it tugs your steering
  drainFor: 20,    // s on your back before you go down
  mashNeed: 1,     // the meter: each Space press adds mashAdd, it drains at mashDecay per second
  mashAdd: 0.15, mashDecay: 0.2, // about 7 quick presses
  scrapeSpeed: 1.0, // m/s backwards into a headstone or wall to scrape it off (you walk 1.6 m/s with it on)
  retryAfter: 8,   // s after being knocked off before it tries again
  fleeSpeed: 3.5, fleeFor: 1.4, runSpeed: 4.2, leapFrom: 1.6,
  wagonLight: 4.5, // m from the wagon: the light it won't come into
  pullReach: 1.5,  // m: a crewmate this close pressing E pulls it off
};

export function setupClinger({ scene, player, coffin, groundHeight, wagon, dom, haul = null, goDown, isDown = () => false, firstPerson = () => true, flash = () => {}, events = gameEvents }) {
  const clock = () => performance.now() / 1000;
  // ---- a small hunched box: low body tipped forward, a head stuck out in front, two arms ----
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: 0x8a6f8f, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.5), mat); body.position.y = 0.3; body.rotation.x = -0.45; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), mat); head.position.set(0, 0.5, -0.3); g.add(head);
  for (const sx of [-1, 1]) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.42), mat); a.position.set(sx * 0.24, 0.32, -0.28); g.add(a); }
  g.visible = false; scene.add(g);

  const st = { phase: null, x: 0, y: 0, z: 0, yaw: 0, t0: 0, from: null, meter: 0, drained: 0, offAt: -99, flee: null, lurkMsg: 0, escapes: [], driftT: Math.random() * 10 };
  let pending = null;
  const pos = () => [st.x, st.y + 0.3, st.z];

  function spawn() {
    st.phase = 'leap'; st.t0 = clock(); st.from = [coffin[0], coffin[1], coffin[2]]; st.fromCoffin = true;
    [st.x, st.y, st.z] = st.from; g.visible = true;
    events.emit('chaser:spawn', { id: 'clinger', kind: 'clinger', getPos: pos, standIn: true });
    flash('Something leaps out of the coffin!', 1.5);
  }
  function backSpot() { // on your back: behind you, at shoulder height
    const bx = Math.sin(player.yaw) * 0.32, bz = Math.cos(player.yaw) * 0.32;
    return [player.pos.x + bx, player.pos.y + 1.05, player.pos.z + bz];
  }
  function latch() {
    st.phase = 'on'; st.meter = 0; st.drained = 0;
    player.clingSlow = CLINGER.slow; player.noJump = true; if (haul) haul.noGrab = true;
    if (haul?.isDragging()) haul.drop?.();
    flash('It\'s on your back! Mash Space, swing the shovel (right-click / F), or back into a stone.', 3);
  }
  function knockOff(how) {
    if (st.phase !== 'on') return false;
    st.phase = 'flee'; st.offAt = clock(); st.meter = 0; st.drained = 0; st.escapes.push(how);
    const away = Math.atan2(st.x - player.pos.x, st.z - player.pos.z) + (Math.random() - 0.5) * 0.8;
    st.flee = [Math.sin(away), Math.cos(away)];
    st.y = groundHeight(st.x, st.z);
    player.clingSlow = 1; player.noJump = false;
    flash({ space: 'You shook it off!', shovel: 'Whack! It lets go.', scrape: 'Scraped it off on the stone!', crew: 'Your mate pulls it off!', down: 'It hops off you.', light: 'It shies away from the wagon light!' }[how] || 'It lets go.', 2);
    return true;
  }
  const inWagonLight = () => Math.hypot(player.pos.x - wagon[0], player.pos.z - wagon[2]) < CLINGER.wagonLight;

  // ---- solo escapes: input ----
  const onKey = (e) => { if (e.code === 'Space' && !e.repeat && st.phase === 'on') st.meter += CLINGER.mashAdd; };
  const onSwing = ({ local = true } = {}) => { if (st.phase === 'on' && local) knockOff('shovel'); }; // your own swing: it's on your back
  addEventListener('keydown', onKey);

  // ---- the HUD: the shake-off meter and how long until it drains you ----
  const hud = document.createElement('div');
  hud.id = 'clingerhud';
  hud.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:9;width:300px;font:600 14px system-ui,sans-serif;color:#f2dcff;text-shadow:0 1px 3px #000;text-align:center;pointer-events:none';
  hud.innerHTML = '<div>Mash <b>Space</b> to shake it off</div><div style="height:12px;background:#0008;border:1px solid #f2dcff88;margin:4px 0"><div id="clingermeter" style="height:100%;width:0;background:#d9a6ff"></div></div>' +
    '<div id="clingerdrain" style="font-size:12px;opacity:.9"></div>';
  hud.hidden = true; document.body.append(hud);
  const meterEl = hud.querySelector('#clingermeter'), drainEl = hud.querySelector('#clingerdrain');
  const vignette = document.createElement('div');
  vignette.style.cssText = 'position:fixed;inset:0;z-index:8;pointer-events:none;box-shadow:inset 0 0 120px 30px #5a1f6acc';
  vignette.hidden = true; document.body.append(vignette);

  function tick(dt) {
    const now = clock();
    const p = player.pos;
    if (st.phase === 'leap') {
      const k = Math.min(1, (now - st.t0) / CLINGER.leapTime), to = backSpot();
      st.x = st.from[0] + (to[0] - st.from[0]) * k; st.z = st.from[2] + (to[2] - st.from[2]) * k;
      st.y = st.from[1] + (to[1] - st.from[1]) * k + Math.sin(k * Math.PI) * 1.2;
      st.yaw = player.yaw;
      if (k >= 1 && inWagonLight() && !st.fromCoffin) { st.phase = 'on'; knockOff('light'); } // the light makes it let go mid-leap
      else if (k >= 1) latch();
    } else if (st.phase === 'on') {
      [st.x, st.y, st.z] = backSpot(); st.yaw = player.yaw;
      player.clingSlow = CLINGER.slow; player.noJump = true;
      if (haul?.isDragging()) { haul.drop?.(); flash('You can\'t carry with that thing on you! You drop it.', 2); }
      if (haul) haul.noGrab = true;
      // It tugs your steering about: a slow wander left and right.
      st.driftT += dt; player.yaw += Math.sin(st.driftT * 1.3) * (0.6 + 0.4 * Math.sin(st.driftT * 0.47)) * CLINGER.drift * dt;
      // Scrape: backing hard into a headstone or wall (plot.js marks player.scrape when the wall pushes you forward).
      if (player.scrape && now - player.scrape.at < 0.2 && player.scrape.speed >= CLINGER.scrapeSpeed) { player.scrape = null; knockOff('scrape'); }
      else {
        st.meter = Math.max(0, st.meter - CLINGER.mashDecay * dt);
        if (st.meter >= CLINGER.mashNeed) knockOff('space');
        else if (!isDown()) { st.drained += dt; if (st.drained >= CLINGER.drainFor) { knockOff('down'); goDown(); } }
      }
      if (isDown() && st.phase === 'on') knockOff('down');
    } else if (st.phase === 'flee' || st.phase === 'wait' || st.phase === 'run') {
      if (haul) haul.noGrab = false;
      const age = now - st.offAt;
      if (st.phase === 'flee') {
        if (age < CLINGER.fleeFor) { st.x += st.flee[0] * CLINGER.fleeSpeed * dt; st.z += st.flee[1] * CLINGER.fleeSpeed * dt; st.yaw = Math.atan2(-st.flee[0], -st.flee[1]); }
        else st.phase = 'wait';
      }
      if (st.phase === 'wait' && age >= CLINGER.retryAfter && !isDown()) st.phase = 'run';
      if (st.phase === 'run') {
        const dx = p.x - st.x, dz = p.z - st.z, d = Math.hypot(dx, dz);
        st.yaw = Math.atan2(-dx, -dz);
        if (inWagonLight()) { // it won't come into the light: it hangs back at the edge
          const dw = Math.hypot(st.x - wagon[0], st.z - wagon[2]);
          if (dw > CLINGER.wagonLight + 1.5) { const s = Math.min(d, CLINGER.runSpeed * dt) / (d || 1); st.x += dx * s; st.z += dz * s; }
          if (now - st.lurkMsg > 6) { st.lurkMsg = now; flash('It won\'t come into the wagon light.', 2); }
        } else if (d < CLINGER.leapFrom) { st.phase = 'leap'; st.t0 = now; st.from = [st.x, st.y, st.z]; st.fromCoffin = false; }
        else { const s = Math.min(d, CLINGER.runSpeed * dt) / (d || 1); st.x += dx * s; st.z += dz * s; }
      }
      // keep inside the yard
      st.x = THREE.MathUtils.clamp(st.x, -14.6, 14.6); st.z = THREE.MathUtils.clamp(st.z, -14.6, 14.6);
      if (st.phase !== 'leap') st.y = groundHeight(st.x, st.z);
    }
    if (st.phase !== 'on') { if (player.clingSlow !== 1) player.clingSlow = 1; player.noJump = false; }
    if (st.phase) { g.position.set(st.x, st.y, st.z); g.rotation.y = st.yaw; g.visible = !(st.phase === 'on' && firstPerson()); }
    const on = st.phase === 'on';
    hud.hidden = !on; vignette.hidden = !on;
    if (on) {
      meterEl.style.width = `${Math.min(100, st.meter / CLINGER.mashNeed * 100).toFixed(0)}%`;
      drainEl.textContent = `or swing the shovel (right-click / F), or back hard into a stone · it drains you: down in ${Math.ceil(CLINGER.drainFor - st.drained)} s`;
    }
  }

  const offs = [
    events.on('grave:burst', ({ outcome }) => { // the dig wheel stopped on Clinger (#108): out it leaps, lid or no lid
      if (outcome !== 'clinger') return;
      clearTimeout(pending); spawn();
    }),
    events.on('lid:open', ({ outcome }) => {
      if (outcome !== 'clinger') return;
      clearTimeout(pending); pending = setTimeout(spawn, CLINGER.leapDelay * 1000);
    }),
    events.on('shovel:swing', onSwing), // the shovel swing (#98)
  ];

  return {
    tick, CLINGER, knockOff,
    /** Co-op hook (host-side): a crew body at byPos pressing E pulls it off if it is within reach of you. */
    pullOff(byPos) {
      if (st.phase !== 'on') return false;
      if (Math.hypot(byPos[0] - player.pos.x, byPos[2] - player.pos.z) > CLINGER.pullReach) return false;
      return knockOff('crew');
    },
    /** A replication snapshot, like the chaser's (who it's on, where it is, how close to shaking off or draining). */
    get state() {
      return st.phase ? { phase: st.phase, on: st.phase === 'on' ? 'me' : null, x: st.x, y: st.y, z: st.z, yaw: st.yaw,
        meter: st.meter, drained: st.drained, retryIn: st.phase === 'flee' || st.phase === 'wait' ? Math.max(0, CLINGER.retryAfter - (clock() - st.offAt)) : 0, escapes: [...st.escapes] } : null;
    },
    spawn,
    dispose() { offs.forEach((o) => o()); clearTimeout(pending); removeEventListener('keydown', onKey); hud.remove(); vignette.remove(); scene.remove(g); },
  };
}
