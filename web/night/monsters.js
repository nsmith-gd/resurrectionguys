// Monster look-dev line-up (#115): three static blockout figures, no AI, to set their read at night next to the crew.
//   ghoul  - hunched and low (back at about 1.2 m), long arms hanging to the turf, clawed hands, a jutting head
//   zombie - upright at crew height (1.78 m), wrapped in ragged burial linen with torn strips hanging off it
//   ghost  - pale and semi-transparent, floating a hand's width off the ground, with a faint cold glow: a small
//            point light far weaker than the lantern (GLOW below), so the lantern pool stays the brightest thing
// Colours are the palette's (shades of it) plus the one accent, GHOST, recorded on the swatch sheet.
// Each figure's origin is at its feet and it faces +Z (south, toward the gate side and the default cameras).
import * as THREE from 'three';
import { hex } from '../palette.js';

const lam = (key, f = 1, extra = {}) => new THREE.MeshLambertMaterial({ color: new THREE.Color(hex(key)).multiplyScalar(f), flatShading: true, ...extra });
function box(group, mat, [w, h, d], [x, y, z], rot = [0, 0, 0]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(...rot); m.castShadow = true; group.add(m); return m;
}
// A limb from a to b as a tapered few-sided cylinder.
function limb(group, mat, a, b, r0, r1, sides = 5) {
  a = new THREE.Vector3(...a); b = new THREE.Vector3(...b);
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, sides, 1);
  g.translate(0, len / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true; group.add(m); return m;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
// A hanging cloth: an open cone/tube whose bottom ring is torn to ragged points.
function ragged(mat, { rTop, rBot, h, seed, sides = 9, tear = 0.25 }) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, sides, 2, true), R = rng(seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < -h / 2 + 1e-4) p.setY(i, y - R() * tear * h);                  // torn hem: each point hangs a different length
    else if (y < h / 2 - 1e-4) { const k = 1 + (R() - 0.5) * 0.14; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } // a little rumple
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}

export const HEIGHTS = { ghoul: 1.22, zombie: 1.78, ghost: 1.86 };

/** The ghoul: hunched, long-armed and low; grey-green flesh (turf, lifted), grave-dirt rags. */
export function ghoul() {
  const g = new THREE.Group(); g.name = 'ghoul';
  const flesh = lam('TURF', 1.75), rag = lam('DIRT', 0.85), dark = lam('VOID', 1), claw = lam('STONE', 0.55);
  // legs: crouched, knees out
  for (const s of [-1, 1]) {
    limb(g, flesh, [s * 0.14, 0.62, 0.02], [s * 0.26, 0.36, 0.2], 0.085, 0.07);   // thigh, forward and out
    limb(g, flesh, [s * 0.26, 0.36, 0.2], [s * 0.2, 0.05, 0.02], 0.065, 0.05);    // shin, back under
    box(g, flesh, [0.12, 0.06, 0.26], [s * 0.2, 0.03, 0.08]);                      // long foot
  }
  // hips wrapped in a dirt rag, then the back bent well forward: shoulders low and ahead of the hips
  box(g, rag, [0.38, 0.2, 0.26], [0, 0.66, 0]);
  limb(g, flesh, [0, 0.7, 0], [0, 1.08, 0.36], 0.17, 0.2, 6);                       // spine/torso, leaning forward
  box(g, flesh, [0.5, 0.16, 0.24], [0, 1.1, 0.36], [0.5, 0, 0]);                    // shoulder hunch
  for (let k = 0; k < 4; k++) box(g, flesh, [0.05, 0.05, 0.08], [0, 0.92 + k * 0.07, 0.1 + k * 0.08], [0.6, 0, 0]); // spine knuckles
  // head: low and thrust forward, with a jutting jaw and dark eye pits
  limb(g, flesh, [0, 1.1, 0.42], [0, 1.08, 0.56], 0.06, 0.05);                      // neck
  box(g, flesh, [0.22, 0.2, 0.24], [0, 1.1, 0.66]);
  box(g, flesh, [0.18, 0.07, 0.14], [0, 0.99, 0.74], [0.25, 0, 0]);                 // jaw
  for (const s of [-1, 1]) box(g, dark, [0.05, 0.035, 0.02], [s * 0.055, 1.14, 0.785]);
  // arms: very long, hanging from the low shoulders to the turf, hands splayed with claws
  for (const s of [-1, 1]) {
    limb(g, flesh, [s * 0.26, 1.08, 0.38], [s * 0.36, 0.62, 0.5], 0.065, 0.05);     // upper arm
    limb(g, flesh, [s * 0.36, 0.62, 0.5], [s * 0.34, 0.12, 0.6], 0.05, 0.04);       // forearm, to the ground
    box(g, flesh, [0.12, 0.05, 0.12], [s * 0.34, 0.08, 0.63]);
    for (let f = -1; f <= 1; f++) box(g, claw, [0.022, 0.022, 0.12], [s * 0.34 + f * 0.04, 0.035, 0.72]);
  }
  g.userData.height = HEIGHTS.ghoul;
  return g;
}

