// Night plot trees (#114): a few low-poly bare, gnarled trees and one yew, in the palette's dark colours, so they
// read as silhouettes against the moonlit sky. Built from tapered few-sided cylinders, branching from a seeded random,
// so each tree is the same every load.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
// A tapered limb from a to b (world-ish, inside the tree group).
function limb(group, mat, a, b, r0, r1, sides = 5) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1);
  g.translate(0, len / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true; group.add(m);
}

/** A bare, gnarled tree: a leaning, kinked trunk splitting into crooked boughs and twigs. */
export function bareTree({ height = 5, lean = 0.15, seed = 1, mat }) {
  const R = rng(seed), group = new THREE.Group();
  const grow = (from, dir, len, r, depth) => {
    // a kinked limb in 2-3 pieces
    let p = from.clone(), d = dir.clone();
    const pieces = depth === 0 ? 3 : 2;
    for (let k = 0; k < pieces; k++) {
      d.add(new THREE.Vector3((R() - 0.5) * 0.7, (R() - 0.3) * 0.3, (R() - 0.5) * 0.7)).normalize();
      if (depth === 0) d.y = Math.max(d.y, 0.75);
      const q = p.clone().addScaledVector(d, len / pieces);
      const rr = r * (1 - 0.18 * (k + 1));
      limb(group, mat, p, q, r * (1 - 0.18 * k), rr, depth < 2 ? 6 : 4);
      p = q;
    }
    if (depth >= 3) return;
    const kids = depth === 0 ? 3 : 2 + (R() < 0.4 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const a = (k / kids) * Math.PI * 2 + R() * 1.2, out = 0.55 + R() * 0.5;
      const nd = new THREE.Vector3(Math.cos(a) * out, 0.6 + R() * 0.5, Math.sin(a) * out).add(d.clone().multiplyScalar(0.5)).normalize();
      grow(p, nd, len * (0.55 + R() * 0.15), r * 0.55, depth + 1);
    }
  };
  // a root flare so it sits in the turf
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + R() * 0.6;
    limb(group, mat, new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(Math.cos(a) * 0.55, -0.05, Math.sin(a) * 0.55), 0.13, 0.04, 4);
  }
  grow(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(lean, 1, lean * 0.4).normalize(), height * 0.55, height * 0.045, 0);
  return group;
}

/** A churchyard yew: a short, thick, fluted trunk under a dense, dark, lumpy evergreen crown. */
export function yewTree({ height = 6, seed = 3, trunkMat, crownMat }) {
  const R = rng(seed), group = new THREE.Group();
  for (let k = 0; k < 3; k++) { // fluted trunk: three twisted stems
    const a = k * 2.1;
    limb(group, trunkMat, new THREE.Vector3(Math.cos(a) * 0.15, -0.1, Math.sin(a) * 0.15), new THREE.Vector3(Math.cos(a + 0.8) * 0.12, height * 0.32, Math.sin(a + 0.8) * 0.12), 0.24, 0.14, 5);
  }
  // crown: stacked faceted lumps, widest low, narrowing to a ragged top
  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const y = height * (0.3 + 0.62 * (t / (tiers - 1))), w = height * 0.36 * (1 - 0.62 * (t / (tiers - 1)));
    const lumps = 5 - Math.floor(t / 2);
    for (let k = 0; k < lumps; k++) {
      const a = (k / lumps) * Math.PI * 2 + R(), r = w * (0.35 + R() * 0.3);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(w * (0.55 + R() * 0.25), 0), crownMat);
      m.position.set(Math.cos(a) * r, y + (R() - 0.5) * 0.4, Math.sin(a) * r);
      m.scale.y = 0.75; m.rotation.set(R() * 3, R() * 3, R() * 3); m.castShadow = true; group.add(m);
    }
  }
  return group;
}
