// The shovel timing meter (#67), client side: a marker sweeps back and forth across a track with a gold zone in the
// middle (a brighter "perfect" strip at its centre). Each click at the grave is one shovel stroke, judged by where the
// marker is: perfect, good or miss. Hits in a row speed the marker up (a faster rhythm, more dirt per second);
// a miss makes the shovel glance off: the streak resets and the meter stops for a moment.
// The judged stroke goes to the host's dig sim (GraveDig.stroke), which turns it into dirt.
// Tuning lives in DIG_DEFAULTS.timing (web/game/graveDig.js).
export class DigTiming {
  constructor(t) { this.t = t; this.x = 0; this.dir = 1; this.combo = 0; this.lock = 0; this.last = null; }
  get speed() { return Math.min(this.t.maxSpeed, 1 + this.t.faster * this.combo); }
  get locked() { return this.lock > 0; }
  /** Where a click right now would land. */
  judge(x = this.x) {
    const d = Math.abs(x - 0.5);
    return d <= this.t.perfect / 2 ? 'perfect' : d <= this.t.zone / 2 ? 'good' : 'miss';
  }
  update(dt) {
    if (this.lock > 0) { this.lock = Math.max(0, this.lock - dt); return; }
    this.x += this.dir * dt * this.speed / this.t.sweep;
    if (this.x > 1) { this.x = 2 - this.x; this.dir = -1; }
    if (this.x < 0) { this.x = -this.x; this.dir = 1; }
  }
  /** One shovel stroke. Returns 'perfect' | 'good' | 'miss', or null while stumbling. */
  click() {
    if (this.lock > 0) return null;
    const q = this.judge();
    if (q === 'miss') { this.combo = 0; this.lock = this.t.stumble; } else this.combo++;
    this.last = { q, at: performance.now(), combo: this.combo };
    return q;
  }
  reset() { this.x = 0; this.dir = 1; this.combo = 0; this.lock = 0; this.last = null; }
}
