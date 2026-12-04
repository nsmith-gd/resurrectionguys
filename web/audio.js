// Positional night-audio layer, on with ?audio (see docs/audio/priorities.md).
// Nothing loads until the first click (browsers only start audio from a user gesture).
// Each cue tries its sound file first. If the file isn't in the repo yet (a tier still being sourced), it
// falls back to a crude synthesized stand-in, marked "stand-in" in the on-screen readout.
//
// The churchyard's threat cues moved into plain index.html in #93 (web/game/nightMix.js + web/game/threats.js);
// this layer now only runs in the look-dev night plot. Two scenes (the second kept for reference):
//   ?audio            the look-dev night plot (#50): the open pit knocks from the start, a sound-only watchman
//                     walks a straight line past it, keys 1-3 fire Creature rising / Spotted alarm / Crewmate down.
//   ?audio&restless   the greybox churchyard (#84): the threat cues hang off game events (web/game/events.js),
//                     placed where they happen in the yard:
//     Coffin stirring    rank 4  under the boss's grave, once the dig is past halfway on a creature grave; carry 8 m
//     Creature rising    rank 3  at the boss's grave's coffin when its lid comes off and it holds a creature; 40 m
//     Creature hunting   rank 1  on the chaser, loops, faster within 10 m; carry 30 m
//     Watchman           rank 5  footsteps + lantern creak on him round his patrol route (35 m); the flame's hiss within 15 m
//     Spotted alarm      rank 2  on the watchman when a player enters his lantern cone, + a flat sting for that player
//     Crewmate down      rank 6  body fall + muffled pained breath at the downed body (50 m), one low bell tone flat for everyone
//     Church bell / wagon horse / wind: the night bed (rank 10)
//   Until the gameplay for a cue exists in index.html, sound-only stand-ins fire the same events: a stand-in
//   watchman (grey post with an orange lantern) walks the patrol route and spots you in his cone, a stand-in
//   chaser (green post) trots at you after the lid, and keys 1-4 do pry / spotted / go down / dig past halfway.
// Carry distance = where a cue falls silent. Since #123 the night is a space (web/game/space.js): HRTF panning with the
// inverse distance model, a distance low-pass, and one shared outdoor reverb with more send near the church and walls;
// ?pass=old plays it the cycle-4 way (equal-power, linear roll-off, dry). The HUD line names the pass and the send.
import { gameEvents, graveOutcome } from './game/events.js';
import { SPACE, edgeFade, lowpassHz, sendFor, makeReverb, spacePanner, yardReflectors } from './game/space.js';
const OLD = new URLSearchParams(location.search).get('pass') === 'old';

const FILES = {
  stirring: ['assets/audio/tier1/coffin_stirring.ogg'],
  rising: ['assets/audio/tier1/creature_rising.ogg'],
  hunting: ['assets/audio/tier1/creature_hunting_loop.ogg'],
  footsteps: ['assets/audio/tier2/watchman_footsteps_loop.ogg'],
  hiss: ['assets/audio/tier2/watchman_lantern_hiss.ogg'],
  alarm: ['assets/audio/tier2/spotted_alarm.ogg'],
  rattle: ['assets/audio/tier2/spotted_rattle.ogg'],
  sting: ['assets/audio/tier3/crewmate_down_sting_ui.ogg'],
  thud: ['assets/audio/tier3/crewmate_down_thud.ogg'],
  groan: ['assets/audio/tier3/crewmate_down_groan_loop.ogg'],
  wind: ['assets/audio/tier4/wind_loop.ogg'],
  bell: ['assets/audio/tier4/bell_toll.ogg'],
};
// The wagon horse is a set of quiet one-shots (a hoof shift, harness clinks) played at random (#122: no snorts, no sigh).
const HORSE = ['horse_harness_1', 'horse_harness_2', 'horse_hoof_shift']
  .map((n) => `assets/audio/tier4/${n}.ogg`);
