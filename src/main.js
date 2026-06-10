import * as THREE from 'three';
import { createWorld, terrainHeight } from './world.js';
import { loadCharacter } from './character.js';
import { CharacterController } from './controller.js';

const container = document.querySelector('#app');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);

const world = createWorld(scene);

const SPAWN = new THREE.Vector3(0, 0, 30);
SPAWN.y = terrainHeight(SPAWN.x, SPAWN.z);

const character = await loadCharacter();
character.root.position.copy(SPAWN);
character.root.rotation.y = Math.PI; // face the lake
scene.add(character.root);
const controller = new CharacterController(character);

// Temporary fixed view of the character until the chase camera lands (M5).
camera.position.set(SPAWN.x + 3, SPAWN.y + 2.2, SPAWN.z + 4.5);
camera.lookAt(SPAWN.x, SPAWN.y + 1.2, SPAWN.z);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  controller.update(dt, camera);
  world.water.userData.timeUniform.value += dt;
  renderer.render(scene, camera);
});
