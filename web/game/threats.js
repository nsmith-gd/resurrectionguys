// Stand-in threats in the churchyard (#93), on by default in index.html, until the real watchman and creature land.
// They are greybox actors that fire the same game events the real ones will (web/game/events.js), so the night mix
// (web/game/nightMix.js) plays every threat cue from them:
//   Watchman  a grey post with an orange lantern and his lantern cone on the ground, walking his patrol loop at
//             1.4 m/s. Step into the cone (9 m, 30° either side) and he spots you: watchman:spotted (10 s cooldown).
//             ?nowatch leaves him out.
//   Chaser    a green post that rises out of the coffin 2.4 s after a restless grave's lid comes off (creature), climbs
//             out for 1.5 s, then trots at you at 3 m/s. Within 0.9 m it catches you: you go down (crew:down) and
//             it sinks back into the soil. It gives up after 45 s.
//   Shovel    (#98) right-click or F swings the shovel in a short arc in front of you (1 s cooldown). A hit on the chaser
//             knocks it back 3 m and stuns it for 3 s (it slumps, then gets back up); the third hit sends it back into the
//             soil for good (chaser:gone). Every swing fires shovel:swing { origin, dir, reach, half } for other monsters
//             (a Clinger to knock loose, a Mimic to wake early) to listen to. Host-side: a client sends 'swing'.
//   Escape    (#99) two ways to get away without fighting. Line of sight: anything 0.9 m or taller between you (a
//             headstone, the obelisk, the churchyard wall, the wagon) hides you: it slows to a creep, and after 4 s unseen it loses you, walks to
//             where it last saw you, wanders for 5 s with a '?' over it, then sinks back. Safe light: a ring of lantern
//             light 4 m round the wagon that it won't enter; it stops at the edge and gives up after 6 s of you in it.
//             It hunts at a little under your sprint (5.3 vs 5.8 m/s): running works, but only just.
//   Down      you can't move for 8 s (a countdown in the middle of the screen), then you get back up (crew:up).
// trigger(n): debug keys, only while the audio debug table is open: 1 lid off, 2 spotted, 3 go down, 4 dig past halfway.
import * as THREE from 'three';
import { gameEvents } from './events.js';

export const STAND_IN = { chaserSpeed: 5.3, chaserDelay: 2.4, climb: 1.5, giveUp: 45, catchAt: 0.9, coneLen: 9, coneHalf: Math.PI / 6,
  spotCooldown: 10, downFor: 8, watchSpeed: 1.4,
  loseAfter: 4, creepSpeed: 0.8, searchFor: 5, searchSpeed: 2.2, wanderSpeed: 1.4, reacquire: 3, sightTop: 0.9,
  lightRadius: 4, lightGiveUp: 6,
  swingCooldown: 1.0, swingReach: 2.3, swingHalf: Math.PI * 0.33, knockback: 3.0, knockTime: 0.25, stun: 3.0, hitsToBanish: 3, sinkTime: 1.2, mimicDelay: 4 };
// His beat: a loop clockwise from the south-west corner seen from above: east along the path in front of the gate,
// north up the east side, west behind the back row, south down the west side.
export const PATROL = [[-12, 6], [12, 6], [12, -13], [-12, -13]];

