// The first night's own sounds in the churchyard (#83), on by default in index.html; they start on the first click.
// Each ranked cue from docs/audio/priorities.md that the existing interactions make:
//   Lid crack    rank 7  the pry squeal while E is held at the coffin, then the crack-pop as the lid comes off; carry 30 m
//   Dig noise    rank 8  a shovel sound on every timed stroke (#67) plus breathing while you dig the marked grave; carry 20 m.
//                        The breathing runs on for a few seconds after you stop: you're still out of breath
//   Night bed    rank 10 wind and owls everywhere, the bell from the church tower (80 m), the horse at the wagon (25 m)
// Each cue is placed where it happens (equal-power panning toward its source) and fades to silence at its carry
// distance. Ducking is the audio gym's rule set (gyms/audio.html): the lowest rank in earshot wins, the runner-up is
// pushed down to -3 dB, the rest to -6 dB (never cut); the night bed drops to 1/4 under tiers 1-2, 1/2 under tier 3.
// Ducks drop in 0.08 s and come back over about 2 s.
// A readout (key M) lists every cue playing, its rank, distance and live level, with the winner highlighted.
// If a file fails to load, its cue plays a synthesized stand-in (web/game/standIns.js) marked "stand-in", never
// silence (#92); status() is the always-on audio line: running and how many files loaded, or what's wrong.
import { standIn } from './standIns.js';

const A = 'assets/audio/';
export const CUES = [
  { id: 'lid', r: 7, name: 'Lid crack', carry: 30, where: 'the coffin in the marked grave' },
  { id: 'dig', r: 8, name: 'Dig noise', carry: 20, where: 'the marked grave' },
  { id: 'bed', r: 10, name: 'Night bed: wind + owls', carry: Infinity, where: 'everywhere' },
  { id: 'bell', r: 10, name: 'Night bed: church bell', carry: 80, where: 'the church tower, north beyond the fence' },
  { id: 'horse', r: 10, name: 'Night bed: wagon horse', carry: 25, where: 'the wagon in the gate' },
];
const TIER = { 1: 1, 2: 2, 3: 1, 4: 1, 5: 2, 6: 3, 7: 3, 8: 3, 9: 3, 10: 4 };
const FILES = {
  strokes: ['tier3/dig_stroke_1.ogg', 'tier3/dig_stroke_2.ogg', 'tier3/dig_stroke_3.ogg'],
  breath: ['tier3/dig_breathing_loop.ogg'],
  squeal: ['tier3/lid_pry_squeal.ogg'],
  pop: ['tier3/lid_crack_pop_clatter.ogg'],
  wind: ['tier4/wind_loop.ogg'],
  owls: ['tier4/owl_hoot_1.ogg', 'tier4/owl_hoot_2.ogg', 'tier4/owl_hoot_3.ogg', 'tier4/owl_hoot_4.ogg'],
  bell: ['tier4/bell_toll.ogg'],
  horse: ['tier4/horse_snort_1.ogg', 'tier4/horse_snort_2.ogg', 'tier4/horse_snort_3.ogg', 'tier4/horse_harness_1.ogg',
    'tier4/horse_harness_2.ogg', 'tier4/horse_sigh.ogg', 'tier4/horse_hoof_shift.ogg'],
};
// Which file groups each cue plays (to mark a cue "stand-in" when one of its groups fell back).
const GROUPS = { dig: ['strokes', 'breath'], lid: ['squeal', 'pop'], bed: ['wind', 'owls'], bell: ['bell'], horse: ['horse'] };
export const FILE_COUNT = Object.values(FILES).reduce((n, a) => n + a.length, 0);
export const MIX = { stroke: 1.3, breathTail: 5, breathFull: 20, owlGap: [20, 60], bellEvery: 60, horseGap: [4, 9] };

/** Distance roll-off as in the gym: full at 1 m, silent at the carry distance. */
export const distGain = (d, carry) => {
  if (carry === Infinity) return 1;
  const x = Math.max(0, Math.min(1, (d - 1) / (carry - 1)));
  return (1 - x) * (1 - x);
};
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
 * @param game () => { digging, prying, lid (0..1), lidOn }
 * @param panel the readout element
 * @param bed false to leave the night bed to another layer (?audio plays its own)
 */
