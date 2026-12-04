// Every sound of the churchyard night in index.html (#83, threats merged in #93), on by default; it starts on the first
// click. One mix: each ranked cue from docs/audio/priorities.md, placed where it happens, one bed, one ducking rule set.
//   Creature hunting   rank 1  on the chaser, loops, faster within 10 m; carry 30 m
//   Spotted alarm      rank 2  on the watchman when you step into his lantern cone, + a flat rattle-sting for you; 60 m
//   Creature rising    rank 3  at the boss's grave's coffin when its lid comes off on a restless grave; 40 m
//   Coffin stirring    rank 4  knocking under the boss's grave once the dig is past halfway on a restless grave; 8 m
//   Watchman           rank 5  heavy boots + lantern creak on him round his patrol (35 m), the flame's hiss within 15 m
//   Crewmate down      rank 6  body fall + a muffled pained breath looping at the downed body, one low bell tone flat for everyone; 50 m
//   Lid crack          rank 7  the pry squeal while E is held at the coffin, then the heavy thunk and dust as the lid comes off; 30 m
//   Dig noise          rank 8  a shovel sound on every timed stroke (#67) plus breathing while you dig the marked grave; 20 m.
//                              The breathing runs on for a few seconds after you stop: you're still out of breath
//   Night bed          rank 10 wind and owls everywhere, the bell from the church tower (80 m), the horse at the wagon (25 m),
//                              the lychgate creaking at the gate in the late phase (40 m). Under it, the rising night (#122):
//                              the phase loop, everywhere, ducked with the bed (it must never cover a dig). The phase moves on
//                              one step every N graves opened (lid:open; N = MIX.phaseEvery, ?phaseEvery=N), shown in the readout
//   Per phase (#122):  early: sparse crickets, a distant owl now and then; mid: one cricket thinning out, the wind up in the
//                      yews; late: no crickets, wind, a far-off dog, the lychgate creak; dawn: first birds far off and a far,
//                      in-tune cockerel, loud enough to read as the threat it is. The horse only shifts a hoof and clinks.
// The threat cues hang off game events (web/game/events.js), fired by the gameplay or its stand-in actors
// (web/game/threats.js): dig:progress, lid:open, chaser:spawn/gone, watchman:spawn/spotted, crew:down/up.
// The churchyard is a space (#123, web/game/space.js): each placed cue pans in 3D (HRTF) with the inverse distance model,
// a low-pass closes with distance, and everything sends to one outdoor reverb, more near the church and the walls.
// ?pass=old plays the cycle-4 way instead (equal-power panning, the old roll-off, dry); the readout names the pass.
// Each cue fades to silence at its carry distance. Ducking is the audio gym's rule set (gyms/audio.html): the lowest
// rank in earshot wins, the runner-up is pushed down to -3 dB, the rest to -6 dB (never cut; the downed groan never
// below 0.6 so a downed mate can always be found); the night bed drops to 1/4 under tiers 1-2, 1/2 under tier 3.
// Ducks drop in 0.08 s and come back over about 2 s.
// A readout (key M / the Audio debug button) lists every cue playing, its rank, distance and live level, with the
// winner highlighted. If a file fails to load, its cue plays a synthesized stand-in (web/game/standIns.js) marked
// "stand-in", never silence (#92); status() is the always-on audio line: running and how many files loaded.
import { standIn } from './standIns.js';
import { gameEvents } from './events.js';
import { SPACE, edgeFade, spaceGain, lowpassHz, sendFor, makeReverb, spacePanner } from './space.js';