const CARRY = { stirring: 8, rising: 40, hunting: 30, huntFast: 10, footsteps: 35, hiss: 15, alarm: 60, down: 50, bell: 80, horse: 25 };
const RANK = { hunting: 1, alarm: 2, rising: 3, stirring: 4, watch: 5, down: 6, bed: 10 };
const CUE_NAME = { hunting: 'Creature hunting', alarm: 'Spotted alarm', rising: 'Creature rising', stirring: 'Coffin stirring', watch: 'Watchman approaching', down: 'Crewmate down', bed: 'Night bed' };
// Stand-in actors (only until the real chaser / watchman exist in index.html).
const STAND_IN = { chaserSpeed: 3.0, chaserGiveUp: 45, catchAt: 0.9, coneLen: 9, coneHalf: Math.PI / 6, spotCooldown: 10, downFor: 8, watchSpeed: 1.4 };

export function setupAudio({ camera, layout, hudEl, night = true, events = gameEvents, player = null, markers = null }) {
  const { PIT, WAGON, PLOT } = layout;
  const GRAVE = layout.GRAVE || { cx: PIT.cx, cz: PIT.cz, depth: PIT.depth };
  const POS = {
    grave: [GRAVE.cx, -GRAVE.depth + 0.2, GRAVE.cz],          // under the soil at the (boss's grave's) coffin
    tower: night ? [PIT.cx - 6, 9, -PLOT.d / 2 - 9] : [0, 9, -PLOT.d / 2 - 6], // church tower beyond the north wall/fence
    wagon: [WAGON.cx, 1.2, WAGON.cz],
  };
  // Night plot: the watchman's beat is a gravel path crossing north to south between the grave and the wagon
  // (from the spawn view that's left to right), then a pause out of earshot before the next round.
  const PATH = { x: PIT.cx + PIT.hx + 3.2, z0: -42, z1: 42, speed: 1.6, pause: 14 };
  // Churchyard: his patrol route, a loop clockwise from the south-west corner (seen from above): east along
  // the path in front of the gate, north up the east side, west behind the back row, south down the west side.
  const PATROL = layout.PATROL || [[-12, 6], [12, 6], [12, -13], [-12, -13]];

  let ctx = null, started = false, t0 = 0;
  const st = {
    files: {}, night,
    watch: { z: -18, walking: true, until: 0, seg: 0, u: 0, x: PATROL[0][0], wz: PATROL[0][1], yaw: 0, real: null, lastSpot: -99 },
    knocking: null,       // { grave, pos } while a creature grave is past halfway and its lid is still on
    chasers: new Map(),   // id -> { getPos, src, pan, standIn, born }
    downed: new Map(),    // id -> { getPos, pan, src, until? }
    oneShots: [],         // { cue, until, pos? } for the readout's "loudest now"
    dist: { grave: 99, watch: 99, chaser: 99, down: 99 },
  };
  const buses = {};
  const nodes = {};

  function bus(name, parent) { const g = ctx.createGain(); g.connect(parent); buses[name] = g; return g; }
  // The churchyard's stone (#123): the yard's walls and the church round the tower. The reverb send rises near them.
  const REFLECT = yardReflectors({ w: PLOT.w, d: PLOT.d }, { x0: POS.tower[0] - 4, x1: POS.tower[0] + 4, z0: POS.tower[2] - 8, z1: POS.tower[2] + 4 });
  let reverb = null;
  const spaced = new Set(); // new pass: { p, lp, edge, send, carry, until } updated every tick from the listener
  function panner(pos, carry, ref) {
    if (OLD) {
      const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'linear', refDistance: 1, maxDistance: carry, rolloffFactor: 1 });
      setPos(p, pos); return p;
    }
    // HRTF + inverse model -> distance low-pass -> carry fade -> (out, and a send to the reverb)
    const p = spacePanner(ctx, false, ref), lp = ctx.createBiquadFilter(), edge = ctx.createGain(), send = ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 0.5; send.gain.value = 0;
    p.connect(lp).connect(edge); edge.connect(send).connect(reverb.bus);
    p.connect = edge.connect.bind(edge); // whoever connects the panner gets the end of the chain
    const e = { p, lp, edge, send, carry, until: Infinity }; p.__space = e; spaced.add(e);
    setPos(p, pos); return p;
  }
  function setPos(p, [x, y, z]) {
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    p.__pos = [x, y, z];
  }
  function tickSpace(lp3, now) {
    for (const e of spaced) {
      if (now > e.until) { spaced.delete(e); continue; }
      const q = e.p.__pos, d = Math.hypot(lp3.x - q[0], lp3.y - q[1], lp3.z - q[2]);
      e.lp.frequency.setTargetAtTime(lowpassHz(d), now, 0.05);
      e.edge.gain.setTargetAtTime(edgeFade(d, e.carry), now, 0.03);
      e.send.gain.setTargetAtTime(sendFor(q[0], q[2], REFLECT), now, 0.1);
    }
    st.hereSend = sendFor(lp3.x, lp3.z, REFLECT);
  }
  async function load(name) {
    for (const url of FILES[name] || []) {
      try {
        const r = await fetch(url); if (!r.ok) continue;
        const buf = await ctx.decodeAudioData(await r.arrayBuffer());
        st.files[name] = 'file'; return buf;
      } catch { /* try the next name */ }
    }
    st.files[name] = 'stand-in'; return synth[name]?.() ?? null;
  }
  function play(buf, dest, { loop = false, gain = 1, when = 0 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop;
    const g = ctx.createGain(); g.gain.value = gain; s.connect(g).connect(dest); s.start(ctx.currentTime + when); return s;
  }
  // A one-shot at a fixed place (its own panner, so several can overlap in different spots).
  function playAt(buf, pos, carry, dest, opts) {
    const p = panner(pos, carry); p.connect(dest);
    if (p.__space && buf) p.__space.until = ctx.currentTime + buf.duration + 3; // a one-shot's chain is let go after its tail
    return play(buf, p, opts);
  }
  const note = (cue, sec, pos) => st.oneShots.push({ cue, until: ctx.currentTime + sec, pos });

  // ---- crude stand-ins, only used while a tier's files aren't in the repo yet ----
  const sr = () => ctx.sampleRate;
  const mk = (sec, fn) => { const b = ctx.createBuffer(1, Math.floor(sec * sr()), sr()); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = fn(i / sr(), i); return b; };
  const synth = {
    wind: () => { let b = 0, lp = 0; return mk(12, (t) => { b = 0.995 * b + 0.05 * (Math.random() * 2 - 1); const gust = 0.55 + 0.45 * Math.sin(t * 2 * Math.PI / 12) ** 2; lp += 0.08 * (b - lp); return lp * 2.2 * gust; }); },
    bell: () => mk(6, (t) => [[1, 1], [2.0, 0.6], [2.4, 0.5], [3.0, 0.35], [4.2, 0.25], [5.4, 0.15]].reduce((a, [h, g]) => a + g * Math.sin(2 * Math.PI * 196 * h * t) * Math.exp(-t * (0.7 + h * 0.35)), 0) * 0.35),
    horse: () => { let lp = 0; return mk(9, (t) => { const on = (t > 0.4 && t < 1.1) || (t > 5.2 && t < 5.6); const e = on ? Math.sin(Math.PI * ((t > 5 ? (t - 5.2) / 0.4 : (t - 0.4) / 0.7))) : 0; lp += 0.25 * ((Math.random() * 2 - 1) * e - lp); return lp * 1.5; }); },
    stirring: () => mk(4.9, (t) => [0.3, 1.5, 1.72, 3.4].reduce((a, k) => a + (t > k ? Math.sin(2 * Math.PI * 95 * (t - k)) * Math.exp(-(t - k) * 40) : 0), 0) * 0.8),
    rising: () => mk(2.2, (t) => (Math.sin(2 * Math.PI * (90 + 40 * t) * t) * 0.5 + (Math.random() * 2 - 1) * Math.exp(-t * 8) * 0.6) * Math.min(1, t * 20) * Math.max(0, 1 - t / 2.2)),
    hunting: () => mk(2, (t) => { const k = t % 0.5; return (Math.random() * 2 - 1) * Math.exp(-k * 25) * 0.6 + (t % 1 < 0.25 ? Math.sin(2 * Math.PI * 520 * t) * 0.3 : 0); }),
    footsteps: () => mk(4.96, (t) => { const k = t % 0.62; return (Math.random() * 2 - 1) * Math.exp(-k * 18) * 0.7; }),
    hiss: () => mk(4, () => (Math.random() * 2 - 1) * 0.05),
    alarm: () => mk(3.4, (t) => (t < 1.4 || (t > 1.7 && t < 3.2) ? Math.sin(2 * Math.PI * 2100 * t) * 0.5 : 0)),
    rattle: () => mk(1.4, (t) => (Math.random() * 2 - 1) * Math.exp(-(t % 0.05) * 90) * 0.6),
    sting: () => mk(1.8, (t) => Math.sin(2 * Math.PI * 98 * t) * 0.4 * Math.exp(-t * 1.6) * Math.min(1, t * 25)),
    thud: () => mk(0.6, (t) => (Math.sin(2 * Math.PI * 60 * t) + (Math.random() * 2 - 1) * 0.4) * Math.exp(-t * 10) * 0.8),
    groan: () => mk(5, (t) => (t < 2 ? Math.sin(2 * Math.PI * (150 - 30 * t) * t) * 0.3 * Math.sin(Math.PI * t / 2) : 0)),
  };

  // ---- ducking (docs/audio/priorities.md: Ducks / ducked by, and the bed headroom rules) ----
  // Each event pushes some buses down for its length; the deepest active duck on a bus wins.
  const ducks = []; // { until, bus: factor }
  function duck(sec, map) { ducks.push({ until: ctx.currentTime + sec, map }); }
  function applyDucks() {
    const now = ctx.currentTime;
    for (let i = ducks.length - 1; i >= 0; i--) if (ducks[i].until < now) ducks.splice(i, 1);
    const f = { bed: 1, stirring: 1, watch: 1, world: 1, down: 1, hunt: 1 };
    // Bed rule 2: quarter level while a tier 1-2 cue plays (stirring counts only within its 8 m;
    // the watchman counts while he's within his 35 m carry).
    if (st.knocking && st.dist.grave < CARRY.stirring) f.bed = Math.min(f.bed, 0.25);
    if (st.dist.watch < CARRY.footsteps) f.bed = Math.min(f.bed, 0.25);
    // Creature hunting (rank 1), while a chaser is within its 30 m: everything below it to about half, bed to a quarter.
    // Ducked by nothing. The downed groan is never pushed below 0.6, so a downed mate can always be found.
    if (st.dist.chaser < CARRY.hunting) Object.assign(f, { stirring: Math.min(f.stirring, 0.5), watch: Math.min(f.watch, 0.5), world: Math.min(f.world, 0.5), down: Math.min(f.down, 0.6), bed: Math.min(f.bed, 0.25) });
    for (const d of ducks) for (const k in d.map) f[k] = Math.min(f[k], d.map[k]);
    f.down = Math.max(f.down, 0.6);
    // Comes back over about 2 s (time constant 0.6 s), drops in 0.08 s.
    for (const k in f) {
      const g = buses[k].gain, target = f[k];
      g.setTargetAtTime(target, now, target < g.value ? 0.08 : 0.6);
    }
  }

  // ---- cues, driven by game events ----
  let flashText = '', flashUntil = 0;
  function flash(t) { flashText = t; flashUntil = performance.now() + 3000; }
  const watchPos = () => (st.watch.real ? st.watch.real() : night ? [PATH.x, 1.6, st.watch.z] : [st.watch.x, 1.6, st.watch.wz]);

  function startKnocking(grave, pos) { // Coffin stirring (rank 4): the knock-and-cough, repeated with a short gap
    if (st.knocking || !nodes.stirLoop) return;
    const pan = panner(pos, CARRY.stirring); pan.connect(buses.stirring);
    st.knocking = { grave, pos, pan, src: play(nodes.stirLoop, pan, { loop: true, gain: 1 }) };
  }
  function stopKnocking() { if (!st.knocking) return; try { st.knocking.src.stop(); } catch {} st.knocking.pan.disconnect(); st.knocking = null; }

  const h = {
    'dig:progress': ({ grave = 'boss', frac = 0, pos = POS.grave, creature }) => {
      const restless = creature ?? graveOutcome(grave, 'body') === 'creature';
      if (restless && frac >= 0.5 && !st.knocking) { startKnocking(grave, pos); flash(`Coffin stirring (rank 4) under ${grave === 'boss' ? "the boss's grave" : 'the grave'}: the dig is past halfway`); }
    },
    'lid:open': ({ grave = 'boss', outcome = 'body', pos = POS.grave }) => {
      if (st.knocking && st.knocking.grave === grave) stopKnocking();
      if (outcome !== 'creature') { flash(`Lid off: ${outcome} (no creature${grave === 'boss' ? ', add &restless to make the boss\'s grave hold one' : ''})`); return; }
      // Creature rising (rank 3) at the coffin: ducks stirring and ambient by half for its ~2 s; bed to a quarter.
      playAt(nodes.rising, pos, CARRY.rising, buses.world); duck(4.8, { stirring: 0.5, watch: 0.5, bed: 0.25 }); note('rising', 4.8, pos);
      flash(`Creature rising (rank 3) at ${grave === 'boss' ? "the boss's grave" : 'the grave'}`);
      // Stand-in chaser, unless the real one spawns by the time the rising finishes.
      const at = performance.now();
      setTimeout(() => { if (![...st.chasers.values()].some((c) => c.born >= at)) spawnStandInChaser(pos); }, 2400);
    },
    'grave:burst': ({ grave = 'boss', outcome, pos = POS.grave }) => h['lid:open']({ grave, outcome: outcome === 'clinger' ? 'creature' : outcome, pos }), // #108
    'chaser:spawn': ({ id = 'chaser', getPos, standIn = false }) => { // Creature hunting (rank 1), carried by the chaser
      h['chaser:gone']({ id });
      const pan = panner(getPos(), CARRY.hunting); pan.connect(buses.hunt);
      const src = play(nodes.hunting, pan, { loop: true, gain: 1 });
      st.chasers.set(id, { getPos, pan, src, standIn, born: performance.now() });
    },
    'chaser:gone': ({ id = 'chaser' }) => {
      const c = st.chasers.get(id); if (!c) return;
      try { c.src.stop(); } catch {} c.pan.disconnect(); st.chasers.delete(id); if (c.standIn) markers?.set('chaser', null);
    },
    'watchman:spawn': ({ getPos }) => { st.watch.real = getPos; markers?.set('watch', null); },
    'watchman:spotted': ({ local = true, pos }) => { // Spotted alarm (rank 2) on him; a flat sting for the player he saw
      const at = pos || watchPos();
      playAt(nodes.alarm, at, CARRY.alarm, buses.world); note('alarm', 3.5, at);
      if (local) play(nodes.rattle, buses.ui, { gain: 0.45 });
      duck(5, { stirring: 0.5, watch: 0.5, world: 0.5, down: 0.6, bed: 0.25 });
      flash(`Spotted alarm (rank 2) on the watchman${local ? ' + your sting: he saw you' : ''}`);
    },
    'crew:down': ({ id = 'me', getPos, local = true, standInFor }) => { // Crewmate down (rank 6)
      h['crew:up']({ id });
      const p0 = getPos();
      playAt(nodes.thud, p0, CARRY.down, buses.down);
      const pan = panner(p0, CARRY.down); pan.connect(buses.down);
      const src = play(nodes.groan, pan, { loop: true, gain: 0.8, when: 0.5 });
      play(nodes.sting, buses.ui, { gain: 0.9 }); duck(1.3, { bed: 0.5 });
      st.downed.set(id, { getPos, pan, src });
      if (standInFor) setTimeout(() => h['crew:up']({ id }), standInFor * 1000);
      flash(`Crewmate down (rank 6): ${local ? 'you are' : 'a mate is'} down. Body fall and pained breath at the body, low bell for everyone`);
    },
    'crew:up': ({ id = 'me' }) => { const d = st.downed.get(id); if (!d) return; try { d.src.stop(); } catch {} d.pan.disconnect(); st.downed.delete(id); },
  };
  const offs = Object.entries(h).map(([name, fn]) => events.on(name, (d) => { if (ctx && nodes.stirLoop) fn(d); }));

  // ---- stand-in actors (sound only, plus a marker post in the yard) ----
  const me = () => { const p = player?.pos || camera.position; return [p.x, 0, p.z]; };
  function spawnStandInChaser(from) {
    const pos = [from[0], 0, from[2]];
    const c = { pos, standIn: true };
    st.standInChaser = c;
    events.emit('chaser:spawn', { id: 'stand-in', getPos: () => [c.pos[0], 0.8, c.pos[2]], standIn: true });
    st.chasers.get('stand-in').born = 0; // a stand-in doesn't count as the real chaser
    c.since = ctx.currentTime;
  }
  function tickStandIns(dt, now) {
    const c = st.standInChaser;
    if (c && st.chasers.has('stand-in')) {
      const [px, , pz] = me(), dx = px - c.pos[0], dz = pz - c.pos[2], d = Math.hypot(dx, dz);
      if (d < STAND_IN.catchAt) { // caught: you go down, and it sinks back into the soil
        st.standInChaser = null; events.emit('chaser:gone', { id: 'stand-in' });
        const at = me(); events.emit('crew:down', { id: 'me', local: true, getPos: () => [at[0], 0.3, at[2]], standInFor: STAND_IN.downFor });
      } else if (now - c.since > STAND_IN.chaserGiveUp) { st.standInChaser = null; events.emit('chaser:gone', { id: 'stand-in' }); }
      else { const s = Math.min(d, STAND_IN.chaserSpeed * dt) / d; c.pos[0] += dx * s; c.pos[2] += dz * s; markers?.set('chaser', c.pos, Math.atan2(-dx, -dz)); }
    }
    // Stand-in watchman (churchyard only): walks the patrol route; stepping into his 9 m cone fires Spotted.
    const w = st.watch;
    if (!night && !w.real) {
      let move = STAND_IN.watchSpeed * dt;
      while (move > 0) {
        const a = PATROL[w.seg], b = PATROL[(w.seg + 1) % PATROL.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const step = Math.min(move, (1 - w.u) * len); w.u += step / len; move -= step;
        w.x = a[0] + (b[0] - a[0]) * w.u; w.wz = a[1] + (b[1] - a[1]) * w.u; w.yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
        if (w.u >= 1 - 1e-6) { w.seg = (w.seg + 1) % PATROL.length; w.u = 0; }
      }
      markers?.set('watch', [w.x, 0, w.wz], w.yaw);
      const [px, , pz] = me(), dx = px - w.x, dz = pz - w.wz, d = Math.hypot(dx, dz);
      const fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw), ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1))));
      if (d < STAND_IN.coneLen && ang < STAND_IN.coneHalf && now - w.lastSpot > STAND_IN.spotCooldown) {
        w.lastSpot = now; events.emit('watchman:spotted', { local: true, pos: [w.x, 1.6, w.wz] });
      }
    }
  }

  // ---- keys: stand-ins for gameplay that isn't in index.html yet ----
  const triggers = {
    1: () => events.emit('lid:open', { grave: 'boss', outcome: night ? 'creature' : graveOutcome('boss', 'body'), pos: POS.grave }), // pry the lid
    2: () => events.emit('watchman:spotted', { local: true }),
    3: () => { const at = me(); events.emit('crew:down', { id: 'me', local: true, getPos: () => [at[0], 0.3, at[2]], standInFor: STAND_IN.downFor }); },
    4: () => { if (night) return false; events.emit('dig:progress', { grave: 'boss', frac: 0.6, pos: POS.grave }); },
  };

  async function start() {
    if (started) return; started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination); buses.master = master;
    if (!OLD) reverb = makeReverb(ctx, master);
    for (const b of ['bed', 'stirring', 'watch', 'world', 'down', 'hunt', 'ui']) bus(b, master);
    const names = Object.keys(FILES);
    const bufs = await Promise.all(names.map(load));
    names.forEach((n, i) => { nodes[n] = bufs[i]; });
    const horse = (await Promise.all(HORSE.map(async (url) => {
      try { const r = await fetch(url); return r.ok ? await ctx.decodeAudioData(await r.arrayBuffer()) : null; } catch { return null; }
    }))).filter(Boolean);
    st.files.horse = horse.length ? 'file' : 'stand-in';
    nodes.horseSet = horse.length ? horse : [synth.horse()];
    st.nextHorse = ctx.currentTime + 2;
    t0 = ctx.currentTime;

    // Wind bed: everywhere, not positional.
    play(nodes.wind, buses.bed, { loop: true, gain: 0.35 });
    // Coffin stirring loop: the 4.9 s knock-and-cough plus a short gap.
    const stirLen = nodes.stirring.duration + 1.8;
    nodes.stirLoop = ctx.createBuffer(1, Math.floor(stirLen * ctx.sampleRate), ctx.sampleRate);
    nodes.stirLoop.getChannelData(0).set(nodes.stirring.getChannelData(0));
    // Night plot: the open pit is restless from the start (#50).
    if (night) startKnocking('boss', POS.grave);
    // Horse at the wagon (part of the bed: ducked with it, never silenced).
    nodes.horsePan = panner(POS.wagon, CARRY.horse); nodes.horsePan.connect(buses.bed);
    // Bell from the tower every 60 s (first toll shortly after starting), part of the bed.
    nodes.bellPan = panner(POS.tower, CARRY.bell); nodes.bellPan.connect(buses.bed);
    st.nextBell = ctx.currentTime + 4;
    // Watchman: footsteps+lantern loop and the lantern's flame hiss (heard within 15 m) move together with him.
    const wp = watchPos();
    nodes.watchPan = panner([wp[0], 0.3, wp[2]], CARRY.footsteps); nodes.watchPan.connect(buses.watch);
    nodes.humPan = panner(wp, CARRY.hiss); nodes.humPan.connect(buses.watch);
    nodes.watchPan2 = panner(wp, CARRY.alarm); nodes.watchPan2.connect(buses.world);
    nodes.stepsGain = ctx.createGain(); nodes.stepsGain.connect(nodes.watchPan);
    play(nodes.footsteps, nodes.stepsGain, { loop: true, gain: 1 });
    play(nodes.hiss, nodes.humPan, { loop: true, gain: 0.9 });
  }

  let lastT = 0;
  function tick() {
    if (!ctx || !nodes.watchPan) return;
    const now = ctx.currentTime, dt = Math.min(0.1, now - (lastT || now)); lastT = now;
    // Listener = the gameplay camera.
    const L = ctx.listener, p = camera.position, f = camera.getWorldDirection(new camera.position.constructor()), u = camera.up;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    if (!OLD) tickSpace(p, now);
    tickStandIns(dt, now);
    const w = st.watch;
    if (night && !w.real) { // night plot: walks north->south, pauses out of earshot, then starts again from the north
      if (w.walking) {
        w.z += PATH.speed * dt;
        if (w.z > PATH.z1) { w.walking = false; w.until = now + PATH.pause; w.z = PATH.z0; nodes.stepsGain.gain.setTargetAtTime(0, now, 0.05); }
      } else if (now > w.until) { w.walking = true; nodes.stepsGain.gain.setTargetAtTime(1, now, 0.05); }
    }
    const wp = watchPos();
    for (const n of [nodes.watchPan, nodes.humPan, nodes.watchPan2]) setPos(n, [wp[0], n === nodes.watchPan ? 0.3 : 1.6, wp[2]]);
    // Chasers: the hunting loop follows each one and speeds up within 10 m of the listener.
    let nearest = 99;
    for (const c of st.chasers.values()) {
      const cp = c.getPos(); setPos(c.pan, cp);
      const d = Math.hypot(p.x - cp[0], p.z - cp[2]); nearest = Math.min(nearest, d);
      c.src.playbackRate.setTargetAtTime(d < CARRY.huntFast ? 1 + 0.5 * (1 - d / CARRY.huntFast) : 1, now, 0.2);
    }
    st.dist.chaser = nearest;
    let nearDown = 99;
    for (const d of st.downed.values()) { const dp = d.getPos(); setPos(d.pan, dp); nearDown = Math.min(nearDown, Math.hypot(p.x - dp[0], p.z - dp[2])); }
    st.dist.down = nearDown;
    // Horse: a random hoof shift / harness clink every 4-9 s.
    if (now > st.nextHorse) { const set = nodes.horseSet; play(set[Math.floor(Math.random() * set.length)], nodes.horsePan, { gain: 0.8 }); st.nextHorse = now + 4 + Math.random() * 5; }
    // Bell.
    if (now > st.nextBell) { play(nodes.bell, nodes.bellPan, { gain: 1 }); st.nextBell += 60; }
    // Distances for the bed rules and the readout.
    const kp = st.knocking ? st.knocking.pos : POS.grave;
    st.dist.grave = Math.hypot(p.x - kp[0], p.y - kp[1], p.z - kp[2]);
    st.dist.watch = (night ? w.walking : true) ? Math.hypot(p.x - wp[0], p.z - wp[2]) : 99;
    applyDucks();
    // Loudest now: the highest-ranked cue that is playing and within earshot.
    st.oneShots = st.oneShots.filter((o) => o.until > now);
    const live = [];
    if (st.dist.chaser < CARRY.hunting) live.push('hunting');
    for (const o of st.oneShots) if (!o.pos || Math.hypot(p.x - o.pos[0], p.z - o.pos[2]) < CARRY[o.cue]) live.push(o.cue);
    if (st.knocking && st.dist.grave < CARRY.stirring) live.push('stirring');
    if (st.dist.watch < CARRY.footsteps) live.push('watch');
    if (st.downed.size) live.push('down');
    live.push('bed');
    st.winning = live.sort((a, b) => RANK[a] - RANK[b])[0];
    if (hudEl) {
      const stand = Object.entries(st.files).filter(([, v]) => v === 'stand-in').map(([k]) => k);
      const side = (x, z, d) => { const rx = -f.z, rz = f.x, s = (x - p.x) * rx + (z - p.z) * rz; return `${d.toFixed(0)} m ${Math.abs(s) < 2 ? 'ahead' : s > 0 ? 'right' : 'left'}`; };
      const watchTxt = st.dist.watch > CARRY.footsteps ? 'out of earshot' : side(wp[0], wp[2], st.dist.watch) + (st.dist.watch < CARRY.hiss ? ', lantern hiss' : '');
      const knockTxt = !st.knocking ? 'silent' : st.dist.grave < CARRY.stirring ? st.dist.grave.toFixed(1) + ' m' : 'out of range (8 m)';
      const chaseTxt = !st.chasers.size ? '' : ` · creature ${nearest < CARRY.hunting ? nearest.toFixed(0) + ' m' + (nearest < CARRY.huntFast ? ', faster' : '') : 'out of earshot'}`;
      const downTxt = !st.downed.size ? '' : ` · man down ${nearDown.toFixed(0)} m`;
      const keysTxt = night ? 'keys 1 rising, 2 alarm, 3 down' : 'keys 4 dig past halfway, 1 pry the lid, 2 spotted, 3 go down';
      const passTxt = OLD ? 'pass old (?pass=old: flat, dry)' : `pass new (HRTF, inverse, low-pass, reverb${reverb?.failed ? ' failed: dry' : ''}) · reverb send here ${((st.hereSend || 0) * 100).toFixed(0)}%`;
      hudEl.textContent = `Audio on · ${passTxt} · loudest now: ${CUE_NAME[st.winning]} (rank ${RANK[st.winning]}) · knocking ${knockTxt}${chaseTxt} · watchman ${watchTxt}${downTxt} · bell in ${Math.max(0, st.nextBell - now).toFixed(0)} s · ${keysTxt}` +
        (stand.length ? ` · stand-in sounds: ${stand.join(', ')}` : '') + (performance.now() < flashUntil ? ` · ▶ ${flashText}` : '');
    }
  }

  return {
    start, tick, events, POS, PATH, PATROL, STAND_IN,
    trigger: (n) => (started && ctx && triggers[n] ? triggers[n]() !== false : false),
    dispose: () => offs.forEach((o) => o()),
    get state() { return { ...st, ctx: !!ctx }; }, _debug: { buses, nodes, get ctx() { return ctx; } },
  };
}
