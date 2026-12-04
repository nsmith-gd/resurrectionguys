// Churchyard layout options (#116): three ways to lay out the full 20-grave churchyard, in the night look.
// Open with index.html?night&layout=a|b|c. Each has 20 graves (one open, sized to the crew body: the night plot's
// grave), a wall, the church, the wagon spot, the lantern and a path. No new gameplay: web/plot.js builds the open
// grave, lantern, wagon, body and walker exactly as on the night plot and asks this module for everything else.
//   A  tight rows around the church: a rectangle wall, a straight gate path, graves packed in rows.
//   B  scattered old yard on a slope with the trees: the church up on the rise, graves where they fell, yews.
//   C  walled square with a lychgate: a square wall, a lychgate on the path, the wagon out on the lane.
// All in metres: +X is east (the graves' feet, the head and headstone are west), -Z is north.
import * as THREE from 'three';

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// graves: [x, z, headstone kind, lean (rad), yaw jitter (rad)]; kinds 0 round slab, 1 cross, 2 obelisk, 3 thin slab,
// 4 plain slab, 5 table tomb. routes: walking lines the plan sheet measures (gate → open grave's foot, foot → wagon tail).
export const LAYOUTS = {
  a: {
    id: 'a', name: 'A: tight rows around the church',
    plot: { w: 44, d: 44 }, grave: { cx: 6.4, cz: 5.6 }, wagon: { cx: 3.5, cz: 14.4 },
    gate: [0, 11], spawn: [0, 10.2, 0],
    walls: [[-16, -13, 16, -13], [-16, -13, -16, 11], [16, -13, 16, 11], [-16, 11, -1.3, 11], [1.3, 11, 16, 11]],
    church: { x: 0, z: -3.5, len: 13, wid: 6.5, tower: 'spire', door: 0 },
    graves: [
      ...[-3.2, -6.4, -9.6, 3.2, 9.6].map((x, i) => [x, 5.6, [4, 0, 4, 4, 1][i], 0, 0]),
      ...[-3.2, -6.4, -9.6, 3.2, 6.4, 9.6].map((x, i) => [x, 4.2, [0, 4, 4, 1, 4, 0][i], 0, 0]),
      ...[-3.2, -6.4, -9.6, 3.2].map((x, i) => [x, 7.0, [4, 4, 0, 4][i], 0, 0]),
      ...[-4.0, -0.8, 2.4, 5.6].map((x, i) => [x, -9.6, [5, 4, 2, 4][i], 0, 0]),
    ],
    trees: [[-14, -11, 'yew', 0.8], [14, -11, 'yew', 0.8], [-14.2, 9, 'conifer', 0.8]],
    paths: [{ w: 1.6, pts: [[0, 15.5], [0, 11], [0, -0.1]] }, { w: 1.3, pts: [[0, 13.2], [2.9, 13.2]] }],
    routes: { gateToGrave: [[0, 11], [0, 8.3], [7.9, 8.3], [7.9, 5.6], [7.35, 5.6]],
              graveToWagon: [[7.35, 5.6], [7.9, 5.6], [7.9, 8.3], [0, 8.3], [0, 12.6], [3.5, 13.0]] },
    hero: { pos: [-13, 10, 22], look: [1.5, 0, -0.5] },
    ground: [0, 0, 10.4, -0.12, -0.08],  // x, y, z, yaw, pitch: just inside the gate, eye height, up the path
    atWagon: [2.0, 0, 16.6, -0.95, -0.12],
    top: { cx: 0, cz: 1.5, span: 40 },
  },
  b: {
    id: 'b', name: 'B: scattered old yard on a slope',
    plot: { w: 44, d: 44 }, grave: { cx: -2, cz: 7.5 }, wagon: { cx: 10.5, cz: 15.6 },
    gate: [8.2, 12], spawn: [8.2, 11.2, 0.5],
    slope: true,
    walls: [[-17, -16, 17, -16], [-17, -16, -17, 12], [17, -16, 17, 12], [-17, 12, 7, 12], [9.4, 12, 17, 12]],
    church: { x: -3, z: -11, len: 11, wid: 6, tower: 'battlement', door: -3 },
    graves: [
      [-12, 8, 3, -0.18, 0.12], [-9, 9.8, 1, 0.1, -0.1], [-6, 6, 0, -0.06, 0.2], [3, 6.5, 3, 0.22, -0.15], [6.5, 9, 2, 0, 0.08],
      [12, 7, 0, 0.12, 0.25], [-13, 1.5, 1, -0.2, -0.2], [-9.5, 3.8, 3, 0.16, 0.1], [-4, 2.5, 5, 0, 0.05], [1, 1.5, 0, -0.1, -0.22],
      [7, 3, 1, 0.18, 0.15], [11, -2, 3, -0.25, -0.1], [-11, -2.5, 0, 0.08, 0.18], [-4.5, -4, 2, 0, -0.08], [1.5, -5, 3, 0.2, 0.2],
      [8, -6.5, 0, -0.14, -0.18], [13, -12.5, 1, 0.12, 0.1], [6, -12, 3, -0.18, -0.12], [-14, -9.5, 0, 0.1, 0.22],
    ],
    trees: [[-12, -6, 'yew', 1.1], [5, -2.6, 'yew', 0.9], [10.5, -9, 'conifer', 1.0], [13.5, 2, 'bare', 1.0], [-8, 0, 'bare', 0.9],
            [-14, 5.5, 'conifer', 0.9], [14.5, -14, 'conifer', 0.8], [-15.2, -14, 'conifer', 0.9], [1.5, 11.2, 'bare', 0.8], [-15, 10.5, 'yew', 0.7]],
    paths: [{ w: 1.4, pts: [[8.2, 16], [8.2, 12.2], [7.5, 10.5], [4.5, 5.5], [3, 0], [-1, -4.5], [-3, -7.9]] }, { w: 1.2, pts: [[8.2, 13.6], [9.9, 14.2]] }],
    routes: { gateToGrave: [[8.2, 12], [8.2, 10.6], [0, 10.6], [-0.4, 7.5], [-0.95, 7.5]],
              graveToWagon: [[-0.95, 7.5], [-0.4, 7.5], [0, 10.6], [8.2, 10.6], [8.2, 13.2], [10.5, 14.2]] },
    hero: { pos: [-16, 9.5, 23], look: [0, 0.5, -0.5] },
    ground: [8.0, 0, 11.4, 0.42, -0.02],
    atWagon: [8.2, 0, 17.6, 0.35, -0.1],
    top: { cx: 0, cz: -1.5, span: 42 },
  },
  c: {
    id: 'c', name: 'C: walled square with a lychgate',
    plot: { w: 44, d: 44 }, grave: { cx: -4.4, cz: 4 }, wagon: { cx: 4.5, cz: 17.2 },
    gate: [0, 13], spawn: [0, 12.0, 0], lychgate: true,
    walls: [[-13, -13, 13, -13], [-13, -13, -13, 13], [13, -13, 13, 13], [-13, 13, -1.3, 13], [1.3, 13, 13, 13]],
    church: { x: 0, z: -7.5, len: 12, wid: 6, tower: 'spire', door: 0 },
    graves: [
      ...[-1, 1.5, 6.5, 9].map((z, i) => [-4.4, z, [0, 4, 1, 0][i], 0, 0]),
      ...[-1, 1.5, 4, 6.5, 9].map((z, i) => [-8.4, z, [3, 0, 4, 2, 0][i], 0, 0]),
      ...[-1, 1.5, 4, 6.5, 9].map((z, i) => [4.4, z, [4, 1, 0, 4, 3][i], 0, 0]),
      ...[-1, 1.5, 4, 6.5, 9].map((z, i) => [8.4, z, [0, 4, 5, 0, 1][i], 0, 0]),
    ],
    trees: [[-11, -11, 'yew', 0.9], [11, -11, 'yew', 0.9], [-11.2, 11.2, 'conifer', 0.75], [11.2, 11.2, 'conifer', 0.75]],
    paths: [{ w: 1.6, pts: [[0, 16], [0, 13], [0, -4.4]] }, { w: 1.4, pts: [[0, 15.2], [3.8, 15.2]] }],
    routes: { gateToGrave: [[0, 13], [0, 4], [-3.4, 4]],
              graveToWagon: [[-3.4, 4], [0, 4], [0, 15.2], [3.8, 15.2], [4.5, 15.8]] },
    hero: { pos: [-12, 9.5, 23], look: [0.5, 0, 0.5] },
    ground: [0, 0, 11.6, 0, -0.04],
    atWagon: [2.6, 0, 19.6, -0.6, -0.1],
    top: { cx: 0, cz: 2, span: 40 },
  },
};
const id = (params.get('layout') || '').toLowerCase();
/** The layout this page shows, or null (the night plot or the churchyard). */
export const LAYOUT = LAYOUTS[id] || null;

