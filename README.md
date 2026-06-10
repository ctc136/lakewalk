# Lakewalk

A polished third-person walking demo: stroll around a procedural low-poly alpine lake as a Mixamo character, in the browser. Vanilla Three.js + Vite — no framework, no physics engine.

Phase 2 makes the scene alive: SSAO + bloom post-processing with a physical sky, 64,000 blades of wind-blown grass, villagers that wander the meadow and flee from you, and fish jumping in the lake.

![Meadow](docs/screenshots/p2-meadow.png)

## Setup

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
npm run preview  # serve the production bundle
```

Requires Node 18+. All assets are local; the demo makes no network calls at runtime.

Add `?nopost=1` to the URL to disable post-processing (SSAO/bloom) for comparison or performance testing.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Move (relative to the camera) |
| `Shift` | Run |
| `Space` | Jump |
| Mouse drag | Orbit camera |
| Scroll | Zoom |
| Touch | Virtual joystick (bottom-left, push to the edge to run) + JUMP button; drag elsewhere to look |

A controls hint is shown on load and fades after your first input.

## Architecture

```
src/
  main.js        bootstrap: renderer, scene, render loop, module wiring
  config.js      all tunables: post, sky, grass, NPC, fish
  noise.js       deterministic value-noise/FBM + seeded PRNG
  world.js       terrain, lake, THREE.Sky, fog, light rig
  postfx.js      EffectComposer: RenderPass → SSAO → bloom → OutputPass
  character.js   Mixamo FBX rig loader (player + shared by NPCs)
  input.js       keyboard + touch state, unified move vector
  controller.js  locomotion, jump physics, lake boundary, anim state machine
  camera.js      third-person follow/orbit/zoom with terrain avoidance
  dressing.js    instanced pines + rocks (seeded scatter)
  grass.js       64k-instance wind grass in a player-following window
  npc.js         villagers: SkeletonUtils clones, wander/idle/flee AI
  fish.js        jump scheduler, ballistic arc, splash particles
  hud.js         controls hint, attribution, virtual joystick
scripts/
  shoot.js       Playwright screenshot harness (keys/drag/scroll/touch, --headed)
  perf-test.js   draw call / triangle / loop-FPS probe (headed)
  touch-test.js  functional joystick test
  npc-test.js    drives the player at a villager, asserts FLEE triggers
  fish-test.js   captures a jump mid-arc, asserts spawns are underwater
```

Design notes:

- **Analytic terrain.** `terrainHeight(x, z)` is a pure function (radial bowl profile + FBM noise). The terrain mesh is displaced from it, and the character controller, camera anti-clip, and prop scatter all sample the same function — exact ground contact with zero raycasts.
- **One mixer, four clips.** The character mesh/skeleton come from `Old Man Idle.fbx`; walk/run/jump clips are pulled from the sibling FBX files (same skeleton, no retargeting) and crossfaded (~0.2 s) by a tiny state machine. Hip X/Z translation is frozen in every clip so animation plays in place and the controller owns world movement; walk/run playback speed is scaled to ground speed to avoid foot-sliding.
- **Instancing.** 600 pines and 48 rocks are two `InstancedMesh`es (merged geometry per type) — the whole scene renders in ~34 draw calls, ~104k triangles, and holds 60 fps+ comfortably on an M-series MacBook.
- **Camera.** Damped follow target, pointer-drag orbit, exponential wheel zoom, and two-stage terrain avoidance (boom march + height floor).
- **Lake boundary.** Walking deeper than knee height reverts the step and gently nudges the character shoreward.
- **Post pipeline.** RenderPass → SSAO → subtle bloom → OutputPass (ACES tone mapping + sRGB). `THREE.Sky` is driven by the same direction as the sun light, which itself follows the player so the shadow frustum never runs out.
- **Grass window.** Each blade owns a fixed lattice offset; its world position is the nearest window-sized copy of that point to the player, so blades recycle behind→ahead in whole-window jumps that always happen outside the shader-side distance fade. Masking (no sand/water/steep rock) is CPU-side against the analytic terrain; wind is vertex-shader sway keyed off `instanceMatrix` position.
- **NPCs.** Two Mixamo rigs cloned with `SkeletonUtils.clone` (never plain `.clone()` on skinned meshes); WANDER → IDLE loop with a FLEE override inside 12m that relaxes past 25m. Damped heading, ankle-depth water limit, radius-based tree avoidance.
- **Fish.** One pooled mesh on a ballistic arc with velocity-aligned pitch; ring + droplet splash on entry; spawn points sampled well inside the shoreline and re-verified against terrain height.

All gameplay/visual tunables live in [src/config.js](src/config.js).

Known scope cuts: no character–tree collision, single shadow cascade, no audio.

## Asset credits

- Player character "Old Man" and Idle / Walking / Running / Jumping animations: [Mixamo](https://www.mixamo.com) (Adobe).
- Villager NPC characters (`public/models/npc-1/`, `public/models/npc-2/`) and their Idle / Walking / Fast Run animations: [Mixamo](https://www.mixamo.com) (Adobe).
- Mixamo assets are royalty-free for use in projects like this; all are included as local FBX files under `public/models/`.
- Terrain, water, sky, trees, rocks, grass, fish: procedural, generated in code.

## Verification

Built milestone-by-milestone with headless screenshot verification (see `NOTES.md` for the decision log and gallery). `scripts/shoot.js` loads the page, simulates input, captures screenshots, and fails on console errors.