export function setupThreats({ scene, player, coffin, groundHeight, lantern, watchman = true, events = gameEvents, dig = null, onMimic = null,
  occluders = [], safeLight = null }) {
  const post = (color, h) => {
    const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, 0.35), m); b.position.y = h / 2; b.castShadow = true; g.add(b);
    const n = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.3), m); n.position.set(0, h - 0.2, -0.3); g.add(n); // a nose: which way it faces
    g.visible = false; scene.add(g); return g;
  };
  const clock = () => performance.now() / 1000;
  const st = { watch: null, chaser: null, down: null, lastSpot: -99, msg: null };

  // ---- escape (#99): line of sight and the safe light ----
  // Sight is judged from above: any occluder at least sightTop tall that the line between you crosses hides you.
  const sightBlockers = occluders.filter((b) => !b.hidden && b.top >= STAND_IN.sightTop);
  function segHitsBox(ax, az, bx, bz, b) { // slab test, 2D
    let t0 = 0, t1 = 1;
    for (const [a, d, lo, hi] of [[ax, bx - ax, b.x0, b.x1], [az, bz - az, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) return false; continue; }
      let u = (lo - a) / d, v = (hi - a) / d; if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false;
    }
    return true;
  }
  const canSee = (c, p) => !sightBlockers.some((b) => segHitsBox(c.x, c.z, p.x, p.z, b));
  const inLight = (x, z, pad = 0) => !!safeLight && Math.hypot(x - safeLight.x, z - safeLight.z) < STAND_IN.lightRadius + pad;
  function keepOutOfLight(c) { // monsters stop at the edge of the ring
    if (!safeLight) return;
    const dx = c.x - safeLight.x, dz = c.z - safeLight.z, d = Math.hypot(dx, dz), R = STAND_IN.lightRadius + 0.3;
    if (d >= R) return;
    const ux = d > 1e-3 ? dx / d : 1, uz = d > 1e-3 ? dz / d : 0;
    c.x = safeLight.x + ux * R; c.z = safeLight.z + uz * R;
  }
  if (safeLight) { // the ring of lantern light on the ground round the wagon
    const R = STAND_IN.lightRadius, g = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(R - 0.14, R, 64); ringGeo.rotateX(-Math.PI / 2);
    const discGeo = new THREE.CircleGeometry(R - 0.14, 64); discGeo.rotateX(-Math.PI / 2);
    const mat = (o) => new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: o, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, mat(0.7)), disc = new THREE.Mesh(discGeo, mat(0.1));
    ring.renderOrder = disc.renderOrder = 2; g.add(disc, ring);
    g.position.set(safeLight.x, 0.04, safeLight.z); scene.add(g);
    st.lightMesh = g;
  }
  // The '?' over a chaser that has lost you.
  const qTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
    x.font = 'bold 56px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 6; x.strokeStyle = '#1a1208'; x.strokeText('?', 32, 34); x.fillStyle = '#ffcf6b'; x.fillText('?', 32, 34);
    return new THREE.CanvasTexture(cv);
  })();
  const qMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: qTex, depthTest: false, transparent: true }));
  qMark.scale.set(0.9, 0.9, 1); qMark.renderOrder = 5; qMark.visible = false; scene.add(qMark);

  // ---- watchman ----
  if (watchman) {
    const g = post(0x3a3f4a, 1.85);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), lantern); lamp.position.set(0.32, 0.95, -0.25); g.add(lamp);
    // His lantern cone on the ground, so you can see where not to walk.
    const coneGeo = new THREE.CircleGeometry(STAND_IN.coneLen, 16, Math.PI / 2 - STAND_IN.coneHalf, STAND_IN.coneHalf * 2);
    coneGeo.rotateX(-Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.y = 0.08; cone.renderOrder = 2; g.add(cone);
    g.visible = true;
    st.watch = { g, cone, seg: 0, u: 0, x: PATROL[0][0], z: PATROL[0][1], yaw: 0 };
    const w = st.watch;
    const getPos = () => [w.x, 1.6, w.z];
    events.emit('watchman:spawn', { getPos, standIn: true });
  }
  function tickWatch(dt, now) {
    const w = st.watch; if (!w) return;
    let move = STAND_IN.watchSpeed * dt;
    while (move > 0) {
      const a = PATROL[w.seg], b = PATROL[(w.seg + 1) % PATROL.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const step = Math.min(move, (1 - w.u) * len); w.u += step / len; move -= step;
      w.x = a[0] + (b[0] - a[0]) * w.u; w.z = a[1] + (b[1] - a[1]) * w.u; w.yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
      if (w.u >= 1 - 1e-6) { w.seg = (w.seg + 1) % PATROL.length; w.u = 0; }
    }
    w.g.position.set(w.x, groundHeight(w.x, w.z), w.z); w.g.rotation.y = w.yaw;
    if (st.down) return; // a downed man isn't a target
    const p = player.pos, dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz);
    const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw), ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
    if (d < STAND_IN.coneLen && ang < STAND_IN.coneHalf && now - st.lastSpot > STAND_IN.spotCooldown) {
      st.lastSpot = now; events.emit('watchman:spotted', { local: true, pos: [w.x, 1.6, w.z] });
      flash('The watchman saw you!', 2.5);
    }
  }

  // ---- chaser ----
  let chaserMesh = null;
  function spawnChaser() {
    chaserGone();
    if (!chaserMesh) { chaserMesh = post(0x6f9a52, 1.4); chaserMesh.rotation.order = 'YXZ'; } // yaw, then tip over backwards
    chaserMesh.rotation.x = 0;
    const c = { x: coffin[0], z: coffin[2], y: coffin[1], born: clock(), hits: 0, knock: null, stunUntil: 0, sink: null,
      mode: 'hunt', lastSeen: { x: player.pos.x, z: player.pos.z }, unseen: 0, edgeFor: 0, search: null };
    st.chaser = c; chaserMesh.visible = true;
    events.emit('chaser:spawn', { id: 'stand-in', getPos: () => [c.x, c.y + 0.8, c.z], standIn: true });
  }
  function chaserGone() {
    if (!st.chaser) return;
    st.chaser = null; if (chaserMesh) chaserMesh.visible = false; qMark.visible = false;
    events.emit('chaser:gone', { id: 'stand-in' });
  }
  function tickChaser(dt, now) {
    const c = st.chaser; if (!c) { qMark.visible = false; return; }
    qMark.visible = c.mode === 'search' && !c.sink;
    if (qMark.visible) qMark.position.set(c.x, c.y + 1.85, c.z);
    const p = player.pos, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    const age = now - c.born;
    if (c.sink) { // banished: keels over and sinks into the soil
      const k = Math.min(1, (now - c.sink.t0) / STAND_IN.sinkTime);
      chaserMesh.rotation.x = 1.35;
      chaserMesh.position.set(c.x, c.sink.y - 1.6 * k, c.z);
      if (k >= 1) chaserGone();
      return;
    }
    if (c.knock) { // flying back from a hit
      const k = Math.min(1, (now - c.knock.t0) / STAND_IN.knockTime), e = 1 - (1 - k) * (1 - k);
      c.x = c.knock.x0 + (c.knock.x1 - c.knock.x0) * e; c.z = c.knock.z0 + (c.knock.z1 - c.knock.z0) * e;
      keepOutOfLight(c);
      c.y = groundHeight(c.x, c.z) + Math.sin(Math.PI * k) * 0.5;
      chaserMesh.rotation.x = 1.35 * e;
      if (k >= 1) c.knock = null;
      chaserMesh.position.set(c.x, c.y, c.z);
      return;
    }
    if (now < c.stunUntil) { // slumped on its back; climbs up again in the last 0.6 s
      const left = c.stunUntil - now;
      chaserMesh.rotation.x = 1.35 * Math.min(1, left / 0.6);
      c.y = groundHeight(c.x, c.z); chaserMesh.position.set(c.x, c.y, c.z);
      return;
    }
    chaserMesh.rotation.x = 0;
    if (age < STAND_IN.climb) c.y = coffin[1] + (groundHeight(c.x, c.z) - coffin[1]) * (age / STAND_IN.climb); // rising out of the coffin
    else if (age > STAND_IN.giveUp) { chaserGone(); return; }
    else if (d < STAND_IN.catchAt && !st.down && !inLight(p.x, p.z)) { chaserGone(); goDown(); return; }
    else {
      const sees = !st.down && canSee(c, p);
      let tx, tz, speed;
      if (c.mode === 'hunt') {
        if (sees) { c.lastSeen = { x: p.x, z: p.z }; c.unseen = 0; } else c.unseen += dt;
        // You're standing in the wagon's light: it waits at the edge, then gives up.
        c.edgeFor = inLight(p.x, p.z) ? c.edgeFor + dt : 0;
        if (c.edgeFor >= STAND_IN.lightGiveUp) { banish('It gives up and slinks back into the soil.'); return; }
        if (c.unseen >= STAND_IN.loseAfter) {
          c.mode = 'search'; c.search = { phase: 'goto', until: 0, to: null };
          events.emit('chaser:lost', { id: 'stand-in', at: [c.lastSeen.x, 0, c.lastSeen.z] });
          flash('It lost you...', 2);
        }
        // Can't see you: it slows to a creep toward where it last saw you, sniffing about.
        tx = sees ? p.x : c.lastSeen.x; tz = sees ? p.z : c.lastSeen.z; speed = sees ? STAND_IN.chaserSpeed : STAND_IN.creepSpeed;
      }
      if (c.mode === 'search') {
        if (sees && d < STAND_IN.reacquire) { // stumbled right onto you
          c.mode = 'hunt'; c.unseen = 0; c.search = null; c.lastSeen = { x: p.x, z: p.z };
          events.emit('chaser:found', { id: 'stand-in' });
          tx = p.x; tz = p.z; speed = STAND_IN.chaserSpeed;
        } else {
          const S = c.search;
          if (S.phase === 'goto' && Math.hypot(c.lastSeen.x - c.x, c.lastSeen.z - c.z) < 0.3) { S.phase = 'wander'; S.until = now + STAND_IN.searchFor; }
          if (S.phase === 'wander') {
            if (now >= S.until) { banish('It lost you and sinks back into the soil.'); return; }
            if (!S.to || Math.hypot(S.to.x - c.x, S.to.z - c.z) < 0.3) {
              const a = Math.random() * Math.PI * 2, r = 1 + Math.random() * 2.5;
              S.to = { x: c.lastSeen.x + Math.cos(a) * r, z: c.lastSeen.z + Math.sin(a) * r };
            }
            tx = S.to.x; tz = S.to.z; speed = STAND_IN.wanderSpeed;
          } else { tx = c.lastSeen.x; tz = c.lastSeen.z; speed = STAND_IN.searchSpeed; }
        }
      }
      const mx = tx - c.x, mz = tz - c.z, md = Math.hypot(mx, mz);
      const k = Math.min(md, speed * dt) / (md || 1); c.x += mx * k; c.z += mz * k;
      keepOutOfLight(c);
      c.y = groundHeight(c.x, c.z);
      if (md > 1e-3) chaserMesh.rotation.y = Math.atan2(-mx, -mz);
      chaserMesh.position.set(c.x, c.y, c.z);
      return;
    }
    chaserMesh.position.set(c.x, c.y, c.z); chaserMesh.rotation.y = Math.atan2(-dx, -dz);
  }
  /** It sinks back into the soil (lost you, gave up at the light, or three shovel hits). */
  function banish(msg) {
    const c = st.chaser; if (!c || c.sink) return;
    c.sink = { t0: clock(), y: c.y }; qMark.visible = false;
    if (msg) flash(msg, 2.5);
  }

  // ---- the shovel (#98): host-side; a client sends 'swing' and the host calls this for that player ----
  let lastSwing = -99;
  /** Swing from `who` (default: the local player). Returns null on cooldown, else { hit, hits, banished }. */
  function swing(who = player) {
    const now = clock();
    if (st.down || now - lastSwing < STAND_IN.swingCooldown) return null;
    lastSwing = now;
    const origin = [who.pos.x, who.pos.y + 1.2, who.pos.z], dir = [-Math.sin(who.yaw), 0, -Math.cos(who.yaw)];
    events.emit('shovel:swing', { origin, dir, reach: STAND_IN.swingReach, half: STAND_IN.swingHalf, local: who === player });
    const c = st.chaser, res = { hit: false, hits: c ? c.hits : 0, banished: false };
    if (!c || c.sink || c.knock || now - c.born < STAND_IN.climb) return res;
    const dx = c.x - who.pos.x, dz = c.z - who.pos.z, d = Math.hypot(dx, dz);
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * dir[0] + dz * dir[2]) / (d || 1))));
    if (d > STAND_IN.swingReach || (d > 0.4 && ang > STAND_IN.swingHalf)) return res;
    c.hits++; res.hit = true; res.hits = c.hits;
    events.emit('chaser:hit', { id: 'stand-in', hits: c.hits, pos: [c.x, c.y + 0.8, c.z] });
    if (c.hits >= STAND_IN.hitsToBanish) {
      banish('Back into the soil with you!'); res.banished = true;
    } else {
      const ux = d > 1e-3 ? dx / d : dir[0], uz = d > 1e-3 ? dz / d : dir[2];
      c.knock = { t0: now, x0: c.x, z0: c.z, x1: c.x + ux * STAND_IN.knockback, z1: c.z + uz * STAND_IN.knockback };
      c.stunUntil = now + STAND_IN.knockTime + STAND_IN.stun;
      c.born += STAND_IN.knockTime + STAND_IN.stun; // a stun doesn't eat into its hunting time
      flash(`Whack! (${c.hits}/${STAND_IN.hitsToBanish})`, 1.5);
    }
    return res;
  }

  // ---- you go down, and get back up after 8 s ----
  function goDown() {
    if (st.down) return;
    const at = [player.pos.x, player.pos.y + 0.3, player.pos.z];
    st.down = { until: clock() + STAND_IN.downFor };
    player.downed = true; player.vel.set(0, player.vel.y, 0);
    events.emit('crew:down', { id: 'me', local: true, getPos: () => at });
  }
  function getUp() {
    if (!st.down) return;
    st.down = null; player.downed = false;
    events.emit('crew:up', { id: 'me' });
    flash('You get back up.', 2);
  }

  // ---- lid / dig events from the gameplay ----
  let pendingChaser = null;
  const offs = [
    // A punishment on the dig wheel (#108): it bursts out the moment the wheel stops, lid or no lid.
    events.on('grave:burst', ({ outcome, kind }) => {
      if (outcome !== 'creature') return;
      clearTimeout(pendingChaser); spawnChaser();
      flash(kind === 'mimic' ? 'A Mimic bursts out of the grave!' : 'Something bursts out of the grave!', 2.5);
    }),
    events.on('lid:open', ({ outcome, kind }) => {
      if (outcome !== 'creature') return;
      clearTimeout(pendingChaser);
      // The dig wheel's punishments (#96): a Mimic lies there like a fresh body, then gets up and hunts you; a Chaser (or a
      // restless grave dug without the wheel) climbs out. (The Clinger is web/game/clinger.js, #100: lid:open outcome 'clinger'.)
      if (kind === 'mimic') {
        pendingChaser = setTimeout(() => { onMimic?.(); spawnChaser(); flash('The body gets up. It was a Mimic!', 2.5); }, STAND_IN.mimicDelay * 1000);
        return;
      }
      pendingChaser = setTimeout(spawnChaser, STAND_IN.chaserDelay * 1000);
    }),
  ];

  // ---- a message in the middle of the screen (down countdown, spotted) ----
  const msgEl = document.createElement('div');
  msgEl.id = 'threatmsg';
  msgEl.style.cssText = 'position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);z-index:9;color:#ffd7b0;font:600 22px system-ui,sans-serif;' +
    'text-shadow:0 2px 6px #000;pointer-events:none;text-align:center';
  msgEl.hidden = true; document.body.append(msgEl);
  function flash(text, sec) { st.msg = { text, until: clock() + sec }; }

  function tick(dt) {
    const now = clock();
    tickWatch(dt, now);
    tickChaser(dt, now);
    if (st.down && now >= st.down.until) getUp();
    let text = '';
    if (st.down) text = `You're down! Back on your feet in ${Math.ceil(st.down.until - now)} s`;
    else if (st.msg && now < st.msg.until) text = st.msg.text;
    msgEl.hidden = !text; if (text && msgEl.textContent !== text) msgEl.textContent = text;
  }

  // Debug keys (only while the audio debug table is open).
  const triggers = {
    1: () => {
      if (dig && dig.state.progress >= 1 && dig.state.lidOn) dig.removeLid(); // the real lid: the gameplay fires lid:open
      else events.emit('lid:open', { grave: 'boss', outcome: 'creature', pos: coffin }); // not dug yet: as if it were
    },
    2: () => { st.lastSpot = clock(); events.emit('watchman:spotted', { local: true }); flash('The watchman saw you!', 2.5); },
    3: () => goDown(),
    4: () => events.emit('dig:progress', { grave: 'boss', frac: 0.6, creature: true }),
  };

  return {
    tick, swing, flash, trigger: (n) => { triggers[n]?.(); return !!triggers[n]; }, STAND_IN, PATROL,
    /** A monster is up and about (the swing prompt shows). */
    get monsterUp() { const c = st.chaser; return !!c && !c.sink && clock() - c.born >= STAND_IN.climb * 0.5; },
    get swingReady() { return clock() - lastSwing >= STAND_IN.swingCooldown; },
    dispose: () => { offs.forEach((o) => o()); clearTimeout(pendingChaser); },
    get state() {
      return { watch: st.watch ? { x: st.watch.x, z: st.watch.z, yaw: st.watch.yaw } : null, chaser: st.chaser ? { x: st.chaser.x, z: st.chaser.z, age: clock() - st.chaser.born, hits: st.chaser.hits,
        stunned: !!st.chaser.knock || clock() < st.chaser.stunUntil, sinking: !!st.chaser.sink, mode: st.chaser.mode,
        unseen: st.chaser.unseen, edgeFor: st.chaser.edgeFor, sees: !st.down && canSee(st.chaser, player.pos), questionMark: qMark.visible } : null,
        down: st.down ? { left: st.down.until - clock() } : null };
    },
    _debug: { st, spawnChaser, goDown, getUp, canSee, inLight },
    safeLight,
  };
}
