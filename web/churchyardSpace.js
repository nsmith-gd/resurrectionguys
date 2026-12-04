// The churchyard's acoustic space (#123), shared by the Play page's mix (web/game/nightMix.js), the look-dev night
// plot's audio (web/audio.js) and the audio gym's New pass (gyms/audio.html):
//   - HRTF panning (a sound behind you sounds behind you on headphones, not just to one side)
//   - the inverse distance law (each doubling of distance past refDistance costs a few dB, like open air)
//   - a per-source low-pass whose cutoff falls with distance, so far cues sound muffled and not just quieter
//   - one shared outdoor reverb (a ConvolverNode) with a per-source send that is higher near the church and the
//     yard's walls, where the stone throws the sound back
// The reverb's impulse response is synthesised here at startup (makeImpulse): about 2 s of stereo noise decaying
// exponentially, a few sparse early reflections for the stone walls, and the highs rolling off as it decays. No file,
// no third-party licence (docs/audio/sources.md). A real CC0 impulse response could replace it later.
//
// The cues' carry distances (where a cue falls silent, docs/audio/priorities.md) stay a gameplay rule on top of this:
// each layer keeps its own fade to silence at the carry distance after the space's inverse law.

export const SPACE_DEFAULTS = {
  ref: 3,            // metres: full level inside this (the inverse law's refDistance)
  rolloff: 0.8,      // inverse law: gain = ref / (ref + rolloff * (d - ref)); 0.8 -> about -4 dB per doubling far out
  lpNear: 18000,     // Hz: the low-pass is wide open up close ...
  lpFar: 1300,       // ... and down to this far away
  lpFrom: 3,         // m: the cutoff starts falling here
  lpTo: 45,          // m: and reaches lpFar here (exponentially in between)
  send: { base: 0.14, near: 0.5, wallReach: 5, churchReach: 12 }, // reverb send: base everywhere, up to `near` close to stone
  wet: 0.8,          // the reverb's return level
  ir: { seconds: 2.0, preDelay: 0.008, hfStart: 7500, hfEnd: 700,
    // early reflections off the walls: [seconds, gain, pan -1 left .. 1 right]
    early: [[0.011, 0.55, -0.6], [0.017, 0.4, 0.7], [0.026, 0.32, -0.25], [0.039, 0.24, 0.5], [0.053, 0.18, -0.8], [0.071, 0.12, 0.3]] },
};

/** The inverse distance law's gain at d metres (what a PannerNode with distanceModel 'inverse' applies). */
export const inverseGain = (d, ref = SPACE_DEFAULTS.ref, rolloff = SPACE_DEFAULTS.rolloff) => ref / (ref + rolloff * (Math.max(d, ref) - ref));
/** The distance low-pass cutoff (Hz) at d metres. */
export function cutoffAt(d, p = SPACE_DEFAULTS) {
  const x = Math.max(0, Math.min(1, (d - p.lpFrom) / (p.lpTo - p.lpFrom)));
  return p.lpNear * Math.pow(p.lpFar / p.lpNear, x);
}

/**
 * The churchyard's stone, as the reverb send sees it.
 * @param walls { hx, hz, cx?, cz? } the yard's wall/fence rectangle (half-extents) in metres
 * @param church [x, z] the church (or its tower) the sound reflects off
 */
export function spaceLayout({ walls, church }) { return { walls: { cx: 0, cz: 0, ...walls }, church }; }
/** The reverb send for a source at pos [x, y, z]: base, rising to `near` within reach of a wall or the church. */
export function sendFor(pos, layout, p = SPACE_DEFAULTS) {
  const s = p.send;
  if (!pos || !layout) return s.base;
  const [x, , z] = pos, w = layout.walls;
  const dx = w.hx - Math.abs(x - w.cx), dz = w.hz - Math.abs(z - w.cz);
  const dWall = dx >= 0 && dz >= 0 ? Math.min(dx, dz) : Math.hypot(Math.min(0, dx), Math.min(0, dz)); // to the nearest wall, inside or out
  const dChurch = layout.church ? Math.hypot(x - layout.church[0], z - layout.church[1]) : Infinity;
  const near = Math.max(Math.max(0, 1 - dWall / s.wallReach), Math.max(0, 1 - dChurch / s.churchReach));
  return s.base + (s.near - s.base) * near;
}

/** A small seeded random number generator, so the impulse response is the same every load. */
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The outdoor impulse response, made in code: stereo exponentially decaying noise, early wall reflections, highs rolling off. */
export function makeImpulse(ctx, p = SPACE_DEFAULTS.ir) {
  const sr = ctx.sampleRate, n = Math.floor((p.preDelay + p.seconds) * sr), pre = Math.floor(p.preDelay * sr);
  const b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const x = b.getChannelData(c), r = rng(123 + c * 7919);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp(-6.9 * t / p.seconds) * Math.min(1, t / 0.004);          // -60 dB at the end; 4 ms fade-in
      const fc = p.hfStart * Math.pow(p.hfEnd / p.hfStart, t / p.seconds);           // the highs die first
      const a = Math.exp(-2 * Math.PI * fc / sr);
      lp = (1 - a) * (r() * 2 - 1) + a * lp;
      x[i] = lp * env * 0.6;
    }
    for (const [t, g, pan] of p.early) {                                             // sparse, slightly smeared taps
      const k = pre + Math.floor(t * sr), side = c === 0 ? (1 - pan) / 2 : (1 + pan) / 2;
      for (let j = 0; j < 24 && k + j < n; j++) x[k + j] += g * side * Math.exp(-j / 5) * (j % 2 ? -0.5 : 1);
    }
  }
  return b;
}

