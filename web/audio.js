// Positional night-audio layer for the plot scene, on with ?audio (see docs/audio/priorities.md).
// Nothing loads until the first click (browsers only start audio from a user gesture).
// Each cue tries its sound file first. If the file isn't in the repo yet (a tier still being sourced), it
// falls back to a crude synthesized stand-in, marked "stand-in" in the on-screen readout.
//
//   Coffin stirring    rank 4  world, under the open grave, carry 8 m
//   Watchman (loop)    rank 5  world, walks a path past the plot (sound only), carry 35 m; humming 15 m
//   Church bell        rank 10 world, the tower, tolls every 60 s, carry 80 m
//   Wagon horse        rank 10 world, the wagon, carry 25 m
//   Wind bed           rank 10 everywhere
//   Key 1 Creature rising (rank 3, at the grave) · Key 2 Spotted alarm (rank 2, on the watchman)
//   Key 3 Crewmate down sting (rank 6, flat UI)
// Carry distance = where a cue falls silent (linear roll-off), so walking 8 m from the pit loses the knocking.

const FILES = {
  stirring: ['assets/audio/tier1/coffin_stirring.ogg'],
  rising: ['assets/audio/tier1/creature_rising.ogg'],
  footsteps: ['assets/audio/tier2/watchman_footsteps_loop.ogg'],
  humming: ['assets/audio/tier2/watchman_humming.ogg'],
  alarm: ['assets/audio/tier2/spotted_alarm.ogg'],
  sting: ['assets/audio/tier3/crewmate_down_sting_ui.ogg'],
  wind: ['assets/audio/tier4/wind_loop.ogg'],
  bell: ['assets/audio/tier4/bell_toll.ogg'],
};
// The wagon horse is a set of one-shots (snorts, harness jingles, a sigh, a hoof shift) played at random.
const HORSE = ['horse_snort_1', 'horse_snort_2', 'horse_snort_3', 'horse_harness_1', 'horse_harness_2', 'horse_sigh', 'horse_hoof_shift']
  .map((n) => `assets/audio/tier4/${n}.ogg`);
const CARRY = { stirring: 8, rising: 40, footsteps: 35, humming: 15, alarm: 60, bell: 80, horse: 25 };