/** The zombie: upright at crew height, wrapped in ragged burial linen (the shroud, aged), grey dead skin. */
export function zombie() {
  const g = new THREE.Group(); g.name = 'zombie';
  const linen = lam('CLOTH', 0.72), linenDark = lam('CLOTH', 0.5), skin = lam('STONE', 0.62), dark = lam('VOID', 1), dirt = lam('DIRT', 1);
  for (const s of [-1, 1]) {
    limb(g, skin, [s * 0.11, 0.86, 0], [s * 0.12, 0.06, 0.03], 0.075, 0.055);        // legs, a touch apart
    box(g, dirt, [0.11, 0.07, 0.24], [s * 0.12, 0.035, 0.06]);                        // grave-muddy feet
  }
  // the shroud: torso wrap down to the shins, torn at the hem, with a darker band of winding round it
  const wrap = ragged(linen, { rTop: 0.2, rBot: 0.27, h: 1.0, seed: 7, tear: 0.3 }); wrap.position.y = 0.98; g.add(wrap);
  box(g, linen, [0.42, 0.5, 0.24], [0, 1.24, 0]);                                     // chest under the wrap
  for (const [y, r] of [[1.36, 0.04], [1.08, -0.06], [0.8, 0.05]]) box(g, linenDark, [0.46, 0.06, 0.28], [0, y, 0], [0, 0, r]); // windings
  // a slumped head on a thin neck, tilted, with the shroud's hood fallen back on one side
  limb(g, skin, [0, 1.46, 0], [0.02, 1.56, 0.02], 0.055, 0.05);
  box(g, skin, [0.22, 0.26, 0.22], [0.03, 1.66, 0.04], [0.05, 0, -0.18]);
  for (const s of [-1, 1]) box(g, dark, [0.05, 0.04, 0.02], [0.03 + s * 0.055, 1.69 - s * 0.01, 0.152], [0, 0, -0.18]);
  box(g, dark, [0.1, 0.03, 0.02], [0.02, 1.58, 0.152], [0, 0, -0.18]);                // slack mouth
  const hood = ragged(linen, { rTop: 0.1, rBot: 0.17, h: 0.34, seed: 3, sides: 7, tear: 0.35 }); hood.position.set(-0.07, 1.64, -0.04); hood.rotation.z = 0.3; g.add(hood);
  // arms: one hanging, one lifted a little forward; linen strips trail off the wrists
  limb(g, skin, [-0.25, 1.4, 0], [-0.3, 1.0, 0.05], 0.055, 0.045); limb(g, skin, [-0.3, 1.0, 0.05], [-0.3, 0.68, 0.1], 0.045, 0.04);
  limb(g, skin, [0.25, 1.4, 0], [0.32, 1.12, 0.22], 0.055, 0.045); limb(g, skin, [0.32, 1.12, 0.22], [0.3, 1.02, 0.5], 0.045, 0.04);
  for (const [x, y, z, l] of [[-0.3, 0.7, 0.1, 0.32], [0.3, 1.02, 0.48, 0.42], [0.18, 0.5, 0.2, 0.3], [-0.16, 0.45, -0.2, 0.36]]) box(g, linen, [0.07, l, 0.015], [x, y - l / 2, z], [0.08, 0, 0.1]);
  g.userData.height = HEIGHTS.zombie;
  return g;
}

/** Ghost glow: a cold point light far below the lantern (6 over 4.5 m since #113; the test keeps it under a tenth of it).
 *  The figure itself only lifts its own value a little. */
export const GLOW = { intensity: 0.5, distance: 2.2, emissive: 0.16, opacity: 0.45 };

/** The ghost: a pale, semi-transparent hooded shape that floats and trails to wisps; a faint cold glow. */
export function ghost() {
  const g = new THREE.Group(); g.name = 'ghost';
  const c = new THREE.Color(hex('GHOST'));
  const veil = new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: GLOW.emissive, transparent: true, opacity: GLOW.opacity, depthWrite: false, side: THREE.DoubleSide, flatShading: true });
  const core = new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: GLOW.emissive, transparent: true, opacity: GLOW.opacity * 0.7, depthWrite: false, flatShading: true });
  const hollow = new THREE.MeshBasicMaterial({ color: hex('VOID'), transparent: true, opacity: 0.75, depthWrite: false });
  const lift = 0.18;
  // the robe: wide-ish at the shoulders, falling to a long, torn, wispy hem that fades out over the turf
  const robe = ragged(veil, { rTop: 0.2, rBot: 0.34, h: 1.25, seed: 13, sides: 10, tear: 0.32 }); robe.position.y = lift + 1.0; g.add(robe);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 1.0, 8), core); inner.position.y = lift + 1.05; g.add(inner);
  // hooded head: a faceted dome with a dark hollow where the face should be
  const hood = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), veil); hood.position.set(0, lift + 1.56, 0); hood.scale.set(1, 1.25, 1.05); g.add(hood);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.1, 6), hollow); face.position.set(0, lift + 1.53, 0.205); face.scale.y = 1.3; g.add(face);
  // arms: draped sleeves reaching forward and down, thinning to nothing
  for (const s of [-1, 1]) {
    const sl = ragged(veil, { rTop: 0.07, rBot: 0.12, h: 0.6, seed: 20 + s, sides: 6, tear: 0.5 });
    sl.position.set(s * 0.26, lift + 1.12, 0.14); sl.rotation.set(0.55, 0, s * 0.2); g.add(sl);
  }
  for (const m of [robe, inner, hood, face]) m.castShadow = false; // a ghost throws no shadow
  g.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.renderOrder = 2; } });
  const light = new THREE.PointLight(c, GLOW.intensity, GLOW.distance, 2);
  light.position.set(0, lift + 1.1, 0.15); light.name = 'ghostGlow'; g.add(light);
  g.userData.height = HEIGHTS.ghost; g.userData.light = light;
  return g;
}
