# Lakewalk

A polished third-person walking demo: stroll around a procedural low-poly alpine lake as a Mixamo character, in the browser. Vanilla Three.js + Vite — no framework, no physics engine.

![Overview](docs/screenshots/overview.png)

## Setup

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production bundle in dist/
npm run preview  # serve the production bundle
```

Requires Node 18+. All assets are local; the demo makes no network calls at runtime.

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
  noise.js       deterministic value-noise/FBM + seeded PRNG
  world.js       terrain, lake, sky dome, fog, light rig
  character.js   Mixamo FBX loading: mesh + 4 clips on one AnimationMixer
  input.js       keyboard + touch state, unified move vector
  controller.js  locomotion, jump physics, lake boundary, anim state machine
  camera.js      third-person follow/orbit/zoom with terrain avoidance
  dressing.js    instanced pines + rocks (seeded scatter)
  hud.js         controls hint, attribution, virtual joystick
scripts/
  shoot.js       Playwright screenshot harness (keys/drag/scroll/touch sim)
  perf-test.js   draw call / triangle / FPS probe
  touch-test.js  functional joystick test
```

Design notes:

- **Analytic terrain.** `terrainHeight(x, z)` is a pure function (radial bowl profile + FBM noise). The terrain mesh is displaced from it, and the character controller, camera anti-clip, and prop scatter all sample the same function — exact ground contact with zero raycasts.
- **One mixer, four clips.** The character mesh/skeleton come from `Old Man Idle.fbx`; walk/run/jump clips are pulled from the sibling FBX files (same skeleton, no retargeting) and crossfaded (~0.2 s) by a tiny state machine. Hip X/Z translation is frozen in every clip so animation plays in place and the controller owns world movement; walk/run playback speed is scaled to ground speed to avoid foot-sliding.
- **Instancing.** 600 pines and 48 rocks are two `InstancedMesh`es (merged geometry per type) — the whole scene renders in ~34 draw calls, ~104k triangles, and holds 60 fps+ comfortably on an M-series MacBook.
- **Camera.** Damped follow target, pointer-drag orbit, exponential wheel zoom, and two-stage terrain avoidance (boom march + height floor).
- **Lake boundary.** Walking deeper than knee height reverts the step and gently nudges the character shoreward.

Known scope cuts: no character–tree collision, single shadow cascade, no audio.

## Asset credits

- Character "Old Man" and Idle / Walking / Running / Jumping animations: [Mixamo](https://www.mixamo.com) (Adobe). Mixamo assets are royalty-free for use in projects like this; they are included here as local FBX files (`public/models/`).
- Terrain, water, sky, trees, rocks: procedural, generated in code.

## Verification

Built milestone-by-milestone with headless screenshot verification (see `NOTES.md` for the decision log and gallery). `scripts/shoot.js` loads the page, simulates input, captures screenshots, and fails on console errors.
