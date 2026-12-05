// Client-side view of a ragdoll: one greybox mesh per part, posed from a snapshot.
import * as THREE from 'three';
import { PARTS } from './ragdoll.js';

export class RagdollView {
  /** opts: { color, material, headMaterial } — pass materials to match a scene's palette. */
  constructor(scene, opts = {}) {
    if (typeof opts === 'number') opts = { color: opts };
    this.group = new THREE.Group();
    this.meshes = [];
    const mat = opts.material || new THREE.MeshStandardMaterial({ color: opts.color ?? 0xb9a58a, roughness: 0.9 });
    const headMat = opts.headMaterial || new THREE.MeshStandardMaterial({ color: 0xd8c8b0, roughness: 0.9 });
    for (const p of opts.parts || PARTS) {
      let geo;
      if (p.shape.box) geo = new THREE.BoxGeometry(p.shape.box[0] * 2, p.shape.box[1] * 2, p.shape.box[2] * 2);
      else if (p.shape.capsule) geo = new THREE.CapsuleGeometry(p.shape.capsule[1], p.shape.capsule[0] * 2, 4, 10);
      else geo = new THREE.SphereGeometry(p.shape.ball, 14, 10);
      const m = new THREE.Mesh(geo, p.name === 'head' ? headMat : mat);
      m.castShadow = true; m.receiveShadow = true;
      m.userData.partName = p.name;
      this.group.add(m);
      this.meshes.push(m);
    }
    this.material = mat;
    scene.add(this.group);
  }

  apply(snapshot) {
    snapshot.parts.forEach((s, i) => {
      const m = this.meshes[i];
      m.position.set(s[0], s[1], s[2]);
      m.quaternion.set(s[3], s[4], s[5], s[6]);
    });
  }


}