export function setupNightMix({ camera, pos, game, panel, bed = true }) {
  let ctx = null, started = false, master = null;
  const buf = {};
  const ch = {};
  const st = { digT: 0, digStop: -99, wasDigging: false, wasPrying: false, lidOn: true, nextStroke: 0, nextOwl: 0, nextBell: 0, nextHorse: 0, popUntil: 0, shown: false, winner: null, runner: null };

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
  function channel(c, at) {
    // sources -> [panner] -> distance gain -> duck gain -> analyser -> master
    const dist = ctx.createGain(), duck = ctx.createGain(), an = ctx.createAnalyser();
    an.fftSize = 512; dist.connect(duck).connect(an).connect(master);
    let input = dist, pan = null;
    if (at) { // panning only: the distance roll-off is ours (dist), so the readout shows exactly what is applied
      pan = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'linear', rolloffFactor: 0 });
      setPos(pan, at); pan.connect(dist); input = pan;
    }
    ch[c.id] = { ...c, at, input, pan, dist, duck, an, busy: 0, loops: 0, d: 0, data: new Float32Array(an.fftSize) };
  }
  function play(id, b, { loop = false, gain = 1, rate = 1 } = {}) {
    if (!b) return null;
    const c = ch[id], s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b; s.loop = loop; s.playbackRate.value = rate; g.gain.value = gain;
    s.connect(g).connect(c.input); s.start();
    if (loop) c.loops++; else c.busy = Math.max(c.busy, ctx.currentTime + b.duration / rate);
    s.onended = () => { if (loop) c.loops--; };
    return { s, g };
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = ([a, b]) => a + Math.random() * (b - a);

  async function start() {
    if (ctx && ctx.state === 'suspended') ctx.resume(); // every click retries a context the browser held back
    if (started) return; started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    channel(CUES[0], pos.coffin); channel(CUES[1], pos.grave);
    if (bed) { channel(CUES[2], null); channel(CUES[3], pos.tower); channel(CUES[4], pos.wagon); }
    const names = Object.keys(FILES);
    const all = await Promise.all(names.map((n) => Promise.all(FILES[n].map(load))));
    names.forEach((n, i) => {
      buf[n] = all[i].filter(Boolean);
      if (all[i].some((b) => !b)) { // a file failed: a stand-in takes its place in the set, never silence
        standIns.add(n);
        const s = standIn(ctx, n);
        if (s) buf[n].push(s);
      }
    });
    st.ready = true;
    const now = ctx.currentTime;
    if (bed) {
      ch.bed.wind = play('bed', buf.wind[0], { loop: true, gain: 0.35 });
      st.nextOwl = now + 3 + Math.random() * 5; st.nextBell = now + 4; st.nextHorse = now + 1.5;
    }
  }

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

  const audible = (c) => c && (c.loops > 0 || c.busy > ctx.currentTime) && distGain(c.d, c.carry) > 0.001;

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
    // ---- Lid crack (7): squeal while prying, rising as the nails come out; the crack-pop when the lid comes off ----
    if (g.prying) {
      if (!ch.lid.squeal && buf.squeal[0]) ch.lid.squeal = play('lid', buf.squeal[0], { loop: true, gain: 0.8 });
      ch.lid.squeal?.s.playbackRate.setTargetAtTime(0.9 + 0.3 * (g.lid || 0), now, 0.1);
    } else stopSqueal();
    if (st.lidOn && !g.lidOn) { stopSqueal(); play('lid', buf.pop[0], { gain: 1 }); }
    st.lidOn = g.lidOn; st.wasPrying = g.prying;
    // ---- Night bed (10): owls at random around you, the bell every minute, the horse every few seconds ----
    if (bed) {
      if (now >= st.nextOwl && buf.owls.length) {
        const a = Math.random() * Math.PI * 2; setPos(ch.bed.owlPan ||= (() => { const q = new PannerNode(ctx, { panningModel: 'equalpower', rolloffFactor: 0 }); q.connect(ch.bed.dist); return q; })(), [p.x + Math.cos(a) * 20, 8, p.z + Math.sin(a) * 20]);
        const b = pick(buf.owls), s = ctx.createBufferSource(), og = ctx.createGain(); og.gain.value = 0.5; s.buffer = b; s.connect(og).connect(ch.bed.owlPan); s.start();
        st.nextOwl = now + b.duration + rnd(MIX.owlGap);
      }
      if (now >= st.nextBell) { play('bell', buf.bell[0], { gain: 1 }); st.nextBell += MIX.bellEvery; }
      if (now >= st.nextHorse) { const b = pick(buf.horse); play('horse', b, { gain: 0.8 }); st.nextHorse = now + (b ? b.duration : 0) + rnd(MIX.horseGap); }
    }
    // ---- mix: distance roll-off, then the gym's ducking from what's in earshot ----
    const on = [];
    for (const c of Object.values(ch)) {
      c.d = c.at ? Math.hypot(p.x - c.at[0], p.y - c.at[1], p.z - c.at[2]) : 0;
      c.dist.gain.setTargetAtTime(distGain(c.d, c.carry), now, 0.03);
      if (audible(c)) on.push(c.r);
    }
    const dk = duckFor(on);
    st.winner = dk.winner; st.runner = dk.runner;
    for (const c of Object.values(ch)) {
      const tgt = dk.of(c.r), cur = c.duck.gain.value;
      c.duck.gain.cancelScheduledValues(now); c.duck.gain.setValueAtTime(cur, now);
      c.duck.gain.setTargetAtTime(tgt, now, tgt < cur ? 0.08 : 0.6);
    }
    if (st.shown) draw();
  }

  // ---- the readout (key M) ----
  const db = (x) => (x <= 0.0005 ? '−∞' : (20 * Math.log10(x)).toFixed(1)) + ' dB';
  function rows() {
    if (!ctx || !st.ready) return [];
    const out = [];
    for (const c of Object.values(ch)) {
      if (!(c.loops > 0 || c.busy > ctx.currentTime)) continue;
      c.an.getFloatTimeDomainData(c.data);
      let s = 0; for (const v of c.data) s += v * v;
      const rms = Math.sqrt(s / c.data.length);
      const gain = c.dist.gain.value * c.duck.gain.value;
      const inRange = distGain(c.d, c.carry) > 0.001;
      const sub = (GROUPS[c.id] || []).some((g) => standIns.has(g));
      out.push({ id: c.id, rank: c.r, name: c.name, standIn: sub, where: c.where, dist: c.at ? c.d : null, carry: c.carry, gain, duck: c.duck.gain.value, rms, inRange,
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
    let h = `<div class="mh">Who's winning: <b>${win ? `${win.name.replace(/:.*/, '')} (rank ${win.rank})` : 'nothing'}</b> <span>M hide</span></div><table>`;
    h += '<tr><th>Rank</th><th>Cue playing</th><th>Where</th><th>Level</th><th></th></tr>';
    for (const r of R) {
      const meter = Math.max(0, Math.min(100, (60 + 20 * Math.log10(r.rms + 1e-9)) / 60 * 100));
      const d = r.dist === null ? 'everywhere' : r.inRange ? `${r.dist.toFixed(0)} m / ${r.carry} m` : `out of range (${r.carry} m)`;
      h += `<tr class="${r.winner ? 'win' : r.inRange ? '' : 'idle'}"><td>${r.rank}</td><td>${r.name}${r.standIn ? ' <i class="si">stand-in</i>' : ''}${r.winner ? ' <i>winner</i>' : r.runner && r.rank !== 10 ? ' <i class="ru">runner-up</i>' : ''}</td>` +
        `<td>${d}</td><td class="n">${db(r.gain)}</td><td><div class="m"><i style="width:${meter.toFixed(0)}%"></i></div></td></tr>`;
    }
    panel.innerHTML = h + '</table><div class="mn">Lowest rank in earshot wins; runner-up −3 dB, the rest −6 dB; the night bed ¼ under tiers 1–2, ½ under tier 3.</div>';
  }
  function toggle(v = !st.shown) { st.shown = v; if (panel) panel.hidden = !v; draw(true); }

  /** The always-visible audio line: { text, bad }. bad = the context isn't running or a file fell back. */
  function status() {
    if (!ctx) return { text: 'Audio: click to start', bad: false };
    const n = files.ok.length + files.failed.length;
    if (ctx.state !== 'running') return { text: `Audio: ${ctx.state}. The browser is holding the sound back: click the page`, bad: true };
    if (n < FILE_COUNT) return { text: `Audio: running · loading ${n}/${FILE_COUNT} files…`, bad: false };
    if (files.failed.length) {
      const names = files.failed.map((f) => f.replace(/^.*\//, '')).join(', ');
      return { text: `Audio: running · ${files.ok.length}/${FILE_COUNT} files loaded · failed (stand-in playing): ${names}`, bad: true };
    }
    return { text: `Audio: running · ${files.ok.length}/${FILE_COUNT} files loaded`, bad: false };
  }

  return {
    start, tick, toggle, rows, status, CUES,
    get shown() { return st.shown; },
    get state() { return { started, ctx: !!ctx, winner: st.winner, runner: st.runner, loaded: Object.fromEntries(Object.entries(buf).map(([k, v]) => [k, standIns.has(k) ? FILES[k].length - files.failed.filter((f) => FILES[k].includes(f)).length : v.length])),
      ctxState: ctx?.state ?? null, filesOk: files.ok.length, filesFailed: [...files.failed], standIns: [...standIns] }; },
    _debug: { ch, st, get ctx() { return ctx; }, get master() { return master; } },
  };
}
