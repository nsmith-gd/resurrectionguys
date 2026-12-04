// The Mimic (#101): a monster that looks like a normal body (the same ragdoll) until it wakes up.
// Comes out of the boss's grave when what it holds is 'mimic' (?wheel=mimic until the dig wheel #96 rolls it); the
// result reads "Body?" with a wobble.
//
// Carried:     now and then it twitches: the body jolts and your view jerks. After 10-15 s of carrying it wakes.
// Woken:       it grabs you. Mash Space to throw it down; otherwise after 3 s it bites and you go down (crew:down).
//              Thrown down it lies stunned for 4 s, then gets up and comes for you again (chaser:spawn kind 'mimic').
// The wagon:   dropping it in the wagon before it's dead is a bust: the count doesn't go up, it climbs out and chases.
// The shovel:  two swings (#98: right-click or F, the 'shovel:swing' event) put it down for good, asleep or awake.
//              Then it's a plain body worth +1 at the wagon.
// Co-op hook:  every twitch fires 'mimic:twitch' { pos }: a second player could spot it from outside first person.
// Replication: state is a plain snapshot, like the chaser's.
import * as THREE from 'three';
import { gameEvents } from './events.js';

export const MIMIC = {
  wakeMin: 10, wakeMax: 15, // s of carrying before it wakes
  twitchMin: 1.4, twitchMax: 3.2, // s between twitches while carried
  biteAfter: 3,  // s in its grip before it bites
  mashAdd: 0.15, mashDecay: 0.2,
  stunFor: 4,    // s it lies there after you throw it down (or whack it awake)
  speed: 2.8, catchAt: 0.9,
  climbOut: 1.5, // s to climb down off the wagon after a bust before it can grab you
  whackReach: 2.2, whacksToKill: 2,
};

