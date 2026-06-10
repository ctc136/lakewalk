// Wind-blown meadow grass: one InstancedMesh of tapered blades in a square
// window that follows the player. Each blade owns a fixed lattice offset and
// wraps in window-size steps as the player moves (the jump happens outside
// the fade radius, so edges never pop). Wind sway and distance fade run in
// the vertex shader; placement/masking runs on the CPU against the analytic
// terrain.
import * as THREE from 'three';
import { terrainHeight, terrainNormal } from './world.js';
import { mulberry32 } from './noise.js';
import { GRASS } from './config.js';

const WINDOW = GRASS.radius * 2; // wrap period

function bladeGeometry() {
  const h = GRASS.bladeHeight;
  const w = 0.032;
  // Tapered blade with a slight baked forward bend: 2 quads + tip triangle.
  const positions = new Float32Array([
    -w, 0, 0,      w, 0, 0,
    -w * 0.6, h * 0.55, 0.02,  w * 0.6, h * 0.55, 0.02,
    0, h, 0.06,
  ]);
  const colors = new Float32Array([
    0.55, 0.62, 0.4,  0.55, 0.62, 0.4, // dimmer base
    0.8, 0.88, 0.62,  0.8, 0.88, 0.62,
    1.0, 1.05, 0.8, // bright tip
  ]);
  const heightFrac = new Float32Array([0, 0, 0.55, 0.55, 1]);
  const index = [0, 1, 2, 2, 1, 3, 2, 3, 4];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aHeight', new THREE.BufferAttribute(heightFrac, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function acceptsGrass(x, z) {
  const y = terrainHeight(x, z);
  if (y < GRASS.minGroundY || y > GRASS.maxGroundY) return false;
  if (1 - terrainNormal(x, z).y > GRASS.maxSlope) return false;
  return true;
}

export class GrassField {
  constructor(scene, playerPos) {
    const count = GRASS.count;
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      color: 0x6a8f3c,
    });

    this.timeUniform = { value: 0 };
    this.playerUniform = { value: new THREE.Vector3() };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.uniforms.uPlayer = this.playerUniform;
      shader.uniforms.uRadius = { value: GRASS.radius };
      shader.uniforms.uFadeStart = { value: GRASS.fadeStart };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec3 uPlayer;
          uniform float uRadius;
          uniform float uFadeStart;
          attribute float aHeight;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            // Distance fade: shrink blades to the ground near the window edge.
            float d = distance(ipos.xz, uPlayer.xz);
            float fade = 1.0 - smoothstep(uRadius * uFadeStart, uRadius * 0.98, d);
            transformed *= fade;
            // Wind: tip-weighted sway, gusts drifting across the field.
            float bend = aHeight * aHeight;
            float gust = 0.6 + 0.4 * sin(uTime * 0.5 + ipos.x * 0.05 + ipos.z * 0.07);
            float sway = sin(uTime * ${GRASS.windFrequency.toFixed(2)} + ipos.x * 0.8 + ipos.z * 0.6);
            float swayZ = cos(uTime * ${(GRASS.windFrequency * 0.83).toFixed(2)} + ipos.x * 0.5 - ipos.z * 0.9);
            transformed.x += bend * gust * sway * ${GRASS.windStrength.toFixed(2)};
            transformed.z += bend * gust * swayZ * ${(GRASS.windStrength * 0.6).toFixed(2)};
          }`
        );
    };

    this.mesh = new THREE.InstancedMesh(bladeGeometry(), mat, count);
    this.mesh.name = 'grass';
    this.mesh.frustumCulled = false; // window follows the player; always visible
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;

    // Fixed lattice offsets in [-R, R)²; per-instance style params.
    const rng = mulberry32(90210);
    this.offsetX = new Float32Array(count);
    this.offsetZ = new Float32Array(count);
    this.scaleOf = new Float32Array(count);
    this.cosR = new Float32Array(count);
    this.sinR = new Float32Array(count);
    // Current wrapped tile index per instance, to detect boundary crossings.
    this.tileX = new Int32Array(count).fill(0x7fffffff);
    this.tileZ = new Int32Array(count).fill(0x7fffffff);
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      this.offsetX[i] = (rng() - 0.5) * WINDOW;
      this.offsetZ[i] = (rng() - 0.5) * WINDOW;
      this.scaleOf[i] = 1 - GRASS.bladeHeightJitter * rng();
      const rot = rng() * Math.PI * 2;
      this.cosR[i] = Math.cos(rot);
      this.sinR[i] = Math.sin(rot);
      color.setHSL(0.25 + rng() * 0.06, 0.45 + rng() * 0.2, 0.42 + rng() * 0.12);
      this.mesh.setColorAt(i, color);
    }
    this.mesh.instanceColor.needsUpdate = true;

    this.update(0, playerPos, true);
    scene.add(this.mesh);
  }

  update(dt, playerPos, force = false) {
    this.timeUniform.value += dt;
    this.playerUniform.value.copy(playerPos);

    const arr = this.mesh.instanceMatrix.array;
    let dirty = false;
    for (let i = 0; i < this.offsetX.length; i++) {
      // Which copy of this blade's lattice point is nearest the player?
      const tx = Math.round((playerPos.x - this.offsetX[i]) / WINDOW);
      const tz = Math.round((playerPos.z - this.offsetZ[i]) / WINDOW);
      if (!force && tx === this.tileX[i] && tz === this.tileZ[i]) continue;
      this.tileX[i] = tx;
      this.tileZ[i] = tz;
      const x = this.offsetX[i] + tx * WINDOW;
      const z = this.offsetZ[i] + tz * WINDOW;
      const s = acceptsGrass(x, z) ? this.scaleOf[i] : 0;
      const c = this.cosR[i] * s;
      const n = this.sinR[i] * s;
      const y = s > 0 ? terrainHeight(x, z) - 0.02 : -100;
      const o = i * 16;
      // Column-major TRS with rotation about Y and uniform scale.
      arr[o] = c;      arr[o + 1] = 0;  arr[o + 2] = -n; arr[o + 3] = 0;
      arr[o + 4] = 0;  arr[o + 5] = s;  arr[o + 6] = 0;  arr[o + 7] = 0;
      arr[o + 8] = n;  arr[o + 9] = 0;  arr[o + 10] = c; arr[o + 11] = 0;
      arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
