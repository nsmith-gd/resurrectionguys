// Synthesized stand-in sounds (#92): if a sound file fails to load, its cue plays one of these instead,
// marked "stand-in" in the audio line and the debug table, so a missing file is heard and named, never silent.
// Each one is a crude sketch of the real sound (same length and rhythm), built straight into an AudioBuffer.

function mk(ctx, sec, fn) {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sec * sr), sr), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = fn(i / sr, i);
  return b;
}
const noise = () => Math.random() * 2 - 1;

const MAKERS = {
  // night bed
  wind: (ctx) => { let b = 0, lp = 0; return mk(ctx, 12, (t) => { b = 0.995 * b + 0.05 * noise(); const gust = 0.55 + 0.45 * Math.sin(t * 2 * Math.PI / 12) ** 2; lp += 0.08 * (b - lp); return lp * 2.2 * gust; }); },
  owls: (ctx) => mk(ctx, 1.6, (t) => [0, 0.55, 0.8].reduce((a, k, j) => { const u = t - k; return a + (u > 0 && u < (j ? 0.2 : 0.4) ? Math.sin(2 * Math.PI * (j ? 380 : 420) * u) * Math.sin(Math.PI * u / (j ? 0.2 : 0.4)) * 0.35 : 0); }, 0)),
  bell: (ctx) => mk(ctx, 6, (t) => [[1, 1], [2.0, 0.6], [2.4, 0.5], [3.0, 0.35], [4.2, 0.25], [5.4, 0.15]].reduce((a, [h, g]) => a + g * Math.sin(2 * Math.PI * 196 * h * t) * Math.exp(-t * (0.7 + h * 0.35)), 0) * 0.35),
  horse: (ctx) => { let lp = 0; return mk(ctx, 1.4, (t) => { const e = t > 0.2 && t < 0.9 ? Math.sin(Math.PI * (t - 0.2) / 0.7) : 0; lp += 0.25 * (noise() * e - lp); return lp * 1.5; }); },
  // dig
  strokes: (ctx) => mk(ctx, 0.7, (t) => (noise() * Math.exp(-t * 14) * 0.7 + Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 30) * 0.4)),
  breath: (ctx) => { let lp = 0; return mk(ctx, 3, (t) => { const ph = (t % 1.5) / 1.5; const e = Math.sin(Math.PI * Math.min(1, ph / 0.45)) * (ph < 0.45 ? 1 : 0) + Math.sin(Math.PI * Math.max(0, (ph - 0.5) / 0.5)) * (ph >= 0.5 ? 0.7 : 0); lp += 0.06 * (noise() * e - lp); return lp * 2.5; }); },
  // lid
  squeal: (ctx) => mk(ctx, 2, (t) => Math.sin(2 * Math.PI * (700 + 160 * Math.sin(t * 9)) * t) * 0.25 * (0.6 + 0.4 * Math.sin(t * 23) ** 2)),
  pop: (ctx) => mk(ctx, 1.2, (t) => noise() * Math.exp(-t * 18) * 0.9 + (t > 0.25 ? noise() * Math.exp(-(t - 0.25) * 9) * 0.4 : 0)),
  // threats (#93)
  stirring: (ctx) => mk(ctx, 4.9, (t) => [0.3, 1.5, 1.72, 3.4].reduce((a, k) => a + (t > k ? Math.sin(2 * Math.PI * 95 * (t - k)) * Math.exp(-(t - k) * 40) : 0), 0) * 0.8),
  rising: (ctx) => mk(ctx, 2.2, (t) => (Math.sin(2 * Math.PI * (90 + 40 * t) * t) * 0.5 + noise() * Math.exp(-t * 8) * 0.6) * Math.min(1, t * 20) * Math.max(0, 1 - t / 2.2)),
  hunting: (ctx) => mk(ctx, 2, (t) => { const k = t % 0.5; return noise() * Math.exp(-k * 25) * 0.6 + (t % 1 < 0.25 ? Math.sin(2 * Math.PI * 520 * t) * 0.3 : 0); }),
  footsteps: (ctx) => mk(ctx, 4.96, (t) => noise() * Math.exp(-(t % 0.62) * 18) * 0.7),
  humming: (ctx) => mk(ctx, 4, (t) => Math.sin(2 * Math.PI * (130 + 12 * Math.sin(t * 3)) * t) * 0.3 * Math.min(1, t * 4) * Math.max(0, 1 - t / 4)),
  alarm: (ctx) => mk(ctx, 3.4, (t) => (t < 1.4 || (t > 1.7 && t < 3.2) ? Math.sin(2 * Math.PI * 2100 * t) * 0.5 : 0)),
  whistle: (ctx) => mk(ctx, 1.4, (t) => Math.sin(2 * Math.PI * 2100 * t) * 0.5 * Math.max(0, 1 - t / 1.4)),
  sting: (ctx) => mk(ctx, 1.3, (t) => Math.sin(2 * Math.PI * (t < 0.42 ? 147 : 120) * t) * 0.4 * Math.max(0, 1 - t / 1.3)),
  thud: (ctx) => mk(ctx, 0.6, (t) => (Math.sin(2 * Math.PI * 60 * t) + noise() * 0.4) * Math.exp(-t * 10) * 0.8),
  groan: (ctx) => mk(ctx, 5, (t) => (t < 2 ? Math.sin(2 * Math.PI * (150 - 30 * t) * t) * 0.3 * Math.sin(Math.PI * t / 2) : 0)),
};

/** A stand-in buffer for a group of sound files (night bed, dig, lid and threat groups), or null. */
export function standIn(ctx, group) {
  const f = MAKERS[group];
  return f ? f(ctx) : null;
}
export const STAND_IN_GROUPS = Object.keys(MAKERS);