export function setupMimic({ scene, player, haul, groundHeight, wagon, goDown, isDown = () => false, flash = () => {}, events = gameEvents }) {
  const body = haul.body;
  let now = 0; // own clock: the sum of ticks (so a paused page doesn't wake it)
  const st = { phase: null, carried: 0, wakeAt: 0, nextTwitch: 0, twitches: 0, whacks: 0, meter: 0, gripT: 0, stunUntil: 0, readyAt: 0, x: 0, z: 0, yaw: 0, busts: 0 };
  // ---- awake: a pale hunched post in the body's colours, on the move ----
  const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: 0xc9b48a, flatShading: true });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.1, 0.3), mat); torso.position.y = 0.6; torso.rotation.x = -0.35; torso.castShadow = true; g.add(torso);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.26), mat); head.position.set(0, 1.15, -0.35); g.add(head);
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.2), new THREE.MeshLambertMaterial({ color: 0x5a1010 })); jaw.position.set(0, 1.0, -0.42); g.add(jaw);
  g.visible = false; scene.add(g);
  const centre = () => body.byName.pelvis.rb.translation();
  const pos = () => st.phase === 'chase' || st.phase === 'grab' ? [st.x, 1, st.z] : (({ x, y, z }) => [x, y, z])(centre());

  // ---- "Body?" with a wobble: the stand-in for the wheel's result until #96 ----
  const label = document.createElement('div');
  label.id = 'mimiclabel'; label.textContent = 'Body?';
  label.style.cssText = 'position:fixed;left:50%;top:22%;z-index:9;font:700 34px Georgia,serif;color:#f3e6c8;text-shadow:0 2px 8px #000;pointer-events:none;animation:mimicwobble .45s ease-in-out infinite alternate';
  const css = document.createElement('style');
  css.textContent = '@keyframes mimicwobble { from { transform: translateX(-50%) rotate(-7deg) scale(1) } to { transform: translateX(-50%) rotate(7deg) scale(1.08) } }';
  document.head.append(css); label.hidden = true; document.body.append(label);
  let labelUntil = 0;

  // ---- grip HUD ----
  const hud = document.createElement('div');
  hud.id = 'mimichud';
  hud.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:9;width:300px;font:600 14px system-ui,sans-serif;color:#ffd0c0;text-shadow:0 1px 3px #000;text-align:center;pointer-events:none';
  hud.innerHTML = '<div>It\'s got you! Mash <b>Space</b> to throw it down</div><div style="height:12px;background:#0008;border:1px solid #ffd0c088;margin:4px 0"><div id="mimicmeter" style="height:100%;width:0;background:#ff8a6a"></div></div><div id="mimicbite" style="font-size:12px"></div>';
  hud.hidden = true; document.body.append(hud);
  const meterEl = hud.querySelector('#mimicmeter'), biteEl = hud.querySelector('#mimicbite');

  const rand = (a, b) => a + Math.random() * (b - a);
  function begin() {
    st.phase = 'asleep'; st.carried = 0; st.whacks = 0; st.twitches = 0; st.wakeAt = rand(MIMIC.wakeMin, MIMIC.wakeMax); st.nextTwitch = rand(MIMIC.twitchMin, MIMIC.twitchMax);
    labelUntil = now + 3.5; label.hidden = false;
  }
  function twitch() {
    st.twitches++;
    const s = (Math.random() < 0.5 ? -1 : 1);
    for (const [n, k] of [['torso', 1], ['head', 0.6], ['pelvis', 0.5]]) {
      const rb = body.byName[n]?.rb; if (!rb) continue;
      const m = rb.mass(); rb.applyImpulse({ x: s * 0.6 * m * k, y: 2.2 * m * k, z: (Math.random() - 0.5) * m * k }, true);
    }
    player.yaw += s * 0.07; player.pitch += 0.05; // the view jerks with it
    const c = centre(); events.emit('mimic:twitch', { pos: [c.x, c.y, c.z] });
  }
  function grab(from) { // it wakes and grabs you
    if (haul.isDragging()) haul.drop();
    st.phase = 'grab'; st.meter = 0; st.gripT = 0;
    const c = from || centre(); st.x = c.x ?? c[0]; st.z = c.z ?? c[2];
    hide(true);
    events.emit('chaser:spawn', { id: 'mimic', kind: 'mimic', getPos: pos, standIn: true });
    flash('The body wakes up and grabs you!', 2);
  }
  function hide(awake) { // swap between the ragdoll (lying there) and the awake stand-in
    haul.setBodyVisible(!awake);
    if (awake) { body.reset(new THREE.Vector3(0, -40, 0)); body.lock(); } // parked out of the way while the stand-in walks
    else body.unlock();
    g.visible = awake;
  }
  function lieDown(how) { // thrown down / knocked down: the ragdoll lies where it was, stunned
    const at = new THREE.Vector3(st.x, groundHeight(st.x, st.z) + 0.25, st.z);
    body.reset(at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    hide(false);
    st.phase = 'stunned'; st.stunUntil = now + MIMIC.stunFor;
    events.emit('chaser:gone', { id: 'mimic' });
    if (how) flash(how, 2);
  }
  function climbOut() { // a bust: it was dropped in the wagon before it was dead
    st.busts++;
    const c = centre(); st.x = c.x; st.z = c.z - 1.6; // down off the wagon's tail
    hide(true); st.phase = 'chase'; st.readyAt = now + MIMIC.climbOut;
    events.emit('chaser:spawn', { id: 'mimic', kind: 'mimic', getPos: pos, standIn: true });
    flash('Bust! That was no body: it climbs out of the wagon!', 3);
  }
  function whack({ origin = [player.pos.x, 0, player.pos.z], dir = [-Math.sin(player.yaw), 0, -Math.cos(player.yaw)], reach = MIMIC.whackReach, half = Math.PI / 3 } = {}) {
    if (!st.phase || st.phase === 'dead' || st.phase === 'grab') return false;
    if (haul.isDragging()) return false; // hands full: you can't swing at what you're carrying
    const [x, , z] = pos(), dx = x - origin[0], dz = z - origin[2], d = Math.hypot(dx, dz);
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * dir[0] + dz * dir[2]) / (d || 1))));
    if (d > reach || (d > 0.5 && ang > half)) return false;
    st.whacks++;
    if (st.whacks >= MIMIC.whacksToKill) {
      if (st.phase === 'chase') lieDown();
      st.phase = 'dead'; events.emit('chaser:gone', { id: 'mimic' });
      flash('Thunk! It\'s down for good: just a body now (+1 at the wagon).', 3);
    } else if (st.phase === 'chase') lieDown('Whack! It goes down. Once more!');
    else { flash('Whack! It shrieks and curls up. Once more!', 2.5); twitch(); }
    return true;
  }

  // The wagon checks with us before it counts a body: a live mimic is a bust.
  haul.delivery.canDeliver = () => !st.phase || st.phase === 'dead';
  haul.delivery.onRefuse = () => { if (st.phase === 'asleep' || st.phase === 'stunned') climbOut(); };

  const onKey = (e) => { if (e.code === 'Space' && !e.repeat && st.phase === 'grab') st.meter += MIMIC.mashAdd; };
  addEventListener('keydown', onKey);

  function tick(dt) {
    now += dt;
    label.hidden = now > labelUntil;
    const p = player.pos;
    if (st.phase === 'asleep') {
      if (haul.isDragging()) {
        st.carried += dt;
        if (st.carried >= st.nextTwitch) { twitch(); st.nextTwitch = st.carried + rand(MIMIC.twitchMin, MIMIC.twitchMax); }
        if (st.carried >= st.wakeAt) grab();
      }
    } else if (st.phase === 'stunned') {
      if (now >= st.stunUntil && !isDown()) { const c = centre(); st.x = c.x; st.z = c.z; hide(true); st.phase = 'chase'; st.readyAt = now + 0.6; events.emit('chaser:spawn', { id: 'mimic', kind: 'mimic', getPos: pos, standIn: true }); flash('It gets up again!', 1.5); }
    } else if (st.phase === 'chase') {
      const dx = p.x - st.x, dz = p.z - st.z, d = Math.hypot(dx, dz);
      st.yaw = Math.atan2(-dx, -dz);
      if (now < st.readyAt) { /* still climbing out / finding its feet */ }
      else if (d < MIMIC.catchAt && !isDown()) { st.phase = 'grab'; st.meter = 0; st.gripT = 0; flash('It grabs you!', 1.5); }
      else if (!isDown()) { const s = Math.min(d, MIMIC.speed * dt) / (d || 1); st.x += dx * s; st.z += dz * s; }
    } else if (st.phase === 'grab') {
      // In its grip: face to face, you can't walk away.
      const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
      st.x = p.x + fx * 0.55; st.z = p.z + fz * 0.55; st.yaw = player.yaw + Math.PI;
      player.clingSlow = 0; player.noJump = true;
      st.gripT += dt; st.meter = Math.max(0, st.meter - MIMIC.mashDecay * dt);
      if (st.meter >= 1) { st.x += fx * 0.6; st.z += fz * 0.6; player.clingSlow = 1; player.noJump = false; lieDown('You throw it down!'); }
      else if (st.gripT >= MIMIC.biteAfter) { player.clingSlow = 1; player.noJump = false; lieDown(); goDown(); flash('It bites!', 2); st.stunUntil = now + MIMIC.stunFor; }
    }
    if (st.phase !== 'grab' && player.clingSlow === 0) { player.clingSlow = 1; player.noJump = false; }
    if (g.visible) { g.position.set(st.x, groundHeight(st.x, st.z), st.z); g.rotation.y = st.yaw; jaw.position.y = 1.0 - (st.phase === 'grab' ? Math.abs(Math.sin(now * 12)) * 0.08 : 0); }
    hud.hidden = st.phase !== 'grab';
    if (!hud.hidden) { meterEl.style.width = `${Math.min(100, st.meter * 100).toFixed(0)}%`; biteEl.textContent = `it bites in ${Math.max(0, MIMIC.biteAfter - st.gripT).toFixed(1)} s`; }
  }

  const offs = [
    events.on('lid:open', ({ outcome }) => { if (outcome === 'mimic') begin(); }),
    events.on('shovel:swing', (e) => whack(e)),
  ];
  return {
    tick, MIMIC, whack,
    get state() { return st.phase ? { phase: st.phase, carried: st.carried, wakeAt: st.wakeAt, twitches: st.twitches, whacks: st.whacks, meter: st.meter, busts: st.busts, pos: pos() } : null; },
    _debug: { st, grab, twitch, label },
    dispose() { offs.forEach((o) => o()); removeEventListener('keydown', onKey); label.remove(); hud.remove(); css.remove(); scene.remove(g); },
  };
}
