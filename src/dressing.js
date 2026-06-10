// Scene dressing: instanced low-poly pines and rocks scattered with a seeded
// PRNG so placement is stable. One merged geometry per prop type keeps it to
// two draw calls for ~640 props.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, terrainNormal, WATER_LEVEL } from './world.js';
import { mulberry32, fbm } from './noise.js';

const TREE_COUNT = 600;
const ROCK_COUNT = 48;

function paint(geo, color) {
  const c = new THREE.Color(color);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

// A single pine: faceted trunk + three foliage cones, merged, ~1 unit wide,
// ~3.2 units tall, origin at the trunk base.
function pineGeometry() {
  const trunk = paint(new THREE.CylinderGeometry(0.09, 0.13, 0.9, 5), 0x6e4a2f);
  trunk.translate(0, 0.45, 0);
  const tiers = [];
  const tierSpec = [
    [0.78, 1.15, 0.85],
    [0.6, 1.0, 1.55],
    [0.42, 0.85, 2.2],
  ];
  for (const [radius, height, y] of tierSpec) {
    const cone = paint(new THREE.ConeGeometry(radius, height, 6), 0x2e5530);
    cone.translate(0, y + height / 2, 0);
    tiers.push(cone);
  }
  return BufferGeometryUtils.mergeGeometries([trunk, ...tiers]);
}

function rockGeometry() {
  const geo = paint(new THREE.IcosahedronGeometry(0.5, 0), 0x8a857d);
  geo.scale(1.3, 0.75, 1);
  return geo;
}

function scatter(mesh, count, rng, accept, placeScale, positionsOut) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let placed = 0;
  let guard = 0;
  while (placed < count && guard++ < count * 60) {
    const a = rng() * Math.PI * 2;
    const r = 24 + (130 - 24) * Math.sqrt(rng());
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = terrainHeight(x, z);
    const slope = 1 - terrainNormal(x, z).y;
    if (!accept(x, z, y, slope, rng)) continue;
    const s = placeScale(rng);
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, y - 0.05, z), q, new THREE.Vector3(s, s * (0.9 + rng() * 0.25), s));
    mesh.setMatrixAt(placed, m);
    // Subtle per-instance tint variation.
    col.setHSL(0, 0, 0.92 + rng() * 0.16);
    mesh.setColorAt(placed, col);
    if (positionsOut) positionsOut.push({ x, z, r: s * 0.45 });
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return placed;
}

export function createDressing(scene) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
  });

  const trees = new THREE.InstancedMesh(pineGeometry(), mat, TREE_COUNT);
  trees.castShadow = true;
  trees.receiveShadow = false;
  trees.name = 'trees';
  const treeRng = mulberry32(1337);
  const treePositions = [];
  scatter(
    trees,
    TREE_COUNT,
    treeRng,
    (x, z, y, slope, rng) => {
      if (y < WATER_LEVEL + 0.7 || y > 21) return false; // not in water/sand, not in rock/snow
      if (slope > 0.45) return false;
      // Forest clumping: FBM density mask keeps clearings open.
      return rng() < 0.35 + 0.65 * Math.max(0, fbm(x * 0.03 + 51, z * 0.03 - 12, 3));
    },
    (rng) => 0.8 + rng() * 0.7,
    treePositions
  );
  scene.add(trees);

  const rocks = new THREE.InstancedMesh(rockGeometry(), mat, ROCK_COUNT);
  rocks.castShadow = true;
  rocks.name = 'rocks';
  const rockRng = mulberry32(4242);
  scatter(
    rocks,
    ROCK_COUNT,
    rockRng,
    (x, z, y, slope) => y > WATER_LEVEL - 0.3 && y < 26 && slope < 0.6,
    (rng) => 0.5 + rng() * 1.6
  );
  scene.add(rocks);

  return { trees, rocks, treePositions };
}
