// Night plot ground (#114): gentle terrain instead of a flat board.
//   - the ground rises gently toward the church (north, -Z) and banks up under the churchyard wall
//   - a worn, slightly sunken dirt path runs from where the crew comes in (the south edge, by the wagon) to the grave's foot
//   - the turf is uneven: low lumps and hollows everywhere else
//   - the open grave, its spoil heap and headstone, the settled graves and their stones, and the wagon each stand on a
//     level pad blended smoothly into the slope, so they stay level and walkable. The open grave's pad and the wagon's
//     are at height 0 (the grave keeps its body-sized depth); the others sit level at the slope's height where they are
// heightAt(x, z) is the one ground the walker, the camera presets and the physics (a trimesh) all use.
// The grave's own rectangle (snapped to the grid) is left out of the mesh; flat slabs fill it round the hole.
// With textures (#113's pixel-art turf and dirt), the turf texture covers the mesh (the vertex colours only scuff it) and a
// second layer over the same triangles lays the dirt texture on the path and round the grave, faded in by vertex alpha. Toward the mesh's edge the height eases back to 0, to meet the flat far field beyond it.
import * as THREE from 'three';

const STEP = 0.25;           // grid spacing, metres
const SPAN = 20;             // half-size of the terrain; beyond it the flat far field (the turf runs out to the fog)
const EASE = 6;              // metres inside the edge over which the height eases back to 0
export const TERRAIN = {
  slope: 0.045,              // rise per metre toward the church (north)
  bank: 0.38, bankWidth: 1.5,// raised bank under the wall: height and how far it reaches into the plot
  lumps: 0.08,               // uneven turf: lump height
  path: { width: 0.95, sink: 0.05, pts: [[2.9, 5.6], [2.5, 3.6], [1.9, 1.7], [0.5, 0.75], [-1.75, 0.35]] },
  blend: 0.9,                // metres over which a level pad blends into the slope
};

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function segDist(px, pz, [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
// Deterministic value-ish noise from a few sines: lumps a metre or two across.
const lumpNoise = (x, z) => (Math.sin(x * 1.7 + z * 0.6) * Math.sin(z * 2.1 - x * 0.4) * 0.6
  + Math.sin(x * 3.9 + 1.3) * Math.sin(z * 3.3 + 0.7) * 0.4);

/**
 * @param pads   level rectangles { r: [x0, x1, z0, z1], level? } (graves, heap, stones, wagon); without a level, a pad
 *               sits at the slope's height at its centre
 * @param hole   [x0, x1, z0, z1] the grave's cut; the mesh leaves out the grid cells over it (plus a margin)
 * @param wallZ  the wall's line (north edge of the plot)
 */
export function buildTerrain({ pads, hole, wallZ, colors, tex, dirtTex }) {
  const cfg = TERRAIN;
  const rectDist = ([x0, x1, z0, z1], x, z) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  const pathDist = (x, z) => { let d = Infinity; const P = cfg.path.pts; for (let i = 0; i + 1 < P.length; i++) d = Math.min(d, segDist(x, z, P[i], P[i + 1])); return d; };
  const pathMask = (x, z) => 1 - smooth((pathDist(x, z) - cfg.path.width * 0.3) / (cfg.path.width * 0.4));
  function raw(x, z) {
    const slope = cfg.slope * (0.3 - z);                                    // 0 at the grave's line, up to the north
    const bank = cfg.bank * smooth(1 - (z - wallZ) / cfg.bankWidth);       // ramps up to the wall, stays up beyond it
    const pm = pathMask(x, z);
    const lumps = cfg.lumps * lumpNoise(x, z) * (1 - 0.7 * pm);              // the path is trodden smoother
    const edge = 1 - smooth((Math.max(Math.abs(x), Math.abs(z)) - (SPAN - EASE)) / EASE);  // back to 0 at the mesh's edge
    return (slope + bank + lumps - cfg.path.sink * pm) * edge;
  }
  const smoothSlope = (x, z) => cfg.slope * (0.3 - z) + cfg.bank * smooth(1 - (z - wallZ) / cfg.bankWidth);
  for (const p of pads) if (p.level === undefined) p.level = smoothSlope((p.r[0] + p.r[1]) / 2, (p.r[2] + p.r[3]) / 2);
  /** The ground's height at (x, z): the slope, eased onto the level of the nearest pad. */
  function heightAt(x, z) {
    let w = 0, lv = 0;
    for (const p of pads) { const k = 1 - smooth(rectDist(p.r, x, z) / cfg.blend); if (k > w) { w = k; lv = p.level; } }
    return raw(x, z) * (1 - w) + lv * w;
  }
  /** The level a pad was given (for standing its stone or mound on it). */
  const levelAt = (x, z) => { for (const p of pads) if (rectDist(p.r, x, z) === 0) return p.level; return heightAt(x, z); };

  // ---- mesh: a grid with the grave's cells cut out, flat-shaded, coloured turf with worn dirt on the path ----
  const snap = (v, f) => f(v / STEP) * STEP;
  const cut = [snap(hole[0] - 0.3, Math.floor), snap(hole[1] + 0.3, Math.ceil), snap(hole[2] - 0.3, Math.floor), snap(hole[3] + 0.3, Math.ceil)];
  const n = Math.round((2 * SPAN) / STEP) + 1;
  const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
  // Untextured: the palette colours themselves. Textured: tints on the turf texture (white = as painted; the dirt tint is
  // dirt / turf per channel, so the turf's pixel pattern comes out in dirt colours).
  const T0 = new THREE.Color(colors.turf), D0 = new THREE.Color(colors.dirt);
  const turf = tex ? new THREE.Color(1, 1, 1) : T0, dirt = tex ? new THREE.Color(D0.r / T0.r, D0.g / T0.g, D0.b / T0.b) : D0;
  const layer = !!(tex && dirtTex), alpha = new Float32Array(n * n * 4); // the dirt layer: white, alpha = how much dirt
  const worn = turf.clone().lerp(dirt, 0.45);
  const c = new THREE.Color();
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -SPAN + i * STEP, z = -SPAN + j * STEP, k = (j * n + i) * 3;
    pos[k] = x; pos[k + 1] = heightAt(x, z); pos[k + 2] = z;
    if (tex) { uv[(j * n + i) * 2] = x / tex.tile; uv[(j * n + i) * 2 + 1] = z / tex.tile; }
    // Turf, a scuffed fringe round the path, bare dirt on it; a little per-vertex value jitter so the turf isn't flat.
    const pm = pathMask(x, z), fringe = 1 - smooth((pathDist(x, z) - cfg.path.width * 0.5) / 0.5);
    const trod = 1 - smooth(rectDist(hole, x, z) / 1.1);                    // scuffed turf round the open grave
    const apron = 1 - smooth((rectDist(hole, x, z) - 0.45) / 0.5);          // and trodden dirt right round it (#113's apron)
    const jit = 0.9 + 0.2 * hash(i, j), bare = Math.max(pm, apron);
    c.copy(turf).lerp(worn, Math.min(1, Math.max(0, fringe - pm) * 0.8 + trod * 0.9) * (layer ? 0.5 : 1)).lerp(dirt, layer ? 0 : bare).multiplyScalar(jit);
    if (layer) { const a = (j * n + i) * 4; alpha[a] = alpha[a + 1] = alpha[a + 2] = jit; alpha[a + 3] = Math.min(1, bare * 1.15); }
    col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const x0 = -SPAN + i * STEP, z0 = -SPAN + j * STEP;
    if (x0 >= cut[0] - 1e-6 && x0 + STEP <= cut[1] + 1e-6 && z0 >= cut[2] - 1e-6 && z0 + STEP <= cut[3] + 1e-6) continue;
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    if ((i + j) % 2) idx.push(a, d, b, b, d, e); else idx.push(a, d, e, a, e, b); // alternate diagonals: no grain
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (tex) { geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.userData.planar = true; } // its own UVs: add() leaves them
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...(tex ? { map: tex.map } : {}) }));
  mesh.name = 'terrain';
  if (layer) { // only the triangles with some dirt on them
    const di = [];
    for (let t = 0; t < idx.length; t += 3) if (idx.slice(t, t + 3).some((v) => alpha[v * 4 + 3] > 0.01)) di.push(idx[t], idx[t + 1], idx[t + 2]);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', geo.attributes.position); dg.setAttribute('uv', geo.attributes.uv);
    dg.setAttribute('color', new THREE.BufferAttribute(alpha, 4)); dg.setIndex(di); dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, new THREE.MeshLambertMaterial({ map: dirtTex.map, vertexColors: true, transparent: true, depthWrite: false,
      flatShading: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    dm.name = 'terrainDirt'; dm.receiveShadow = true; dm.userData.noCollide = true;
    mesh.add(dm);
  }
  return { mesh, heightAt, levelAt, cut, span: SPAN, trimesh: { vertices: pos, indices: new Uint32Array(idx) } };
}
