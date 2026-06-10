// The alpine bowl: procedural low-poly terrain with a lake at the center,
// gradient sky dome, fog, and a sun/sky light rig with soft shadows.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { fbm } from './noise.js';
import { SKY } from './config.js';

export const WORLD_RADIUS = 150;
export const WATER_LEVEL = 0;
export const LAKE_RADIUS = 21; // approximate shoreline distance from origin

const TERRAIN_SIZE = 320;
const TERRAIN_SEGMENTS = 170;

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Single source of truth for ground height. Everything that touches the
// ground (terrain mesh, character, trees, rocks, camera) uses this.
export function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  // Bowl profile: lake bed at -3, shore crossing y=0 near d~20, rising rim.
  let h = -3 + 9 * smoothstep(8, 38, d);
  h += 36 * Math.pow(smoothstep(60, WORLD_RADIUS, d), 1.6);
  // Rolling-hill noise, faded out near the lake so the shore stays clean.
  h += 5.5 * fbm(x * 0.022, z * 0.022, 4) * smoothstep(16, 50, d);
  // Craggy mountain noise toward the rim.
  h += 13 * fbm(x * 0.012 + 31.7, z * 0.012 - 17.3, 5) * smoothstep(65, WORLD_RADIUS, d);
  // Fine surface detail everywhere on land, for the faceted look.
  h += 0.8 * fbm(x * 0.09 + 7.7, z * 0.09 - 3.1, 2) * smoothstep(17, 26, d);
  return h;
}

// Approximate ground normal via central differences (used for slope checks).
export function terrainNormal(x, z, eps = 0.6) {
  const hl = terrainHeight(x - eps, z);
  const hr = terrainHeight(x + eps, z);
  const hd = terrainHeight(x, z - eps);
  const hu = terrainHeight(x, z + eps);
  const n = new THREE.Vector3(hl - hr, 2 * eps, hd - hu);
  return n.normalize();
}

const COLOR_SAND = new THREE.Color(0xc9b489);
const COLOR_GRASS_A = new THREE.Color(0x4e7a3a);
const COLOR_GRASS_B = new THREE.Color(0x6b8f48);
const COLOR_ROCK = new THREE.Color(0x77716a);
const COLOR_SNOW = new THREE.Color(0xeef2f5);
const COLOR_BED = new THREE.Color(0x55624f);

function colorAt(x, z, y, slope) {
  const c = new THREE.Color();
  if (y < WATER_LEVEL - 0.2) {
    c.copy(COLOR_BED);
  } else if (y < WATER_LEVEL + 0.9) {
    c.copy(COLOR_SAND);
  } else {
    const grassMix = 0.5 + 0.5 * fbm(x * 0.08, z * 0.08, 2);
    c.copy(COLOR_GRASS_A).lerp(COLOR_GRASS_B, grassMix);
    // Meadow mottling: high-frequency tone variation so bare terrain beyond
    // the grass-blade window doesn't read as a flat green sheet.
    const mottle = fbm(x * 0.35 + 11.3, z * 0.35 - 4.7, 2);
    c.offsetHSL(mottle * 0.015, mottle * 0.06, mottle * 0.045);
    // Rock takes over on steep faces and at altitude.
    const rockiness = Math.max(smoothstep(0.45, 0.75, slope), smoothstep(14, 24, y));
    c.lerp(COLOR_ROCK, rockiness);
    const snowiness = smoothstep(26, 34, y) * (1 - smoothstep(0.75, 0.95, slope));
    c.lerp(COLOR_SNOW, snowiness);
  }
  return c;
}

export function createTerrain() {
  let geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i)));
  }
  // Non-indexed + per-face color for the faceted low-poly look.
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    va.fromBufferAttribute(p, i);
    vb.fromBufferAttribute(p, i + 1);
    vc.fromBufferAttribute(p, i + 2);
    const cx = (va.x + vb.x + vc.x) / 3;
    const cy = (va.y + vb.y + vc.y) / 3;
    const cz = (va.z + vb.z + vc.z) / 3;
    const n = terrainNormal(cx, cz);
    const slope = 1 - n.y;
    const col = colorAt(cx, cz, cy, slope);
    for (let j = 0; j < 3; j++) {
      colors[(i + j) * 3] = col.r;
      colors[(i + j) * 3 + 1] = col.g;
      colors[(i + j) * 3 + 2] = col.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1.0,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

// Animated low-poly water: gentle vertex waves + two-tone depth color,
// driven by a time uniform patched into MeshStandardMaterial.
export function createWater() {
  const geo = new THREE.CircleGeometry(LAKE_RADIUS + 13, 64, 0, Math.PI * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2f6e8d,
    roughness: 0.3,
    metalness: 0.1,
    transparent: true,
    opacity: 0.9,
  });
  const timeUniform = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nvarying vec3 vWavePos;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wx = position.x * 0.55 + uTime * 1.1;
        float wz = position.z * 0.62 - uTime * 0.9;
        transformed.y += 0.06 * sin(wx) * cos(wz) + 0.04 * sin(wz * 1.7 + uTime * 1.6);
        vWavePos = transformed;`
      );
    // Recompute a wobbled normal in the fragment stage for moving glints.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nvarying vec3 vWavePos;'
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        float nx = sin(vWavePos.x * 1.4 + uTime * 1.3) * 0.5
                 + sin(vWavePos.z * 2.3 - uTime * 0.8 + sin(vWavePos.x * 0.9) * 2.0) * 0.35
                 + sin((vWavePos.x + vWavePos.z) * 3.1 + uTime * 1.9) * 0.2;
        float nz = cos(vWavePos.z * 1.7 + uTime * 1.1) * 0.5
                 + cos(vWavePos.x * 2.1 + uTime * 0.7 + sin(vWavePos.z * 0.8) * 2.0) * 0.35
                 + cos((vWavePos.x - vWavePos.z) * 2.7 - uTime * 1.5) * 0.2;
        normal = normalize(normal + vec3(nx, 0.0, nz) * 0.08);`
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  mesh.name = 'water';
  mesh.userData.timeUniform = timeUniform;
  return mesh;
}

// Sun direction shared by the directional light offset (60, 55, 35) and the
// physical sky, so the sky's sun disc sits where the light comes from.
export const SUN_DIR = new THREE.Vector3(60, 55, 35).normalize();

export function createSky() {
  const sky = new Sky();
  sky.scale.setScalar(900); // must stay inside the camera far plane (1000)
  const u = sky.material.uniforms;
  u.turbidity.value = SKY.turbidity;
  u.rayleigh.value = SKY.rayleigh;
  u.mieCoefficient.value = SKY.mieCoefficient;
  u.mieDirectionalG.value = SKY.mieDirectionalG;
  u.sunPosition.value.copy(SUN_DIR);
  sky.name = 'sky';
  return sky;
}

export function createLights() {
  const group = new THREE.Group();
  const hemi = new THREE.HemisphereLight(0xbcd7ee, 0x57624e, 0.9);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
  sun.position.set(60, 55, 35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.left = -55;
  sun.shadow.camera.right = 55;
  sun.shadow.camera.top = 55;
  sun.shadow.camera.bottom = -55;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4; // PCF blur — replaces removed PCFSoftShadowMap
  group.add(sun);
  group.add(sun.target);
  group.userData.sun = sun;
  return group;
}

export function createWorld(scene) {
  scene.fog = new THREE.Fog(0xcfdfe9, 70, 320);
  const terrain = createTerrain();
  const water = createWater();
  const sky = createSky();
  const lights = createLights();
  scene.add(terrain, water, sky, lights);
  return { terrain, water, sky, lights, sun: lights.userData.sun };
}