const A = 'assets/audio/';
export const CUES = [
  { id: 'hunting', r: 1, name: 'Creature hunting', carry: 30, where: 'on the creature' },
  { id: 'alarm', r: 2, name: 'Spotted alarm', carry: 60, ref: 4, where: 'on the watchman' },
  { id: 'rising', r: 3, name: 'Creature rising', carry: 40, where: "the boss's grave's coffin" },
  { id: 'stirring', r: 4, name: 'Coffin stirring', carry: 8, where: "under the boss's grave" },
  { id: 'watch', r: 5, name: 'Watchman: footsteps + lantern', carry: 35, where: 'on the watchman, round his patrol' },
  { id: 'down', r: 6, name: 'Crewmate down', carry: 50, where: 'at the downed body' },
  { id: 'lid', r: 7, name: 'Lid crack', carry: 30, where: 'the coffin in the marked grave' },
  { id: 'dig', r: 8, name: 'Dig noise', carry: 20, where: 'the marked grave' },
  { id: 'bed', r: 10, name: 'Night bed: wind + owls + the rising night', carry: Infinity, where: 'everywhere' },
  { id: 'bell', r: 10, name: 'Night bed: church bell', carry: 80, ref: 12, where: 'the church tower, north beyond the fence' },
  { id: 'horse', r: 10, name: 'Night bed: wagon horse', carry: 25, where: 'the wagon in the gate' },
  { id: 'gate', r: 10, name: 'Night bed: lychgate creak', carry: 40, where: 'the gate' },
];
/** The rising night (#122), in order. The phase moves on one step every MIX.phaseEvery graves opened. */
export const PHASES = ['early', 'mid', 'late', 'dawn'];
/** Per phase: the wind's level, whether the owls call, the lychgate's creak gap (s) or null. */
export const PHASE_MIX = {
  early: { wind: 0.35, owls: true, creak: null },
  mid: { wind: 1.0, owls: false, creak: null },
  late: { wind: 1.6, owls: false, creak: [18, 35] },
  dawn: { wind: 0.7, owls: false, creak: null },
};
export const phaseOf = (opened, every) => PHASES[Math.min(PHASES.length - 1, Math.floor(opened / Math.max(1, every)))];
const TIER = { 1: 1, 2: 2, 3: 1, 4: 1, 5: 2, 6: 3, 7: 3, 8: 3, 9: 3, 10: 4 };
const FILES = {
  strokes: ['tier3/dig_stroke_1.ogg', 'tier3/dig_stroke_2.ogg', 'tier3/dig_stroke_3.ogg'],
  breath: ['tier3/dig_breathing_loop.ogg'],
  squeal: ['tier3/lid_pry_squeal.ogg'],
  thunk: ['tier3/lid_crack_thunk.ogg'],
  wind: ['tier4/wind_loop.ogg'],
  owls: ['tier4/owl_hoot_1.ogg', 'tier4/owl_hoot_2.ogg', 'tier4/owl_hoot_3.ogg', 'tier4/owl_hoot_4.ogg'],
  bell: ['tier4/bell_toll.ogg'],
  horse: ['tier4/horse_hoof_shift.ogg', 'tier4/horse_harness_1.ogg', 'tier4/horse_harness_2.ogg'],
  creak: ['tier4/lychgate_creak.ogg'],
  early: ['tier3/night_early_loop.ogg'], mid: ['tier3/night_mid_loop.ogg'], late: ['tier3/night_late_loop.ogg'], dawn: ['tier3/night_dawn_loop.ogg'],
};
const THREAT_FILES = {
  stirring: ['tier1/coffin_stirring.ogg'],
  rising: ['tier1/creature_rising.ogg'],
  hunting: ['tier1/creature_hunting_loop.ogg'],
  footsteps: ['tier2/watchman_footsteps_loop.ogg'],
  hiss: ['tier2/watchman_lantern_hiss.ogg'],
  alarm: ['tier2/spotted_alarm.ogg'],
  rattle: ['tier2/spotted_rattle.ogg'],
  sting: ['tier3/crewmate_down_sting_ui.ogg'],
  thud: ['tier3/crewmate_down_thud.ogg'],
  groan: ['tier3/crewmate_down_groan_loop.ogg'],
};
// Which file groups each cue plays (to mark a cue "stand-in" when one of its groups fell back).
const GROUPS = { dig: ['strokes', 'breath'], lid: ['squeal', 'thunk'], bed: ['wind', 'owls', ...PHASES], bell: ['bell'], horse: ['horse'], gate: ['creak'],
  hunting: ['hunting'], alarm: ['alarm', 'rattle'], rising: ['rising'], stirring: ['stirring'], watch: ['footsteps', 'hiss'], down: ['thud', 'groan', 'sting'] };
const count = (f) => Object.values(f).reduce((n, a) => n + a.length, 0);
/** Files the default Play page loads (with the threats) and without them. */
export const FILE_COUNT = count(FILES) + count(THREAT_FILES);
const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
export const MIX = { stroke: 1.3, breathTail: 5, breathFull: 20, owlGap: [25, 60], bellEvery: 60, horseGap: [8, 16],
  phaseEvery: Math.max(1, parseInt(qs.get('phaseEvery'), 10) || 1), phaseFade: 6,
  stirGap: 1.8, hissCarry: 15, huntFast: 10, groanFloor: 0.6 };

const passQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('pass') : null;
/** 'new' (the space, #123) or 'old' (?pass=old: the cycle-4 mix, flat and dry). */
export const PASS = passQ === 'old' ? 'old' : 'new';
/** The old roll-off (cycle 4): full at 1 m, silent at the carry distance. */
export const distGainOld = (d, carry) => {
  if (carry === Infinity) return 1;
  const x = Math.max(0, Math.min(1, (d - 1) / (carry - 1)));
  return (1 - x) * (1 - x);
};
/** What you hear of a cue d metres away, before ducking: new pass the inverse model and the carry fade, old the old curve. */
export const distGain = (d, carry, ref) => (PASS === 'old' ? distGainOld(d, carry) : spaceGain(d, carry, ref));
/** The gym's duck factors for a set of audible ranks. Returns { f: rank -> factor for non-bed, bed, winner, runner }. */
export function duckFor(ranks) {
  const rs = [...new Set(ranks)].sort((a, b) => a - b);
  const winner = rs[0] ?? null, runner = rs[1] ?? null;
  let bed = 1;
  if (rs.some((r) => TIER[r] <= 2)) bed = 0.25;
  else if (rs.some((r) => TIER[r] === 3 && r !== 9)) bed = 0.5;
  const of = (r) => (r === 10 ? bed : r === winner ? 1 : r === runner ? 0.71 : 0.5);
  return { of, winner, runner, bed };
}

/**
 * @param camera listener (three camera)
 * @param pos { grave:[x,y,z], coffin:[x,y,z], tower:[x,y,z], wagon:[x,y,z] }
 * @param game () => { digging, strokes, auto, prying, lid (0..1), lidOn }
 * @param panel the readout element
 * @param bed false to leave the night bed to another layer
 * @param threats true: the threat cues too (creature, watchman, man down), driven by `events`
 */