/** Ground height of the layout's turf at (x, z): flat, or B's rise toward the church (the grave, gate and wagon stay level). */
export function terrainHeight(L, x, z) {
  if (!L?.slope) return 0;
  const k = smooth(3, -14, z);
  return k * (2.6 + 0.35 * (Math.sin(x * 0.35) + Math.cos(x * 0.2 + z * 0.3)));
}
export const polyLength = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
/** The two measured walks, in metres. */
export function distances(L) { return { gateToGrave: polyLength(L.routes.gateToGrave), graveToWagon: polyLength(L.routes.graveToWagon) }; }

/**
 * Build everything but the open grave, its spoil heap, the lantern and the wagon (web/plot.js builds those).
 * ctx: { scene, M, mat, shade, box, cyl, add, block, PIT } from plot.js. Returns { heightAt, count }.
 */
export function buildLayout(L, ctx) {
  const { scene, M, mat, box, cyl, add, block, PIT } = ctx;
  const h = (x, z) => terrainHeight(L, x, z);
  // The night plot's painted pixel-art textures (#113) where plot.js passes them (tmat), flat palette colours otherwise.
  const T = (tex, key, f, extra = {}) => (ctx.tmat ? ctx.tmat(tex, f, extra) : mat(key, extra, f));
  const W = {
    wall: T('wall', 'STONE', 0.72), church: T('wall', 'STONE', 0.62), roof: T('stone', 'STONE', 0.32), dark: M.graveDark,
    path: T('dirt', 'DIRT', 1.12, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    patch: T('dirt', 'DIRT', 1, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    mound: T('dirt', 'DIRT', 0.9), needles: T('turf', 'TURF', 0.55), yew: T('turf', 'TURF', 0.42), bark: T('wood', 'WOOD', 0.42),
    timber: T('wood', 'WOOD', 0.7),
  };
  const px0 = PIT.cx - PIT.hx, px1 = PIT.cx + PIT.hx, pz0 = PIT.cz - PIT.hz, pz1 = PIT.cz + PIT.hz;

  // ---- turf: one height-field, mottled in two shades of TURF, with the open grave's hole left out ----
  {
    const axis = (a, b) => { const s = new Set(); for (let v = -60; v < -22; v += 4) s.add(v); for (let v = -22; v <= 22; v += 1) s.add(v); for (let v = 26; v <= 60; v += 4) s.add(v);
      const out = [...s].filter((v) => Math.abs(v - a) > 0.05 && Math.abs(v - b) > 0.05); out.push(a, b); return out.sort((u, w) => u - w); };
    const xs = axis(px0, px1), zs = axis(pz0, pz1);
    const pos = [], col = [], lo = new THREE.Color(ctx.shade('TURF', 0.78)), hi = new THREE.Color(ctx.shade('TURF', 1.1)), c = new THREE.Color();
    const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
      if (x0 >= px0 - 1e-6 && x1 <= px1 + 1e-6 && z0 >= pz0 - 1e-6 && z1 <= pz1 + 1e-6) continue; // the hole
      const q = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].map(([x, z]) => [x, h(x, z) - 0.02, z]);
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...q[k]);
      c.copy(lo).lerp(hi, hash(i, j) * 0.8 + (Math.abs(x0) < 22 && Math.abs(z0) < 22 ? 0.2 : 0));
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const turf = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    turf.userData.lookdev = 'terrain'; // the look-dev gym's terrain toggle (#117)
    add(turf, { collide: false, cast: false });
  }
  // Trodden dirt round the open grave (the night plot's dirt plot, cut down to the dig's footprint).
  {
    const ex = 1.3, x0 = px0 - ex, x1 = px1 + ex + 0.6, z0 = pz0 - 1.0, z1 = pz1 + 2.4;
    const strip = (a, b, c2, d) => { const t = new THREE.Mesh(new THREE.PlaneGeometry(b - a, d - c2), W.patch);
      t.rotation.x = -Math.PI / 2; t.position.set((a + b) / 2, 0.004, (c2 + d) / 2); add(t, { collide: false, cast: false }); };
    strip(x0, px0, z0, z1); strip(px1, x1, z0, z1); strip(px0, px1, z0, pz0); strip(px0, px1, pz1, z1);
  }
  // ---- paths: a lighter, trodden dirt ribbon laid on the turf ----
  for (const p of L.paths) {
    const pos = [];
    for (let i = 0; i < p.pts.length - 1; i++) {
      const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 0.5));
      const nx = -(bz - az) / len * p.w / 2, nz = (bx - ax) / len * p.w / 2;
      const ext = i < p.pts.length - 2 ? p.w / 2 : 0; // overlap into the next leg so corners close
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n + (k === n - 1 ? ext / len : 0);
        const P = (t, s) => { const x = ax + (bx - ax) * t + nx * s, z = az + (bz - az) * t + nz * s; return [x, h(x, z) + 0.012, z]; };
        const q = [P(t0, -1), P(t0, 1), P(t1, 1), P(t1, -1)];
        for (const j of [0, 2, 1, 0, 3, 2]) pos.push(...q[j]);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, W.path); m.material.side = THREE.DoubleSide; add(m, { collide: false, cast: false });
  }

  // ---- the wall: stone, in short lengths that follow the ground, coping on top, piers every few metres ----
  const WALL_H = 1.3, WALL_T = 0.5;
  for (const [x0, z0, x1, z1] of L.walls) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 2)), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let k = 0; k < n; k++) {
      const ax = x0 + (x1 - x0) * k / n, az = z0 + (z1 - z0) * k / n, bx = x0 + (x1 - x0) * (k + 1) / n, bz = z0 + (z1 - z0) * (k + 1) / n;
      const cx = (ax + bx) / 2, cz = (az + bz) / 2, y = h(cx, cz), l = len / n + 0.02;
      const [sx, sz] = alongX ? [l, WALL_T] : [WALL_T, l];
      box(sx, WALL_H + 1, sz, W.wall, cx, y + (WALL_H + 1) / 2 - 1, cz);
      box(alongX ? l : WALL_T + 0.14, 0.12, alongX ? WALL_T + 0.14 : l, W.wall, cx, y + WALL_H + 0.06, cz, 0, { collide: false });
      block(cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2, y + WALL_H);
    }
    for (let d = 0; d <= len + 0.01; d += 6) {
      const x = x0 + (x1 - x0) * d / len, z = z0 + (z1 - z0) * d / len, y = h(x, z);
      box(0.7, WALL_H + 1.45, 0.7, W.wall, x, y + (WALL_H + 1.45) / 2 - 1, z, 0, { collide: false });
    }
  }
  if (!L.lychgate) { // gate pillars either side of the gap
    const [gx, gz] = L.gate, half = 1.3;
    for (const s of [-1, 1]) {
      const x = gx + s * (half + 0.1), z = gz, y = h(x, z);
      box(0.8, 2.6, 0.8, W.wall, x, y + 0.8, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.45, 4), W.wall); cap.rotation.y = Math.PI / 4; cap.position.set(x, y + 2.35, z); add(cap, { collide: false });
      block(x - 0.4, x + 0.4, z - 0.4, z + 0.4, y + 2.1);
    }
  }
  if (L.lychgate) { // a timber lychgate over the gap: four posts, tie beams and a steep pitched roof
    const [gx, gz] = L.gate, y = h(gx, gz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(0.2, 2.5, 0.2, W.timber, gx + sx * 1.15, y + 1.25, gz + sz * 0.75, 0, { collide: false });
      block(gx + sx * 1.15 - 0.1, gx + sx * 1.15 + 0.1, gz + sz * 0.75 - 0.1, gz + sz * 0.75 + 0.1, y + 2.5);
    }
    for (const sz of [-1, 1]) box(2.6, 0.18, 0.2, W.timber, gx, y + 2.45, gz + sz * 0.75, 0, { collide: false });
    for (const sx of [-1, 1]) box(0.2, 0.18, 1.7, W.timber, gx + sx * 1.15, y + 2.45, gz, 0, { collide: false });
    roof(gx, y + 2.54, gz, 3.4, 2.4, 1.4, 'x', W.roof);
    box(0.12, 1.3, 0.12, W.timber, gx, y + 3.2, gz, 0, { collide: false }); // king post under the ridge
  }

  // ---- the church ----
  {
    const c = L.church, y = h(c.x, c.z), H = 6, sink = 2.5;
    box(c.len, H + sink, c.wid, W.church, c.x, y + (H - sink) / 2, c.z);
    roof(c.x, y + H, c.z, c.len + 0.4, c.wid + 0.7, 3.6, 'x', W.roof);
    block(c.x - c.len / 2, c.x + c.len / 2, c.z - c.wid / 2, c.z + c.wid / 2, y + H + 3);
    // buttresses and tall dark windows down the south face, a dark door
    const south = c.z + c.wid / 2;
    for (let i = 0; i <= 4; i++) {
      const x = c.x - c.len / 2 + 0.4 + i * (c.len - 0.8) / 4;
      box(0.5, 3.6 + sink, 0.7, W.church, x, y + (3.6 - sink) / 2, south + 0.3, 0, { collide: false });
      if (i < 4) { const wx = x + (c.len - 0.8) / 8; if (Math.abs(wx - (c.x + c.door)) > 1.2) box(0.7, 2.4, 0.08, W.dark, wx, y + 3.2, south + 0.03, 0, { collide: false, cast: false }); }
    }
    box(1.5, 2.6, 0.12, W.dark, c.x + c.door, y + 1.3, south + 0.04, 0, { collide: false, cast: false });
    box(2.2, 3.2, 1.6, W.church, c.x + c.door, y + 1.0, south + 0.75, 0); // porch
    roof(c.x + c.door, y + 2.6, south + 0.75, 2.3, 2.8, 1.2, 'z', W.roof);
    box(1.0, 2.0, 0.1, W.dark, c.x + c.door, y + 1.0, south + 1.56, 0, { collide: false, cast: false });
    // tower at the west end
    const tx = c.x - c.len / 2 - 1.9, TH = c.tower === 'spire' ? 12 : 10;
    box(4, TH + sink, 4, W.church, tx, y + (TH - sink) / 2, c.z);
    block(tx - 2, tx + 2, c.z - 2, c.z + 2, y + TH);
    for (const [ox, oz] of [[0, 2.02], [2.02, 0], [0, -2.02], [-2.02, 0]]) box(ox ? 0.08 : 0.7, 1.6, oz ? 0.08 : 0.7, W.dark, tx + ox, y + TH - 2.2, c.z + oz, 0, { collide: false, cast: false }); // belfry louvres
    if (c.tower === 'spire') {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 4), W.roof); sp.rotation.y = Math.PI / 4; sp.position.set(tx, y + TH + 4, c.z); add(sp);
    } else {
      box(4.3, 0.4, 4.3, W.church, tx, y + TH + 0.2, c.z, 0, { collide: false });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.8, 1.0, 0.8, W.church, tx + sx * 1.75, y + TH + 0.9, c.z + sz * 1.75, 0, { collide: false });
    }
  }

  // ---- 19 closed graves: a low earth mound (or sunken turf on B's old graves) and a headstone at the head (west) end ----
  for (const [x, z, kind, lean, yaw] of L.graves) {
    const y = h(x, z), old = !!L.slope;
    const mound = box(1.8, 0.3, 0.75, old ? M.turf : W.mound, x, y - 0.15 + (old ? 0.05 : 0.11), z, yaw, { collide: false, cast: false });
    if (old) mound.material = T('turf', 'TURF', 0.7);
    const hx = x - Math.cos(yaw) * 1.12, hz = z + Math.sin(yaw) * 1.12;
    headstone(kind, hx, h(hx, hz), hz, Math.PI / 2 + yaw, lean);
  }
  function headstone(kind, x, y, z, ry, lean) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(0, ry, 0);
    const s = new THREE.Group(); s.rotation.x = lean; g.add(s); scene.add(g);
    const st = M.stone, o = { collide: true };
    let top = 1;
    if (kind === 0) { // round-topped slab
      box(0.7, 0.75, 0.14, st, 0, 0.3, 0, 0, o, s);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.14, 12, 1, false, Math.PI / 2, Math.PI), st);
      t.rotation.x = Math.PI / 2; t.position.y = 0.675; add(t, {}, s); top = 1.05;
    } else if (kind === 1) { // cross
      box(0.16, 1.25, 0.14, st, 0, 0.55, 0, 0, o, s); box(0.62, 0.15, 0.14, st, 0, 0.9, 0, 0, o, s); top = 1.2;
    } else if (kind === 2) { // squat obelisk
      box(0.6, 0.3, 0.6, st, 0, 0.15, 0, 0, o, s);
      cyl(0.12 * Math.SQRT2, 0.26 * Math.SQRT2, 1.5, st, 0, 1.05, 0, 4, o, s); cyl(0, 0.17 * Math.SQRT2, 0.25, st, 0, 1.92, 0, 4, o, s); top = 2;
    } else if (kind === 3) { // thin slab
      box(0.6, 0.95, 0.1, st, 0, 0.4, 0, 0, o, s); top = 0.9;
    } else if (kind === 4) { // plain square-shouldered slab
      box(0.6, 0.85, 0.12, st, 0, 0.36, 0, 0, o, s); box(0.66, 0.06, 0.16, st, 0, 0.8, 0, 0, { collide: false }, s); top = 0.85;
    } else { // table tomb: a stone chest over the grave's head half
      box(0.95, 0.75, 1.5, st, 0, 0.32, 0.75, 0, o, s); box(1.1, 0.08, 1.65, st, 0, 0.73, 0.75, 0, { collide: false }, s); top = 0.8;
    }
    box(0.85, 0.2, 0.32, st, 0, 0.0, 0, 0, { collide: false }, g); // footing, half in the ground
    const r = kind === 2 ? 0.42 : 0.36;
    if (kind === 5) block(x - 0.1, x + 1.6, z - 0.55, z + 0.55, y + top); else block(x - r, x + r, z - r, z + r, y + top);
  }

  // ---- trees: dark conifers, round yews, bare old trees (tagged for the look-dev gym's trees toggle, #117) ----
  const before = new Set(scene.children);
  for (const [x, z, kind, s] of L.trees) {
    const y = h(x, z);
    if (kind === 'conifer') {
      cyl(0.14 * s, 0.22 * s, 1.4 * s, W.bark, x, y + 0.6 * s, z, 6);
      for (let i = 0; i < 3; i++) { const cone = new THREE.Mesh(new THREE.ConeGeometry((1.7 - i * 0.45) * s, 2.4 * s, 7), W.needles); cone.position.set(x, y + (1.9 + i * 1.3) * s, z); cone.rotation.y = i * 0.6; add(cone, { collide: false }); }
    } else if (kind === 'yew') {
      cyl(0.25 * s, 0.35 * s, 1.4 * s, W.bark, x, y + 0.6 * s, z, 6);
      for (const [ox, oy, oz, r] of [[0, 2.2, 0, 1.7], [0.7, 1.7, 0.4, 1.2], [-0.6, 1.8, -0.5, 1.25], [0.1, 3.2, -0.1, 1.15]]) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), W.yew); b.position.set(x + ox * s, y + oy * s, z + oz * s); b.scale.y = 0.85; add(b, { collide: false });
      }
    } else { // bare: a crooked trunk and a few limbs
      const t = cyl(0.12 * s, 0.26 * s, 4.2 * s, W.bark, x, y + 1.9 * s, z, 6); t.rotation.z = 0.06;
      for (const [a, e, l, yy] of [[0.3, 0.7, 1.9, 2.6], [2.2, 0.6, 1.6, 3.1], [4.1, 0.8, 1.5, 2.2], [5.3, 0.5, 1.2, 3.6], [1.2, 0.35, 1.3, 3.9]]) {
        const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.09 * s, l * s, 5), W.bark);
        const dir = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
        limb.position.set(x, y + yy * s, z).addScaledVector(dir, l * s / 2); limb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); add(limb, { collide: false });
      }
    }
    const r = (kind === 'yew' ? 0.4 : 0.3) * s;
    block(x - r, x + r, z - r, z + r, y + 4 * s);
  }

  for (const o of scene.children) if (!before.has(o)) o.userData.lookdev = 'trees';
  // A steep pitched roof: ridge along 'x' or 'z', length along the ridge, span across it, rise above the eaves.
  function roof(x, y, z, length, span, rise, along, m) {
    const sh = new THREE.Shape(); sh.moveTo(-span / 2, 0); sh.lineTo(span / 2, 0); sh.lineTo(0, rise); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: length, bevelEnabled: false }); g.translate(0, 0, -length / 2);
    const r = new THREE.Mesh(g, m); r.position.set(x, y, z); if (along === 'x') r.rotation.y = Math.PI / 2; add(r, { collide: false });
    return r;
  }
  return { heightAt: h, count: L.graves.length + 1 };
}
