// Cartoon effects: puff-of-smoke poofs (expanding fading blobs) and the
// comic bonk squash applied to a tagged villager before it vanishes.
import * as THREE from 'three';

const PUFFS_PER_POOF = 12;
const POOF_POOL = 3;
const POOF_LIFE = 0.65;

class Poof {
  constructor(scene) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.16, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xf2f4f6, transparent: true, opacity: 0.95, depthWrite: false }),
      PUFFS_PER_POOF
    );
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.vel = [];
    this.base = [];
    this.t = Infinity;
    const color = new THREE.Color();
    for (let i = 0; i < PUFFS_PER_POOF; i++) {
      color.setScalar(0.85 + Math.random() * 0.15);
      this.mesh.setColorAt(i, color);
    }
  }

  spawn(pos) {
    this.t = 0;
    this.vel.length = 0;
    this.base.length = 0;
    for (let i = 0; i < PUFFS_PER_POOF; i++) {
      const a = (i / PUFFS_PER_POOF) * Math.PI * 2 + Math.random() * 0.5;
      const r = 0.15 + Math.random() * 0.35;
      this.base.push(new THREE.Vector3(pos.x + Math.cos(a) * r, pos.y + 0.5 + Math.random() * 0.8, pos.z + Math.sin(a) * r));
      this.vel.push(new THREE.Vector3(Math.cos(a) * (0.8 + Math.random()), 0.6 + Math.random() * 0.9, Math.sin(a) * (0.8 + Math.random())));
    }
    this.mesh.visible = true;
  }

  update(dt) {
    if (this.t >= POOF_LIFE) return;
    this.t += dt;
    const k = Math.min(1, this.t / POOF_LIFE);
    const m = new THREE.Matrix4();
    const scale = (0.7 + k * 1.8) * (1 - k * 0.3);
    for (let i = 0; i < PUFFS_PER_POOF; i++) {
      this.base[i].addScaledVector(this.vel[i], dt);
      this.vel[i].y -= 1.2 * dt; // gentle settle
      m.makeScale(scale, scale, scale);
      m.setPosition(this.base[i]);
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.material.opacity = 0.95 * (1 - k * k);
    if (k >= 1) this.mesh.visible = false;
  }
}

export class Effects {
  constructor(scene) {
    this.poofs = Array.from({ length: POOF_POOL }, () => new Poof(scene));
    this.next = 0;
    // Bonk animations: { root, t } — squash, stretch, shrink to nothing.
    this.bonks = [];
  }

  poof(pos) {
    this.poofs[this.next].spawn(pos);
    this.next = (this.next + 1) % POOF_POOL;
  }

  bonk(root, onDone) {
    this.bonks.push({ root, t: 0, onDone });
  }

  // Abort in-flight animations (restart): restore scales, hide puffs.
  reset() {
    for (const b of this.bonks) b.root.scale.setScalar(1);
    this.bonks.length = 0;
    for (const p of this.poofs) {
      p.t = Infinity;
      p.mesh.visible = false;
    }
  }

  update(dt) {
    for (const p of this.poofs) p.update(dt);
    for (let i = this.bonks.length - 1; i >= 0; i--) {
      const b = this.bonks[i];
      b.t += dt;
      const T = 0.45;
      const k = Math.min(1, b.t / T);
      if (k < 0.4) {
        // Squash flat...
        const s = k / 0.4;
        b.root.scale.set(1 + s * 0.5, Math.max(0.15, 1 - s * 0.85), 1 + s * 0.5);
      } else {
        // ...then shrink away.
        const s = 1 - (k - 0.4) / 0.6;
        b.root.scale.setScalar(Math.max(0.001, s) * 0.9);
      }
      if (k >= 1) {
        b.root.visible = false;
        b.root.scale.setScalar(1);
        this.bonks.splice(i, 1);
        if (b.onDone) b.onDone();
      }
    }
  }
}