/**
 * The shared space for one AudioContext.
 * @param dest where the reverb returns (usually the master gain)
 * @param layout spaceLayout(...) for the reverb send
 * Returns { convolver, input (the shared reverb's input), wet, panner(opts), source(opts), createSource(pos), flatSend(node), setReverb(on),
 *   reverb, sendFor(pos), layout, p }.
 * source({ pos, ref, rolloff }) -> { input, output, pan, lp, send, tap(node), setPos(pos), update(d, pos), level, cutoff, sendLevel }
 *   input -> HRTF panner (inverse law) -> distance low-pass -> output; tap(node) sends `node` to the shared reverb.
 */
export function createSpace(ctx, { dest, layout = null, p: over = {} } = {}) {
  const p = { ...SPACE_DEFAULTS, ...over, send: { ...SPACE_DEFAULTS.send, ...(over.send || {}) }, ir: { ...SPACE_DEFAULTS.ir, ...(over.ir || {}) } };
  const convolver = new ConvolverNode(ctx, { buffer: makeImpulse(ctx, p.ir), disableNormalization: false });
  const wet = ctx.createGain(); wet.gain.value = p.wet;
  convolver.connect(wet).connect(dest);
  let reverbOn = true;
  const sources = new Set();
  const setPos = (n, [x, y, z]) => { if (n.positionX) { n.positionX.value = x; n.positionY.value = y; n.positionZ.value = z; } else n.setPosition(x, y, z); };
  function panner({ ref = p.ref, rolloff = p.rolloff, pos = null } = {}) {
    const pan = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, rolloffFactor: rolloff, maxDistance: 10000 });
    if (pos) setPos(pan, pos);
    return pan;
  }
  function source({ pos = null, ref = p.ref, rolloff = p.rolloff } = {}) {
    const pan = panner({ ref, rolloff, pos }), lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: p.lpNear, Q: 0.5 });
    const send = ctx.createGain(); send.gain.value = reverbOn ? sendFor(pos, layout, p) : 0; send.connect(convolver);
    pan.connect(lp);
    const s = {
      input: pan, output: lp, pan, lp, panner: pan, lowpass: lp, send, pos, ref, rolloff, d: 0, level: 1, cutoff: p.lpNear, sendLevel: send.gain.value,
      tap(node) { node.connect(send); return s; },
      setPos(q) { s.pos = q; if (q) setPos(pan, q); },
      /** Re-aim the low-pass and the send for a listener d metres away (pos: the source's place now). */
      update(d, q = s.pos, now = ctx.currentTime) {
        if (q && q !== s.pos) s.setPos(q);
        s.d = d; s.level = Number.isFinite(d) ? inverseGain(d, s.ref, s.rolloff) : 0; s.cutoff = cutoffAt(Number.isFinite(d) ? d : p.lpTo, p);
        s.sendLevel = reverbOn ? sendFor(s.pos, layout, p) : 0;
        lp.frequency.setTargetAtTime(s.cutoff, now, 0.05);
        send.gain.setTargetAtTime(s.sendLevel, now, 0.05);
      },
      dispose() { try { pan.disconnect(); lp.disconnect(); send.disconnect(); } catch { /* already gone */ } sources.delete(s); },
    };
    sources.add(s);
    return s;
  }
  /** A send for a sound that isn't placed (the bed, flat stings): a fixed base level into the reverb. */
  function flatSend(node, level = p.send.base) {
    const g = ctx.createGain(); g.gain.value = reverbOn ? level : 0; g.connect(convolver); node.connect(g);
    const s = { send: g, level, flat: true, get sendLevel() { return reverbOn ? level : 0; }, dispose() { try { g.disconnect(); } catch {} sources.delete(s); } };
    sources.add(s); return s;
  }
  function setReverb(on) {
    reverbOn = !!on;
    const now = ctx.currentTime;
    for (const s of sources) s.send.gain.setTargetAtTime(reverbOn ? (s.flat ? s.level : sendFor(s.pos, layout, p)) : 0, now, 0.05);
    for (const s of sources) if (!s.flat) s.sendLevel = reverbOn ? sendFor(s.pos, layout, p) : 0;
  }
  /** createSource(position) -> { input, panner, lowpass, send, dispose, ... } (the same as source({ pos })). */
  const createSource = (pos, opts = {}) => source({ pos, ...opts });
  return { convolver, input: convolver, wet, panner, source, createSource, flatSend, setReverb, get reverb() { return reverbOn; }, sendFor: (pos) => sendFor(pos, layout, p), layout, p, sources };
}
