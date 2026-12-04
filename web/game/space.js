// The churchyard as a space (#123), shared by the Play page's mix (web/game/nightMix.js), the night plot's ?audio
// (web/audio.js) and the audio gym's New pass (gyms/audio.html).
//   3D panning   every placed cue on a PannerNode, HRTF, inverse distance model (full to 2 m, half at 4 m, a quarter
//                at 8 m...). Each cue still fades out to nothing over the last 30% of its carry distance, so the
//                ranks' carry rules hold.
//   Muffling     a low-pass per cue that closes with distance: 16 kHz at the source, about 2 kHz by 60 m.
//   Reverb       one shared ConvolverNode with an outdoor impulse response (assets/audio/space/churchyard_ir.ogg,
//                CC0, docs/audio/sources.md). Each cue sends to it; the send rises near the church and the walls
//                (a cue within 2 m of stone sends the most, from 12 m out only the base send).
// "Old pass" (?pass=old, or the gym's Old pass) skips all of it: equal-power panning, the old curve, dry.
export const SPACE = {
  ref: 2, rolloff: 1, edge: 0.7,           // inverse model; the carry fade starts at 70% of carry
  lpNear: 16000, lpFar: 2000, lpSpan: 60,  // low-pass at the source -> at lpSpan metres and beyond
  send: 0.22, sendNear: 0.6, near: 2, far: 12, // reverb send: base, and right up against stone; ramps from far to near
  wet: 1.6,                                 // the reverb return (the convolver itself sits about 8 dB down):
                                            // the reverb is ~17 dB under a cue out in the yard, ~8 dB under it against stone
  ir: 'assets/audio/space/churchyard_ir.ogg',
};
const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** Web Audio's 'inverse' distance model with SPACE.ref and SPACE.rolloff. */
// ref: the distance a cue is at full level; big sources (the tower bell, a whistle) have a larger one, so they carry.
export const inverseGain = (d, ref = SPACE.ref) => ref / (ref + SPACE.rolloff * (Math.max(d, ref) - ref));
/** 1 until SPACE.edge of the carry, then down to 0 at the carry distance (cosine). */
export const edgeFade = (d, carry) => {
  if (carry === Infinity) return 1;
  const x = clamp01((d - carry * SPACE.edge) / (carry * (1 - SPACE.edge)));
  return 0.5 + 0.5 * Math.cos(Math.PI * x);
};
/** What a listener d metres away hears of a cue, before ducking: the inverse roll-off times the carry fade. */
export const spaceGain = (d, carry, ref = SPACE.ref) => (carry === Infinity ? 1 : inverseGain(d, ref) * edgeFade(d, carry));
/** The distance low-pass, Hz. */
export const lowpassHz = (d) => SPACE.lpNear * Math.pow(SPACE.lpFar / SPACE.lpNear, clamp01(d / SPACE.lpSpan));
/** Distance on the ground from (x, z) to the nearest reflector: boxes { x0, x1, z0, z1 } (the church, wall runs). */
export function stoneDistance(x, z, reflectors = []) {
  let best = Infinity;
  for (const b of reflectors) {
    const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}
/** Reverb send for a sound at (x, z): the base send, rising to SPACE.sendNear right against the church or a wall. */
export function sendFor(x, z, reflectors) {
  const d = stoneDistance(x, z, reflectors);
  return SPACE.send + (SPACE.sendNear - SPACE.send) * clamp01((SPACE.far - d) / (SPACE.far - SPACE.near));
}
/** Reflectors for a rectangular yard: its four walls (thin boxes) and the church box. */
export function yardReflectors({ w, d, cx = 0, cz = 0, t = 0.6 }, church) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const R = [{ x0, x1, z0: z0 - t, z1: z0 }, { x0, x1, z0: z1, z1: z1 + t }, { x0: x0 - t, x1: x0, z0, z1 }, { x0: x1, x1: x1 + t, z0, z1 }];
  if (church) R.push(church);
  return R;
}

/** The shared reverb: bus (send input) -> convolver -> wet -> out. Loads the IR; until it loads (or if it fails), dry. */
export function makeReverb(ctx, out, base = '') {
  const bus = ctx.createGain(), conv = ctx.createConvolver(), wet = ctx.createGain();
  wet.gain.value = SPACE.wet; bus.connect(conv).connect(wet).connect(out);
  const R = { bus, conv, wet, on: true, loaded: false, failed: false,
    set(on) { R.on = on; wet.gain.setTargetAtTime(on ? SPACE.wet : 0, ctx.currentTime, 0.05); } };
  R.ready = fetch(base + SPACE.ir).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
    .then((a) => ctx.decodeAudioData(a)).then((b) => { conv.buffer = b; R.loaded = true; })
    .catch((e) => { R.failed = true; console.warn(`[audio] ${SPACE.ir} failed to load (${e.message || e}): no reverb`); });
  return R;
}

/** A panner for the space: HRTF and the inverse model, or (old) equal-power with no roll-off of its own. */
export function spacePanner(ctx, old = false, ref = SPACE.ref) {
  return old ? new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'linear', rolloffFactor: 0 })
    : new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, rolloffFactor: SPACE.rolloff, maxDistance: 10000 });
}
