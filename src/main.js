import * as THREE from 'three';
import { createWorld, terrainHeight } from './world.js';
import { loadCharacter } from './character.js';
import { CharacterController } from './controller.js';
import { ThirdPersonCamera } from './camera.js';
import { createDressing } from './dressing.js';
import { createHUD } from './hud.js';
import { createPostPipeline } from './postfx.js';
import { GrassField } from './grass.js';
import { POST } from './config.js';

const container = document.querySelector('#app');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft removed in r184; soften via shadow.radius
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = POST.exposure;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);

const world = createWorld(scene);
createDressing(scene);
createHUD();

const SPAWN = new THREE.Vector3(0, 0, 30);
SPAWN.y = terrainHeight(SPAWN.x, SPAWN.z);

const character = await loadCharacter();
character.root.position.copy(SPAWN);
character.root.rotation.y = Math.PI; // face the lake
scene.add(character.root);
const controller = new CharacterController(character);
const grass = new GrassField(scene, character.root.position);
const cameraRig = new ThirdPersonCamera(camera, character.root, renderer.domElement);
cameraRig.update(0); // place the camera before first render

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (post) post.setSize(window.innerWidth, window.innerHeight);
});

const usePost = POST.enabled && new URLSearchParams(location.search).get('nopost') !== '1';
const post = usePost ? createPostPipeline(renderer, scene, camera) : null;

// Perf probe for the verification harness (negligible cost; ships fine).
window.__lakewalk = { renderer, scene, post };

// With the composer, every pass is its own renderer.render() and info would
// reset per pass; reset manually once per frame so stats cover the frame.
renderer.info.autoReset = false;

const timer = new THREE.Timer(); // THREE.Clock is deprecated in r184
renderer.setAnimationLoop(() => {
  renderer.info.reset();
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  controller.update(dt, camera);
  cameraRig.update(dt);
  // Keep the shadow frustum centered on the player so shadows never run out.
  const p = character.root.position;
  world.sun.position.set(p.x + 60, p.y + 55, p.z + 35);
  world.sun.target.position.copy(p);
  world.water.userData.timeUniform.value += dt;
  grass.update(dt, character.root.position);
  if (post) post.render();
  else renderer.render(scene, camera);
});
