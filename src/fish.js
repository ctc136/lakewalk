// Lake fish: every few seconds one low-poly fish arcs out of the water at a
// random point, nose following its velocity, with a ring + droplet splash on
// re-entry. One pooled fish mesh and one splash rig, reused per jump.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, WATER_LEVEL } from './world.js';
import { FISH } from './config.js';

function fishGeometry() {
  // Stretched octahedron body + triangular tail, ~0.8 long, nose at +x.
  const body = new THREE.OctahedronGeometry(0.18, 0);
  body.scale(2.2, 0.9, 0.6);
  const tail = new THREE.ConeGeometry(0.14, 0.28, 4).toNonIndexed();
  tail.rotateZ(Math.PI / 2);
  tail.translate(-0.48, 0, 0);
  const geo = BufferGeometryUtils.mergeGeometries([body, tail]);
  geo.computeVertexNormals();
  return geo;
}

export class FishSystem {
  constructor(scene) {
    this.fish = new THREE.Mesh(
      fishGeometry(),
      new THREE.MeshStandardMaterial({
        color: 0xc8dcec,
        flatShading: true,
        roughness: 0.25,
        metalness: 0.6,
        emissive: 0x223544, // slight lift so the flank reads against dark water
      })
    );
    this.fish.castShadow = true;
    this.fish.visible = false;
    scene.add(this.fish);

    // Splash ring: flat ring scaled up and faded out on entry.
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.5, 24),
      new THREE.MeshBasicMaterial({
        color: 0xdfeefa,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    scene.add(this.ring);

    // Droplets: a small Points cloud given radial velocities per splash.
    const n = FISH.splashParticles;
    this.dropVel = new Float32Array(n * 3);
    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.drops = new THREE.Points(
      dropGeo,
      new THREE.PointsMaterial({
        color: 0xe8f4fc,
        size: 0.09,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    this.drops.visible = false;
    scene.add(this.drops);

    this.state = 'waiting';
    this.timer = this._interval();
    this.jumpT = 0;
    this.splashT = 0;
    this.origin = new THREE.Vector3();
    this.dir = new THREE.Vector2();
    this.lastSpawn = { x: 0, z: 0, ground: 0 }; // exposed for verification
  }

  _interval() {
    return FISH.intervalMin + Math.random() * (FISH.intervalMax - FISH.intervalMin);
  }

  _startJump() {
    // Random lake point; the spawn annulus is well inside the shoreline, but
    // verify against the terrain anyway (and re-roll on the off chance).
    for (let tries = 0; tries < 10; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = FISH.spawnRadiusMin + Math.random() * (FISH.spawnRadiusMax - FISH.spawnRadiusMin);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const ground = terrainHeight(x, z);
      if (ground < WATER_LEVEL - 0.6) {
        this.origin.set(x, WATER_LEVEL, z);
        this.lastSpawn = { x, z, ground };
        break;
      }
    }
    const heading = Math.random() * Math.PI * 2;
    this.dir.set(Math.cos(heading), Math.sin(heading));
    this.state = 'jumping';
    this.jumpT = 0;
    this.fish.visible = true;
  }

  _startSplash(x, z) {
    this.state = 'splash';
    this.splashT = 0;
    this.ring.position.set(x, WATER_LEVEL + 0.03, z);
    this.ring.scale.setScalar(1);
    this.ring.material.opacity = 0.85;
    this.ring.visible = true;
    const pos = this.drops.geometry.attributes.position.array;
    for (let i = 0; i < FISH.splashParticles; i++) {
      pos[i * 3] = x;
      pos[i * 3 + 1] = WATER_LEVEL;
      pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2;
      const v = 0.6 + Math.random() * 1.4;
      this.dropVel[i * 3] = Math.cos(a) * v * 0.5;
      this.dropVel[i * 3 + 1] = 1.2 + Math.random() * 1.6;
      this.dropVel[i * 3 + 2] = Math.sin(a) * v * 0.5;
    }
    this.drops.material.opacity = 0.9;
    this.drops.visible = true;
  }

  update(dt) {
    if (this.state === 'waiting') {
      this.timer -= dt;
      if (this.timer <= 0) this._startJump();
    } else if (this.state === 'jumping') {
      this.jumpT += dt;
      const t = this.jumpT;
      const v0 = FISH.jumpSpeed;
      const g = FISH.gravity;
      const y = WATER_LEVEL + v0 * t - 0.5 * g * t * t;
      const drift = 0.9 * t;
      const x = this.origin.x + this.dir.x * drift;
      const z = this.origin.z + this.dir.y * drift;
      const vy = v0 - g * t;
      this.fish.position.set(x, y, z);
      // Nose along velocity: heading from drift dir, pitch from vy.
      this.fish.rotation.set(0, Math.atan2(-this.dir.y, this.dir.x), Math.atan2(vy, 0.9));
      if (y <= WATER_LEVEL && vy < 0) {
        this.fish.visible = false;
        this._startSplash(x, z);
        this.timer = this._interval();
      }
    } else if (this.state === 'splash') {
      this.splashT += dt;
      const k = this.splashT / 0.7;
      if (k >= 1) {
        this.state = 'waiting';
        this.ring.visible = false;
        this.drops.visible = false;
      } else {
        this.ring.scale.setScalar(1 + k * 5);
        this.ring.material.opacity = 0.85 * (1 - k);
        const pos = this.drops.geometry.attributes.position.array;
        for (let i = 0; i < FISH.splashParticles; i++) {
          pos[i * 3] += this.dropVel[i * 3] * dt;
          pos[i * 3 + 1] += this.dropVel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += this.dropVel[i * 3 + 2] * dt;
          this.dropVel[i * 3 + 1] -= 6 * dt;
        }
        this.drops.geometry.attributes.position.needsUpdate = true;
        this.drops.material.opacity = 0.9 * (1 - k * k);
      }
    }
  }
}
