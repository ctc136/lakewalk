import * as THREE from 'three';
import { createWorld, terrainHeight } from './world.js';
import { loadCharacter } from './character.js';
import { CharacterController } from './controller.js';
import { ThirdPersonCamera } from './camera.js';
import { createDressing } from './dressing.js';
import { createHUD } from './hud.js';
import { createPostPipeline } from './postfx.js';
import { GrassField } from './grass.js';
import { createVillagers } from './npc.js';
import { FishSystem } from './fish.js';
import { Game } from './game.js';
import { Effects } from './effects.js';
import { loadHunter } from './hunter.js';
import { GAME } from './config.js';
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
const dressing = createDressing(scene);
createHUD();

const SPAWN = new THREE.Vector3(0, 0, 30);
SPAWN.y = terrainHeight(SPAWN.x, SPAWN.z);

const [character, npcs, hunter] = await Promise.all([
  loadCharacter(),
  createVillagers(scene, dressing.treePositions),
  loadHunter(scene, dressing.treePositions),
]);
character.root.position.copy(SPAWN);
character.root.rotation.y = Math.PI; // face the lake
scene.add(character.root);
const controller = new CharacterController(character);
const grass = new GrassField(scene, character.root.position);
const fish = new FishSystem(scene);
const cameraRig = new ThirdPersonCamera(camera, character.root, renderer.domElement);
cameraRig.update(0); // place the camera before first render

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (post) post.setSize(window.innerWidth, window.innerHeight);
});

const params = new URLSearchParams(location.search);
const usePost = POST.enabled && params.get('nopost') !== '1';
const post = usePost ? createPostPipeline(renderer, scene, camera) : null;

const effects = new Effects(scene);
const game = new Game({ controller, npcs, spawn: SPAWN, effects });
game.hunter = hunter;
game.onFirstTag.push(() => {
  hunter.spawn(character.root.position);
  cameraRig.shake(0.55, 1.1);
  game.showBanner('⚠ THE HUNTER HAS AWOKEN ⚠');
});
game.onRestart.push(() => hunter.despawn());

// Perf probe for the verification harness (negligible cost; ships fine).
window.__lakewalk = { renderer, scene, post, npcs, cameraRig, character, controller, fish, game, debug: {} };

// Test hooks (?test=1 only): scripted game-loop verification.
if (params.get('test') === '1') {
  window.__test = {
    game,
    begin: () => game.begin(),
    restart: () => game.restart(),
    villagers: npcs.villagers,
    tag: (i) => game.tagVillager(npcs.villagers[i]),
    tagAll: () => npcs.villagers.forEach((v) => game.tagVillager(v)),
    hunter,
    teleportHunterToPlayer: (gap = 3) => {
      const p = character.root.position;
      hunter.root.position.set(p.x + gap, p.y, p.z);
      hunter.root.position.y = 0;
    },
  };
}

// With the composer, every pass is its own renderer.render() and info would
// reset per pass; reset manually once per frame so stats cover the frame.
renderer.info.autoReset = false;

// dt from the animation-loop timestamp (THREE.Clock is deprecated in r184,
// and THREE.Timer fed near-zero deltas under this render loop).
let lastTime = 0;
renderer.setAnimationLoop((time) => {
  renderer.info.reset();
  const dt = Math.min((time - lastTime) / 1000, 0.05) || 0;
  lastTime = time;
  const dbg = window.__lakewalk.debug;
  dbg.frames = (dbg.frames || 0) + 1;
  dbg.dtSum = (dbg.dtSum || 0) + dt;
  dbg.lastDt = dt;
  controller.update(dt, camera);
  cameraRig.update(dt);
  // Keep the shadow frustum centered on the player so shadows never run out.
  const p = character.root.position;
  world.sun.position.set(p.x + 60, p.y + 55, p.z + 35);
  world.sun.target.position.copy(p);
  world.water.userData.timeUniform.value += dt;
  grass.update(dt, character.root.position);
  npcs.update(dt, character.root.position);
  fish.update(dt);
  effects.update(dt);
  if (hunter.active && game.state === 'PLAYING') {
    const caught = hunter.update(dt, p, controller.velocity);
    if (caught) game.hunterCaught();
  }
  if (post) {
    const danger =
      hunter.active && game.state === 'PLAYING'
        ? 1 -
          THREE.MathUtils.clamp(
            (hunter.distanceTo(p) - GAME.hunter.vignetteFull) /
              (GAME.hunter.vignetteStart - GAME.hunter.vignetteFull),
            0,
            1
          )
        : 0;
    post.setDanger(danger);
  }
  game.update(dt);
  if (post) post.render();
  else renderer.render(scene, camera);
});