export function setupNightMix({ camera, pos, game, panel, bed = true, threats = true, events = gameEvents, reflectors = [] }) {
  let ctx = null, started = false, master = null, reverb = null;
  const OLD = PASS === 'old';
  const buf = {};
  const ch = {};
  const st = { opened: 0, phase: 'early', nextCreak: Infinity, digT: 0, digStop: -99, wasDigging: false, wasPrying: false, lidOn: true, nextStroke: 0, nextOwl: 0, nextBell: 0, nextHorse: 0, popUntil: 0, shown: false, winner: null, runner: null,
    knocking: false, watch: null, chaser: null, downed: new Map() };
  const want = { ...FILES, ...(threats ? THREAT_FILES : {}) };
  const total = count(want);

  const files = { ok: [], failed: [] }; // file paths as they finish loading
  const standIns = new Set();             // groups playing a stand-in
  async function load(path) {
    try {
      const r = await fetch(A + path);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const b = await ctx.decodeAudioData(await r.arrayBuffer());
      files.ok.push(path); return b;
    } catch (e) { files.failed.push(path); console.warn(`[audio] ${path} failed to load (${e.message || e}): playing a stand-in`); return null; }
  }
  function setPos(p, [x, y, z]) { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }
  // at: a fixed [x,y,z], a function returning the cue's current place (or null when nobody is there), or null (everywhere).
  function channel(c, at) {
    // sources -> [panner] -> distance gain -> duck gain -> analyser -> master;  flat sources (stings) -> duck gain
    // new pass: sources -> [HRTF panner, inverse model] -> distance low-pass -> carry fade (dist) -> duck -> ...; dist -> send -> reverb
    const dist = ctx.createGain(), duck = ctx.createGain(), an = ctx.createAnalyser(), flat = ctx.createGain();
    an.fftSize = 512; dist.connect(duck).connect(an).connect(master); flat.connect(duck);
    const follow = typeof at === 'function' ? at : null;
    let lp = null, send = null;
    if (!OLD) {
      lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = SPACE.lpNear; lp.connect(dist);
      send = ctx.createGain(); send.gain.value = 0; dist.connect(send).connect(reverb.bus);
    }
    let input = lp || dist, pan = null;
    if (at) { // old pass: panning only (the roll-off is ours, in dist); new pass: the panner's inverse model rolls off too
      pan = spacePanner(ctx, OLD, c.ref);
      setPos(pan, follow ? (follow() || [0, -99, 0]) : at); pan.connect(input); input = pan;
    }
    ch[c.id] = { ...c, at: follow ? follow() : at, follow, input, pan, lp, send, sendAmt: 0, dist, duck, flat, an, busy: 0, loops: 0, d: 0, data: new Float32Array(an.fftSize) };
  }
  function play(id, b, { loop = false, gain = 1, rate = 1, flat = false } = {}) {
    if (!b) return null;
    const c = ch[id], s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b; s.loop = loop; s.playbackRate.value = rate; g.gain.value = gain;
    s.connect(g).connect(flat ? c.flat : c.input); s.start();
    if (loop) c.loops++; else c.busy = Math.max(c.busy, ctx.currentTime + b.duration / rate);
    if (flat && !loop) c.flatUntil = Math.max(c.flatUntil || 0, ctx.currentTime + b.duration / rate);
    let ended = false;
    s.onended = () => { if (loop && !ended) c.loops--; ended = true; };
    return { s, g, stop(fade = 0.05) { if (ended) return; g.gain.setTargetAtTime(0, ctx.currentTime, fade); s.stop(ctx.currentTime + fade * 6); } };
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = ([a, b]) => a + Math.random() * (b - a);

  async function start() {
    if (ctx && ctx.state === 'suspended') ctx.resume(); // every click retries a context the browser held back
    if (started) return; started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    if (!OLD) reverb = makeReverb(ctx, master);
    const C = Object.fromEntries(CUES.map((c) => [c.id, c]));
    channel(C.lid, pos.coffin); channel(C.dig, pos.grave);
    if (bed) { channel(C.bed, null); channel(C.bell, pos.tower); channel(C.horse, pos.wagon); channel(C.gate, pos.gate || pos.wagon); }
    if (threats) {
      channel(C.hunting, () => st.chaser?.getPos() ?? null);
      channel(C.alarm, () => st.watch?.getPos() ?? null);
      channel(C.rising, pos.coffin);
      channel(C.stirring, pos.coffin);
      channel(C.watch, () => st.watch?.getPos() ?? null);
      channel(C.down, () => { let best = null, bd = Infinity; const p = camera.position; for (const d of st.downed.values()) { const q = d.getPos(), k = Math.hypot(p.x - q[0], p.z - q[2]); if (k < bd) { bd = k; best = q; } } return best; });
    }
    const names = Object.keys(want);
    const all = await Promise.all(names.map((n) => Promise.all(want[n].map(load))));
    names.forEach((n, i) => {
      buf[n] = all[i].filter(Boolean);
      if (all[i].some((b) => !b)) { // a file failed: a stand-in takes its place in the set, never silence
        standIns.add(n);
        const s = standIn(ctx, n);
        if (s) buf[n].push(s);
      }
    });
    if (threats && buf.stirring[0]) { // the 4.9 s knock-and-cough plus a short gap, as one loop
      const k = buf.stirring[0], len = k.duration + MIX.stirGap;
      buf.stirLoop = ctx.createBuffer(1, Math.floor(len * ctx.sampleRate), ctx.sampleRate);
      buf.stirLoop.getChannelData(0).set(k.getChannelData(0));
    }
    st.ready = true;
    const now = ctx.currentTime;
    if (bed) {
      ch.bed.wind = play('bed', buf.wind[0], { loop: true, gain: PHASE_MIX[st.phase].wind });
      ch.bed.layers = Object.fromEntries(PHASES.map((k) => [k, play('bed', buf[k][0], { loop: true, gain: k === st.phase ? 1 : 0 })]));
      st.nextOwl = now + 3 + Math.random() * 5; st.nextBell = now + 4; st.nextHorse = now + 1.5;
      setPhase(st.phase, true);
    }
    if (threats) {
      if (st.watch && !st.watch.steps) st.watch.steps = play('watch', buf.footsteps[0], { loop: true, gain: 1 });
      if (st.watch && !st.watch.hiss) st.watch.hiss = play('watch', buf.hiss[0], { loop: true, gain: 0 });
      if (st.chaser && !st.chaser.loop) st.chaser.loop = play('hunting', buf.hunting[0], { loop: true, gain: 1 });
      for (const d of st.downed.values()) if (!d.loop) d.loop = play('down', buf.groan[0], { loop: true, gain: 0.8 });
      if (st.pendingSpot && performance.now() - st.pendingSpot.at < 4000) handlers['watchman:spotted']({ local: st.pendingSpot.local });
      st.pendingSpot = null;
    }
  }

  // ---- the threat cues, off game events (they may fire before the first click: the state is kept, sound follows) ----
  const live = () => ctx && st.ready;
  function stopKnocking() { if (!st.knocking) return; st.knocking.stop?.(0.05); st.knocking = false; }
  const handlers = !threats ? {} : {
    'dig:progress': ({ frac = 0, creature = false }) => {
      if (frac < 0.5 || !creature) { stopKnocking(); return; }
      if (!st.knocking && live() && st.lidOn) st.knocking = play('stirring', buf.stirLoop || buf.stirring[0], { loop: true, gain: 1 }) || false;
    },
    'lid:open': ({ outcome = 'body' }) => {
      stopKnocking();
      if (outcome === 'creature' && live()) play('rising', buf.rising[0], { gain: 1 });
    },
    'grave:burst': ({ outcome }) => handlers['lid:open']({ outcome }), // a creature bursts out at the wheel's stop (#108)
    'chaser:spawn': ({ getPos }) => {
      handlers['chaser:gone']();
      st.chaser = { getPos, loop: live() ? play('hunting', buf.hunting[0], { loop: true, gain: 1 }) : null };
    },
    'chaser:gone': () => { st.chaser?.loop?.stop(0.1); st.chaser = null; },
    'watchman:spawn': ({ getPos }) => {
      st.watch?.steps?.stop(0.1); st.watch?.hiss?.stop(0.1);
      st.watch = { getPos, steps: live() ? play('watch', buf.footsteps[0], { loop: true, gain: 1 }) : null,
        hiss: live() ? play('watch', buf.hiss[0], { loop: true, gain: 0 }) : null };
    },
    'watchman:spotted': ({ local = true }) => {
      if (!live()) { if (ctx) st.pendingSpot = { local, at: performance.now() }; return; } // still loading: play it once ready
      play('alarm', buf.alarm[0], { gain: 1 });
      if (local) play('alarm', buf.rattle[0], { gain: 0.45, flat: true });
    },
    'crew:down': ({ id = 'me', getPos }) => {
      handlers['crew:up']({ id });
      const d = { getPos, loop: null };
      st.downed.set(id, d);
      if (!live()) return;
      ch.down.at = getPos(); setPos(ch.down.pan, ch.down.at);
      play('down', buf.thud[0], { gain: 1 });
      play('down', buf.sting[0], { gain: 0.9, flat: true });
      setTimeout(() => { if (st.downed.get(id) === d && !d.loop) d.loop = play('down', buf.groan[0], { loop: true, gain: 0.8 }); }, 500);
    },
    'crew:up': ({ id = 'me' }) => { const d = st.downed.get(id); if (!d) return; d.loop?.stop(0.2); d.loop = 'gone'; st.downed.delete(id); },
  };
  const offs = Object.entries(handlers).map(([n, fn]) => events.on(n, fn));
  // ---- the rising night (#122): one phase step every MIX.phaseEvery graves opened ----
  function setPhase(k, now = false) {
    st.phase = k;
    if (!live() || !bed) return;
    const t = ctx.currentTime, f = now ? 0.05 : MIX.phaseFade / 3; // setTargetAtTime: ~3 time constants to arrive
    for (const [n, l] of Object.entries(ch.bed.layers || {})) l?.g.gain.setTargetAtTime(n === k ? 1 : 0, t, f);
    ch.bed.wind?.g.gain.setTargetAtTime(PHASE_MIX[k].wind, t, f);
    const cg = PHASE_MIX[k].creak; st.nextCreak = cg ? t + (now ? 4 : rnd(cg) / 3) : Infinity;
  }
  function graveOpened() {
    st.opened++;
    const k = phaseOf(st.opened, MIX.phaseEvery);
    if (k !== st.phase) setPhase(k);
  }
  if (bed) offs.push(events.on('lid:open', graveOpened));

  function startBreath() {
    if (ch.dig.breath || !buf.breath[0]) return;
    ch.dig.breath = play('dig', buf.breath[0], { loop: true, gain: 0.4 });
  }
  function stopBreath() {
    const b = ch.dig.breath; if (!b) return; ch.dig.breath = null;
    b.g.gain.setTargetAtTime(0, ctx.currentTime, 0.3); b.s.stop(ctx.currentTime + 1.5);
  }
  function stopSqueal() {
    const q = ch.lid.squeal; if (!q) return; ch.lid.squeal = null;
    q.g.gain.setTargetAtTime(0, ctx.currentTime, 0.04); q.s.stop(ctx.currentTime + 0.3);
  }

  const playing = (c) => c.loops > 0 || c.busy > ctx.currentTime;
  const audible = (c) => c && playing(c) && (distGain(c.d, c.carry, c.ref) > 0.001 || (c.flatUntil || 0) > ctx.currentTime);

  function tick(dt) {
    if (!ctx || !st.ready) return;
    const now = ctx.currentTime;
    // Listener = the gameplay camera.
    const L = ctx.listener, p = camera.position, f = camera.getWorldDirection(new camera.position.constructor()), u = camera.up;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }

    const g = game();
    if (g.strokes !== undefined && g.strokes !== st.strokes) { if (st.strokes !== undefined && g.strokes > st.strokes) play('dig', pick(buf.strokes), { gain: 0.9 }); st.strokes = g.strokes; }
    // ---- Dig noise (8): strokes while digging, breathing that builds the longer you dig and runs on after you stop ----
    if (g.digging) {
      if (!st.wasDigging) { st.nextStroke = now + 0.15; startBreath(); }
      st.digT += dt;
      // A shovel sound on every timed stroke (#67); auto-dig (tests, stand-ins) strokes on a steady beat instead.
      if (g.auto && now >= st.nextStroke) { play('dig', pick(buf.strokes), { gain: 0.9 }); st.nextStroke = now + MIX.stroke + (Math.random() - 0.5) * 0.16; }
      if (ch.dig.breath) ch.dig.breath.g.gain.setTargetAtTime(0.4 + 0.6 * Math.min(1, st.digT / MIX.breathFull), now, 0.5);
      st.digStop = now;
    } else {
      if (st.wasDigging) ch.dig.busy = Math.max(ch.dig.busy, now + MIX.breathTail); // still out of breath
      if (ch.dig.breath && now - st.digStop > MIX.breathTail) stopBreath();
      if (now - st.digStop > MIX.breathTail) st.digT = Math.max(0, st.digT - dt * 2);
    }
    st.wasDigging = g.digging;
    // ---- Lid crack (7): squeal while prying, rising as the nails come out; the thunk when the lid comes off ----
    if (g.prying) {
      if (!ch.lid.squeal && buf.squeal[0]) ch.lid.squeal = play('lid', buf.squeal[0], { loop: true, gain: 0.8 });
      ch.lid.squeal?.s.playbackRate.setTargetAtTime(0.9 + 0.3 * (g.lid || 0), now, 0.1);
    } else stopSqueal();
    if (st.lidOn && !g.lidOn) { stopSqueal(); play('lid', buf.thunk[0], { gain: 1 }); }
    st.lidOn = g.lidOn; st.wasPrying = g.prying;
    // ---- Night bed (10): owls at random around you, the bell every minute, the horse every few seconds ----
    if (bed) {
      if (now >= st.nextOwl && !PHASE_MIX[st.phase].owls) st.nextOwl = now + 5; // the owls are the early night's
      else if (now >= st.nextOwl && buf.owls.length) {
        const a = Math.random() * Math.PI * 2; setPos(ch.bed.owlPan ||= (() => { const q = new PannerNode(ctx, { panningModel: OLD ? 'equalpower' : 'HRTF', rolloffFactor: 0 }); q.connect(ch.bed.input); return q; })(), [p.x + Math.cos(a) * 20, 8, p.z + Math.sin(a) * 20]);
        const b = pick(buf.owls), s = ctx.createBufferSource(), og = ctx.createGain(); og.gain.value = 0.5; s.buffer = b; s.connect(og).connect(ch.bed.owlPan); s.start();
        st.nextOwl = now + b.duration + rnd(MIX.owlGap);
      }
      if (now >= st.nextBell) { play('bell', buf.bell[0], { gain: 1 }); st.nextBell += MIX.bellEvery; }
      if (now >= st.nextCreak) { play('gate', buf.creak[0], { gain: 1 }); const cg = PHASE_MIX[st.phase].creak; st.nextCreak = cg ? now + rnd(cg) : Infinity; }
      if (now >= st.nextHorse) { const b = pick(buf.horse); play('horse', b, { gain: 0.8 }); st.nextHorse = now + (b ? b.duration : 0) + rnd(MIX.horseGap); }
    }
    // ---- moving cues follow their actor; the hunting loop speeds up within 10 m; the lantern hiss within 15 m ----
    for (const c of Object.values(ch)) if (c.follow) { c.at = c.follow(); if (c.at) setPos(c.pan, c.at); }
    if (threats) {
      const hc = ch.hunting;
      if (st.chaser?.loop?.s && hc.at) {
        const d = Math.hypot(p.x - hc.at[0], p.z - hc.at[2]);
        st.chaser.loop.s.playbackRate.setTargetAtTime(d < MIX.huntFast ? 1 + 0.5 * (1 - d / MIX.huntFast) : 1, now, 0.2);
      }
      const wc = ch.watch;
      if (st.watch?.hiss && wc.at) { // the lantern's flame hiss: a loop on him, rolled off to nothing by 15 m
        const d = Math.hypot(p.x - wc.at[0], p.z - wc.at[2]);
        const g = d < MIX.hissCarry ? 0.9 * Math.min(1, distGain(d, MIX.hissCarry) / Math.max(1e-3, distGain(d, wc.carry))) : 0;
        st.watch.hiss.g.gain.setTargetAtTime(g, now, 0.2);
      }
    }
    // ---- mix: distance roll-off, then the gym's ducking from what's in earshot ----
    const on = [];
    for (const c of Object.values(ch)) {
      c.d = c.follow && !c.at ? Infinity : c.at ? Math.hypot(p.x - c.at[0], p.y - c.at[1], p.z - c.at[2]) : 0;
      c.dist.gain.setTargetAtTime(OLD ? distGainOld(c.d, c.carry) : edgeFade(c.d, c.carry), now, 0.03); // new: the panner does 1/d
      if (c.lp && Number.isFinite(c.d)) c.lp.frequency.setTargetAtTime(lowpassHz(c.d), now, 0.05);
      if (c.send) { const q = c.at || [p.x, 0, p.z]; c.sendAmt = sendFor(q[0], q[2], reflectors); }
      if (audible(c)) on.push(c.r);
    }
    const dk = duckFor(on);
    st.winner = dk.winner; st.runner = dk.runner;
    for (const c of Object.values(ch)) {
      let tgt = dk.of(c.r);
      if (c.id === 'down') tgt = Math.max(tgt, MIX.groanFloor);
      const cur = c.duck.gain.value;
      c.duck.gain.cancelScheduledValues(now); c.duck.gain.setValueAtTime(cur, now);
      c.duck.gain.setTargetAtTime(tgt, now, tgt < cur ? 0.08 : 0.6);
      if (c.send) c.send.gain.setTargetAtTime(c.sendAmt * tgt, now, 0.1); // ducked cues send less too
    }
    st.hereSend = OLD ? 0 : sendFor(p.x, p.z, reflectors);
    if (st.shown) draw();
  }

  // ---- the readout (key M) ----
  const db = (x) => (x <= 0.0005 ? '−∞' : (20 * Math.log10(x)).toFixed(1)) + ' dB';
  function rows() {
    if (!ctx || !st.ready) return [];
    const out = [];
    for (const c of Object.values(ch)) {
      if (!playing(c)) continue;
      c.an.getFloatTimeDomainData(c.data);
      let s = 0; for (const v of c.data) s += v * v;
      const rms = Math.sqrt(s / c.data.length);
      const gain = (OLD || !c.at ? c.dist.gain.value : distGain(c.d, c.carry, c.ref)) * c.duck.gain.value;
      const inRange = audible(c);
      const sub = (GROUPS[c.id] || []).some((g) => standIns.has(g));
      out.push({ id: c.id, rank: c.r, name: c.name, standIn: sub, where: c.where, dist: c.at && Number.isFinite(c.d) ? c.d : c.follow ? null : c.at ? c.d : null, carry: c.carry, gain, duck: c.duck.gain.value, rms, inRange, send: c.send ? c.sendAmt : 0,
        winner: inRange && c.r === st.winner, runner: inRange && c.r === st.runner });
    }
    return out.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  }
  let lastDraw = 0;
  function draw(force) {
    if (!panel) return;
    const t = performance.now(); if (!force && t - lastDraw < 100) return; lastDraw = t;
    if (!ctx) { panel.innerHTML = '<div class="mh">Who\'s winning <span>M hide</span></div><div class="mn">Sound starts on your first click.</div>'; return; }
    const R = rows();
    const win = R.find((r) => r.winner);
    const ph = bed ? `<div class="mn">Night: <b>${st.phase}</b> (${PHASES.indexOf(st.phase) + 1}/${PHASES.length}) · graves opened ${st.opened} · one phase every ${MIX.phaseEvery} grave${MIX.phaseEvery > 1 ? 's' : ''} (?phaseEvery=N)</div>` : '';
    const sp = `<div class="mn">Pass: <b>${OLD ? 'old' : 'new'}</b> ${OLD ? '(cycle 4: equal-power panning, linear roll-off, dry) · ?pass=old' : `(HRTF · inverse distance · low-pass · reverb${reverb?.failed ? ' failed to load: dry' : ''}) · reverb send here ${(st.hereSend * 100).toFixed(0)}%`}</div>`;
    let h = ph + sp + `<div class="mh">Who's winning: <b>${win ? `${win.name.replace(/:.*/, '')} (rank ${win.rank})` : 'nothing'}</b> <span>M hide</span></div><table>`;
    h += `<tr><th>Rank</th><th>Cue playing</th><th>Where</th><th>Level</th>${OLD ? '' : '<th>Send</th>'}<th></th></tr>`;
    for (const r of R) {
      const meter = Math.max(0, Math.min(100, (60 + 20 * Math.log10(r.rms + 1e-9)) / 60 * 100));
      const d = r.dist === null ? (r.carry === Infinity ? 'everywhere' : 'flat (for you)') : r.inRange ? `${r.dist.toFixed(0)} m / ${r.carry} m` : `out of range (${r.carry} m)`;
      h += `<tr class="${r.winner ? 'win' : r.inRange ? '' : 'idle'}"><td>${r.rank}</td><td>${r.name}${r.standIn ? ' <i class="si">stand-in</i>' : ''}${r.winner ? ' <i>winner</i>' : r.runner && r.rank !== 10 ? ' <i class="ru">runner-up</i>' : ''}</td>` +
        `<td>${d}</td><td class="n">${db(r.gain)}</td>${OLD ? '' : `<td class="n">${(r.send * 100).toFixed(0)}%</td>`}<td><div class="m"><i style="width:${meter.toFixed(0)}%"></i></div></td></tr>`;
    }
    panel.innerHTML = h + '</table><div class="mn">Lowest rank in earshot wins; runner-up −3 dB, the rest −6 dB; the night bed ¼ under tiers 1–2, ½ under tier 3.' +
      (threats ? ' Debug keys while this is open: 1 lid off, 2 spotted, 3 go down, 4 dig past halfway' + (bed ? ', 5 count a grave opened (next night phase).' : '.') : bed ? ' Debug key while this is open: 5 count a grave opened (next night phase).' : '') + '</div>';
  }
  function toggle(v = !st.shown) { st.shown = v; if (panel) panel.hidden = !v; draw(true); }

  /** The always-visible audio line: { text, bad }. bad = the context isn't running or a file fell back. */
  function status() {
    if (!ctx) return { text: 'Audio: click to start', bad: false };
    const n = files.ok.length + files.failed.length;
    if (ctx.state !== 'running') return { text: `Audio: ${ctx.state}. The browser is holding the sound back: click the page`, bad: true };
    if (n < total) return { text: `Audio: running · loading ${n}/${total} files…`, bad: false };
    if (files.failed.length) {
      const names = files.failed.map((f) => f.replace(/^.*\//, '')).join(', ');
      return { text: `Audio: running · ${files.ok.length}/${total} files loaded · failed (stand-in playing): ${names}`, bad: true };
    }
    return { text: `Audio: running · ${files.ok.length}/${total} files loaded`, bad: false };
  }

  return {
    start, tick, toggle, rows, status, CUES, total, setPhase: (k) => PHASES.includes(k) && setPhase(k), graveOpened,
    dispose: () => offs.forEach((o) => o()),
    get shown() { return st.shown; },
    get state() {
      return { started, ctx: !!ctx, pass: PASS, hereSend: st.hereSend ?? 0, reverb: reverb ? (reverb.loaded ? 'loaded' : reverb.failed ? 'failed' : 'loading') : 'off', phase: st.phase, opened: st.opened, phaseEvery: MIX.phaseEvery, winner: st.winner, runner: st.runner, knocking: !!st.knocking, chaser: !!st.chaser, watch: !!st.watch, downed: st.downed.size,
        loaded: Object.fromEntries(Object.entries(buf).filter(([k]) => want[k]).map(([k, v]) => [k, standIns.has(k) ? want[k].length - files.failed.filter((f) => want[k].includes(f)).length : v.length])),
        ctxState: ctx?.state ?? null, filesOk: files.ok.length, filesFailed: [...files.failed], standIns: [...standIns] };
    },
    _debug: { ch, st, get ctx() { return ctx; }, get master() { return master; }, get reverb() { return reverb; } },
  };
}
