// Host-side wagon delivery: a load-bed volume on the wagon. A body that has been let go and
// touches (or comes to rest in) the bed is counted once, laid in the bed and locked there.
// The volume reaches DROP_HEIGHT above the deck: letting go of a body held up over the wagon
// counts too, even if the rest of it still hangs over the side boards.
// `state` is the replicated part: clients only read state.bodiesDelivered.
import { Quaternion, Vector3 } from 'three';

const DROP_HEIGHT = 2.2; // m above the deck: anything let go over the bed up to here counts

export class WagonDelivery {
  /**
   * @param system BodySystem (owns bodies and grabs)
   * @param bed { cx, cz, floorY, hx, hz, height } wagon load-bed interior, axis-aligned, world space
   */
  constructor(system, bed) {
    this.system = system;
    this.bed = bed;
    this.state = { bodiesDelivered: 0, lootDelivered: 0 }; // loot: sacks banked (#109), counted apart from bodies
    this.loaded = 0; // everything in the bed (slots)
    this.onDeliver = null; // (ragdoll, count) => void
    // A gate before a body counts (#101: a live Mimic is a bust). canDeliver(body) false: not counted, onRefuse(body).
    this.canDeliver = null;
    this.onRefuse = null; // (ragdoll) => void
  }

  isHeld(body) {
    for (const g of this.system.grabs.values()) if (g.ragdoll === body) return true;
    return false;
  }

  /** A part counts as in the bed if it overlaps the bed volume (inside the boards, above the deck). */
  partInBed(p) {
    const b = this.bed, t = p.rb.translation(), r = p.radius;
    return Math.abs(t.x - b.cx) < b.hx + r && Math.abs(t.z - b.cz) < b.hz + r &&
      t.y > b.floorY - r && t.y < b.floorY + Math.max(b.height, DROP_HEIGHT) + r;
  }

  /** Call once per host physics step, after world.step(). */
  step() {
    for (const body of this.system.bodies) {
      if (body.delivered || body.locked || this.isHeld(body)) continue;
      if (!body.parts.some((p) => this.partInBed(p))) continue;
      if (this.canDeliver && !this.canDeliver(body)) { this.onRefuse?.(body); continue; }
      this.deliver(body);
    }
  }

  /** Take a delivered body back out of the wagon (another pass); the count is kept. */
  undeliver(body) {
    body.delivered = false;
    if (body.locked) body.unlock();
  }

  deliver(body) {
    body.delivered = true;
    if (body.kind === 'loot') this.state.lootDelivered++; else this.state.bodiesDelivered++;
    const n = this.loaded++;
    // Lay it on its back along the bed, side by side if more arrive, then lock it in place.
    const b = this.bed;
    const along = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2); // head toward -Z
    const slots = 2, w = (2 * b.hx) / slots;
    const x = b.cx - b.hx + w * (0.5 + (n % slots));
    const y = b.floorY + (body.kind === 'loot' ? 0.21 : 0.13) + Math.floor(n / slots) * 0.25; // a sack lies on its 40 cm side
    body.reset(new Vector3(x, y, b.cz + b.hz - 0.08), along); // feet by the headboard, head under the tarp
    body.lock();
    this.onDeliver?.(body, body.kind === 'loot' ? this.state.lootDelivered : this.state.bodiesDelivered);
  }
}