export function setupAudio({ camera, layout, hudEl }) {
  const { PIT, WAGON, PLOT } = layout;
  const POS = {
    grave: [PIT.cx, -PIT.depth + 0.2, PIT.cz],                 // under the soil at the coffin
    tower: [PIT.cx - 6, 9, -PLOT.d / 2 - 9],                   // church tower beyond the north wall, behind the grave
    wagon: [WAGON.cx, 1.2, WAGON.cz],
  };
  // Watchman's beat: a gravel path crossing the churchyard north to south between the grave and the wagon
  // (from the spawn view that's left to right), then a pause out of earshot before the next round.
  const PATH = { x: PIT.cx + PIT.hx + 3.2, z0: -42, z1: 42, speed: 1.6, pause: 14 };

  let ctx = null, started = false, t0 = 0;
  const st = { files: {}, watch: { z: -18, walking: true, until: 0, nextHum: 6 } };
  const buses = {};
  const nodes = {};

  function bus(name, parent) { const g = ctx.createGain(); g.connect(parent); buses[name] = g; return g; }
  function panner(pos, carry) {
    const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'linear', refDistance: 1, maxDistance: carry, rolloffFactor: 1 });
    setPos(p, pos); return p;
  }
  function setPos(p, [x, y, z]) {
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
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

  // ---- crude stand-ins, only used while a tier's files aren't in the repo yet ----
  const sr = () => ctx.sampleRate;
  const mk = (sec, fn) => { const b = ctx.createBuffer(1, Math.floor(sec * sr()), sr()); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = fn(i / sr(), i); return b; };
  const synth = {
    wind: () => { let b = 0, lp = 0; return mk(12, (t) => { b = 0.995 * b + 0.05 * (Math.random() * 2 - 1); const gust = 0.55 + 0.45 * Math.sin(t * 2 * Math.PI / 12) ** 2; lp += 0.08 * (b - lp); return lp * 2.2 * gust; }); },
    bell: () => mk(6, (t) => [[1, 1], [2.0, 0.6], [2.4, 0.5], [3.0, 0.35], [4.2, 0.25], [5.4, 0.15]].reduce((a, [h, g]) => a + g * Math.sin(2 * Math.PI * 196 * h * t) * Math.exp(-t * (0.7 + h * 0.35)), 0) * 0.35),
    horse: () => { let lp = 0; return mk(9, (t) => { const on = (t > 0.4 && t < 1.1) || (t > 5.2 && t < 5.6); const e = on ? Math.sin(Math.PI * ((t > 5 ? (t - 5.2) / 0.4 : (t - 0.4) / 0.7))) : 0; lp += 0.25 * ((Math.random() * 2 - 1) * e - lp); return lp * 1.5; }); },
    stirring: () => mk(4.9, (t) => [0.3, 1.5, 1.72, 3.4].reduce((a, k) => a + (t > k ? Math.sin(2 * Math.PI * 95 * (t - k)) * Math.exp(-(t - k) * 40) : 0), 0) * 0.8),
    rising: () => mk(2.2, (t) => (Math.sin(2 * Math.PI * (90 + 40 * t) * t) * 0.5 + (Math.random() * 2 - 1) * Math.exp(-t * 8) * 0.6) * Math.min(1, t * 20) * Math.max(0, 1 - t / 2.2)),
    footsteps: () => mk(4.96, (t) => { const k = t % 0.62; return (Math.random() * 2 - 1) * Math.exp(-k * 18) * 0.7; }),
    humming: () => mk(4, (t) => Math.sin(2 * Math.PI * (130 + 12 * Math.sin(t * 3)) * t) * 0.3 * Math.min(1, t * 4) * Math.max(0, 1 - t / 4)),
    alarm: () => mk(3.4, (t) => (t < 1.4 || (t > 1.7 && t < 3.2) ? Math.sin(2 * Math.PI * 2100 * t) * 0.5 : 0)),
    sting: () => mk(1.3, (t) => Math.sin(2 * Math.PI * (t < 0.42 ? 147 : 120) * t) * 0.4 * Math.max(0, 1 - t / 1.3)),
  };

  // ---- ducking (docs/audio/priorities.md: Ducks / ducked by, and the bed headroom rules) ----
  // Each event pushes some buses down for its length; the deepest active duck on a bus wins.
  const ducks = []; // { until, bus: factor }
  function duck(sec, map) { ducks.push({ until: ctx.currentTime + sec, map }); }
  function applyDucks() {
    const now = ctx.currentTime;
    for (let i = ducks.length - 1; i >= 0; i--) if (ducks[i].until < now) ducks.splice(i, 1);
    const f = { bed: 1, stirring: 1, watch: 1, world: 1 };
    // Bed rule 2: quarter level while a tier 1-2 cue plays (stirring counts only within its 8 m;
    // the watchman counts while he's within his 35 m carry).
    if (st.dist.grave < CARRY.stirring) f.bed = Math.min(f.bed, 0.25);
    if (st.dist.watch < CARRY.footsteps) f.bed = Math.min(f.bed, 0.25);
    for (const d of ducks) for (const k in d.map) f[k] = Math.min(f[k], d.map[k]);
    // Comes back over about 2 s (time constant 0.6 s), drops in 0.08 s.
    for (const k in f) {
      const g = buses[k].gain, target = f[k];
      g.setTargetAtTime(target, now, target < g.value ? 0.08 : 0.6);
    }
  }

  // ---- triggers (keys 1-3) ----
  const triggers = {
    1: () => { // Creature rising at the grave: ducks stirring and ambient by half for its ~2 s; bed to a quarter
      play(nodes.rising, nodes.gravePan2, { gain: 1 }); duck(2.5, { stirring: 0.5, bed: 0.25 }); flash('Creature rising (rank 3) at the grave');
    },
    2: () => { // Spotted alarm on the watchman: ducks everything but the hunt by half for ~3 s; bed to a quarter
      play(nodes.alarm, nodes.watchPan2, { gain: 1 }); duck(5, { stirring: 0.5, watch: 0.5, world: 0.5, bed: 0.25 }); flash('Spotted alarm (rank 2) on the watchman');
    },
    3: () => { // Crewmate down sting, flat in everyone's ears: ducks dig, rising night and ambient for ~1 s (bed to half)
      play(nodes.sting, buses.ui, { gain: 0.9 }); duck(1.3, { bed: 0.5 }); flash('Crewmate down sting (rank 6), flat UI');
    },
  };
  let flashText = '', flashUntil = 0;
  function flash(t) { flashText = t; flashUntil = performance.now() + 2500; }

  async function start() {
    if (started) return; started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination); buses.master = master;
    bus('bed', master); bus('stirring', master); bus('watch', master); bus('world', master); bus('ui', master);
    st.dist = { grave: 99, watch: 99 };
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
    // Coffin stirring: the 4.9 s knock-and-cough, repeated with a short gap, from under the grave.
    const gravePan = panner(POS.grave, CARRY.stirring); gravePan.connect(buses.stirring);
    nodes.gravePan2 = panner(POS.grave, CARRY.rising); nodes.gravePan2.connect(buses.world);
    const stirLen = nodes.stirring.duration + 1.8;
    const stirLoop = ctx.createBuffer(1, Math.floor(stirLen * ctx.sampleRate), ctx.sampleRate);
    stirLoop.getChannelData(0).set(nodes.stirring.getChannelData(0));
    play(stirLoop, gravePan, { loop: true, gain: 1 });
    // Horse at the wagon (part of the bed: ducked with it, never silenced).
    const horsePan = panner(POS.wagon, CARRY.horse); horsePan.connect(buses.bed);
    nodes.horsePan = horsePan;
    // Bell from the tower every 60 s (first toll shortly after starting), part of the bed.
    nodes.bellPan = panner(POS.tower, CARRY.bell); nodes.bellPan.connect(buses.bed);
    st.nextBell = ctx.currentTime + 4;
    // Watchman: footsteps+lantern loop and humming move together along the path.
    nodes.watchPan = panner([PATH.x, 0.3, st.watch.z], CARRY.footsteps); nodes.watchPan.connect(buses.watch);
    nodes.humPan = panner([PATH.x, 1.6, st.watch.z], CARRY.humming); nodes.humPan.connect(buses.watch);
    nodes.watchPan2 = panner([PATH.x, 1.6, st.watch.z], CARRY.alarm); nodes.watchPan2.connect(buses.world);
    nodes.stepsGain = ctx.createGain(); nodes.stepsGain.connect(nodes.watchPan);
    play(nodes.footsteps, nodes.stepsGain, { loop: true, gain: 1 });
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
    // Watchman walks north->south, pauses out of earshot, then starts again from the north.
    const w = st.watch;
    if (w.walking) {
      w.z += PATH.speed * dt;
      if (w.z > PATH.z1) { w.walking = false; w.until = now + PATH.pause; w.z = PATH.z0; nodes.stepsGain.gain.setTargetAtTime(0, now, 0.05); }
    } else if (now > w.until) { w.walking = true; nodes.stepsGain.gain.setTargetAtTime(1, now, 0.05); }
    for (const n of [nodes.watchPan, nodes.humPan, nodes.watchPan2]) setPos(n, [PATH.x, n === nodes.watchPan ? 0.3 : 1.6, w.z]);
    if (w.walking && now > w.nextHum + t0) { play(nodes.humming, nodes.humPan, { gain: 0.9 }); w.nextHum = now - t0 + 11 + Math.random() * 6; }
    // Horse: a random snort / jingle / sigh / hoof shift every 4-9 s.
    if (now > st.nextHorse) { const set = nodes.horseSet; play(set[Math.floor(Math.random() * set.length)], nodes.horsePan, { gain: 0.8 }); st.nextHorse = now + 4 + Math.random() * 5; }
    // Bell.
    if (now > st.nextBell) { play(nodes.bell, nodes.bellPan, { gain: 1 }); st.nextBell += 60; }
    // Distances for the bed rules and the readout.
    st.dist.grave = Math.hypot(p.x - POS.grave[0], p.y - POS.grave[1], p.z - POS.grave[2]);
    st.dist.watch = w.walking ? Math.hypot(p.x - PATH.x, p.z - w.z) : 99;
    applyDucks();
    if (hudEl) {
      const stand = Object.entries(st.files).filter(([, v]) => v === 'stand-in').map(([k]) => k);
      const side = (() => { // which side the watchman is on, from where you're looking
        if (!w.walking || st.dist.watch > CARRY.footsteps) return 'out of earshot';
        const rx = -f.z, rz = f.x; const s = (PATH.x - p.x) * rx + (w.z - p.z) * rz;
        return `${st.dist.watch.toFixed(0)} m, ${Math.abs(s) < 2 ? 'ahead' : s > 0 ? 'right' : 'left'}`;
      })();
      hudEl.textContent = `Audio on · knocking ${st.dist.grave < CARRY.stirring ? st.dist.grave.toFixed(1) + ' m' : 'out of range (8 m)'} · watchman ${side} · bell in ${Math.max(0, st.nextBell - now).toFixed(0)} s · keys 1 rising, 2 alarm, 3 down` +
        (stand.length ? ` · stand-in sounds: ${stand.join(', ')}` : '') + (performance.now() < flashUntil ? ` · ▶ ${flashText}` : '');
    }
  }

  return { start, tick, trigger: (n) => started && ctx && triggers[n]?.(), get state() { return { ...st, ctx: !!ctx }; }, PATH, POS, _debug: { buses, nodes, get ctx() { return ctx; } } };
}
