# Lakewalk — Build Notes

## P3 Milestone 5 — Hardening (2026-06-12)

- Full Phase 1–3 regression: game-flow, attack, hunter, escape, NPC-flee, fish, and touch tests all pass. Two tests needed updating for Phase 3 itself (not bugs): npc-test must press Enter past the START screen, and touch-test's first tap now begins the game (that *is* the mobile UX) before the joystick drag.
- Perf with the Hunter active, sprinting, vignette on: **120 fps, 258 draw calls, 1.46M triangles** (vs 281 calls before Phase 3 — a poofed villager offsets the added Hunter). No perf regression beyond the new characters.
- Game-arc gallery below; README rewritten around the game rules.

## Phase 3 game-arc gallery

| | |
| --- | --- |
| ![Start](docs/screenshots/p3-start.png) *START screen* | ![Attack](docs/screenshots/p3-attack.png) *Attack swing* |
| ![Poof](docs/screenshots/p3-poof.png) *Tag poof + counter* | ![Hunter spawn](docs/screenshots/p3-hunter-spawn.png) *"THE HUNTER HAS AWOKEN"* |
| ![Vignette](docs/screenshots/p3-vignette.png) *Danger vignette* | ![Game over](docs/screenshots/p3-gameover.png) *Caught* |
| ![Win](docs/screenshots/p3-win.png) *All villagers tagged* | |

## P3 Milestone 4 — Balance pass (2026-06-12)

**Final numbers** (all in `config.js`): villager flee 3.6 (player run 5.4, walk 2.1), flee trigger 9m, zig-zag ±1.1 rad every 0.9–1.8s, flights bend back into the bowl past r=52; stamina drain 0.15/s (6.7s bar), regen 0.15/s only while Shift is released, **tired jog 3.4 m/s** (Shift while exhausted — no regen); Hunter rubber-band 0.84×–1.0× player run over 14–34m, prediction lead 0.5s, catch 2.0m.

**Tuning history & reasoning** (each config validated by scripted runs):
- Start (flee 4.6, drain 0.2, hunter flat 0.95×): bot tagged 0/5 — closing speed vs a fleeing villager was 1.2 m/s; a full bar closes 5m of a 12m gap. Mathematically unwinnable.
- Flee 3.8 + trigger 9m + cheaper stamina: tagging works (~25s), but the Hunter killed every run ≤99s. Telemetry showed two structural problems: (1) sprint-away gained nothing because the rubber band matched effective sprint speed at 9–15m; (2) the walk-regen phase lost 2.5 m/s — every recovery cycle erased more than a sprint gained. Death spiral by design, not by tuning.
- **Tired jog is the fix**: Shift while exhausted = 3.4 m/s (vs Hunter near-band 4.54 → slow 1.1 m/s squeeze instead of a 2.5 m/s collapse), at the price of zero regen while pushing. Recovery is now a deliberate gamble, which is the tension the spec asked for.
- speedFar capped at 1.0 (was 1.05): the spec says "outrunnable"; a faster-than-sprint Hunter contradicted it.
- **Escape micro-test (passing)**: from 13m on open ground, a 5s full-bar sprint gains +4.2m; the tired jog then loses only 1.12 m/s, leaving ~8s to reach geometry. The lake is the designed reset: the Hunter cannot cut through deep water and must round the shore arc.
- **Bot-vs-human calibration**: the playtest bot (110ms tick, no aim-leading) manages 3/5 unhunted / 1/5 hunted — its measured handicap. Human math: ambush from 9m at +1.8 m/s closes in ~5s; with travel that's 25–40s per tag → a 2.5–4 minute winnable-but-tense run. Bot scripts kept in `scripts/playtest.js` (`?tune=` overrides any config number for experiments).
- Bot-side lesson worth keeping: stamina thresholds need hysteresis — the first travel-jog bot re-engaged Shift the instant regen crossed its threshold and dribbled the bar away at 0.14 forever.

## P3 Milestone 1 — Game states + HUD (2026-06-10)

- `src/game.js`: START → PLAYING → WIN/GAMEOVER state machine with DOM overlay screens matching the HUD aesthetic; Enter/tap advances. Restart fully resets without reload: villagers respawned (fresh random seed), controller repositioned + stamina refilled, timers zeroed, `onRestart` hooks for later systems (hunter, effects).
- Stamina in the controller (config `GAME.stamina`): drain 0.2/s while sprinting, regen 0.12/s after a 0.7s pause, exhausted-until-0.25 hysteresis so the bar can't flutter at zero. HUD: stamina bar (amber when low), villager counter with pop animation, mm:ss timer.
- `controller.enabled` gates input on screens (queued jumps/attacks are drained while disabled so they can't fire on resume).
- `?test=1` exposes `window.__test` (begin/restart/tag hooks) for scripted game-loop tests.
- `scripts/game-test.js` (headed): START gate holds (W does nothing), stamina drains during sprint (1 → 0.57 in 3s), killing all villagers fires WIN, restart restores 5 villagers/stamina/timer/spawn. Passes.

## P3 Milestone 2 — Player attack (2026-06-10)

- F key (+ touch ATTACK button) → attack with 1s cooldown, 0.9s animation lock (movement clamped to a shuffle so the swing plants), cone check 2.5u / 120° on the trigger frame tags every villager inside.
- **Cross-rig clip reuse**: the player has no attack animation of its own; `npc-1/Attack.fbx` binds onto the old-man skeleton because Mixamo bone names are standardized. Only npc-1's extra accessory bones (`RightRope1-3`) fail to bind — harmless skipped tracks. Verified by bone-pose delta (0.81 on RightArm mid-swing) + screenshot.
- `src/effects.js`: pooled cartoon poofs (12 instanced spheres per puff, expand + fade 0.65s, 3-deep pool) and the comic bonk (squash flat 40%, then shrink to nothing over 0.45s, then hide). `effects.reset()` runs on restart so an in-flight bonk can't strand a half-squashed villager.
- `scripts/attack-test.js` (headed): tag decrements counter (🧑×5 → ×4) and despawns after the bonk; double-press inside cooldown doesn't double-fire; a villager directly behind the player is not tagged. Passes.

Running log of decisions and bugs, milestone by milestone. (Phase 1 = bottom half; Phase 2 starts at "P2".)

## P2 Milestone 1 — Render pipeline (2026-06-10)

- `src/postfx.js`: EffectComposer = RenderPass → SSAOPass → UnrealBloomPass → OutputPass (tone mapping + sRGB happen in OutputPass). `?nopost=1` skips the composer entirely and falls back to direct `renderer.render`.
- **Bug fixed (black screen)**: in three r184, `SSAOPass` no longer renders the beauty pass — it only multiply-blends AO onto the read buffer, so without a `RenderPass` in front the frame is black. The doc comment inside SSAOPass.js still shows the old single-pass usage; trust the source, not the comment.
- **Bug fixed (invisible AO)**: SSAO `minDistance`/`maxDistance` are normalized against camera far (1000 here). The example defaults assume far≈100, so they translated to a 0.8m minimum occluder delta. Rescaled to 4cm–6m; verified by rendering the raw AO buffer (`ssao.output = OUTPUT.Blur`) and a close-up A/B vs `?nopost=1` (contact darkening at the character's feet).
- Replaced the custom gradient sky dome with `THREE.Sky` (turbidity 5.5), `sunPosition` = the directional light's offset direction, sky scale 900 to stay inside the camera far plane. Exposure dropped 1.05 → 0.75 to suit the brighter physical sky.
- r184 deprecations fixed: `PCFSoftShadowMap` is gone (now PCF + `shadow.radius = 4`), `THREE.Clock` → `THREE.Timer`.
- `renderer.info.autoReset = false` + manual per-frame reset, so draw-call stats cover all composer passes instead of just the last one.
- All tunables (SSAO, bloom, sky, exposure + upcoming grass/NPC/fish) live in `src/config.js`.
- Perf (headless): **147 draw calls / 120 fps with post, 65 / 120 without**. Phase 1 baseline was 34 calls (single render, per-call info reset — not directly comparable to the new accounting).

## P2 Milestone 2 — Grass (2026-06-10)

- `src/grass.js`: one `InstancedMesh`, 64,000 tapered blades (3 tris each), one patched `MeshStandardMaterial`. Baked vertex-color gradient (dim base → bright tip) × per-instance HSL tint.
- **Moving window**: each blade owns a fixed lattice offset in a 72×72m square; its world position is the copy of that lattice point nearest the player (`tile = round((player - offset) / window)`). Blades teleport a full window-width when the player crosses a tile boundary — always outside the fade radius, so no visible pop. CPU loop only rewrites matrices for blades whose tile changed; masked-out spots (sand, water, slope > 0.42, rock above y=18) get scale 0.
- **Wind**: vertex shader (via `onBeforeCompile`) — tip-weighted (`aHeight²`) dual-axis sine sway modulated by a slow drifting gust term; instance position read from `instanceMatrix[3]` keys the phase so the field doesn't sway in lockstep.
- **Edge fade**: blades shrink to zero between 78% and 98% of the 36m window radius, in-shader.
- Terrain got high-frequency HSL mottling in the grass band so the bald terrain beyond the window reads as meadow, not flat green.
- **Tuning**: first pass (36k blades, 0.55 tall, 9cm wide over an 80m window) read as sparse spikes; final 64k shorter narrower blades over 72m looks lush.
- `frustumCulled = false` on the grass mesh (the window follows the player; instanced bounds wouldn't track it anyway).
- Perf while sprinting (max recycling + full upload): **149 draw calls, 681k triangles, 120 fps headless** — grass costs ~2 draw calls and ~384k tris across the two scene passes.

## P2 Milestone 3 — NPCs (2026-06-10)

- `src/character.js` refactored: generic `loadRig(meshUrl, clipUrls, height)`; the player and both NPC rigs share it. `src/npc.js`: 5 villagers alternating two rigs, cloned with `SkeletonUtils.clone` (plain `.clone()` breaks skinned meshes), one mixer per clone, mixers started at random offsets so villagers don't animate in sync.
- Behavior: WANDER (waypoint on the meadow ring 26–60m from center) → IDLE 2–6s → repeat; FLEE when player < 12m, run directly away until > 25m. Damped heading (8 rad/s) so no spinning/jitter; water steps beyond ankle depth (0.12) are rejected — wanderers abandon the waypoint, fleers slide along the shore (±72° fallback). Radius-based tree avoidance with a 1.4m look-ahead.
- Tree positions for avoidance come from `createDressing` (scatter now records placements).
- **Big harness discovery**: the whole Phase 2 render loop runs at **~2 fps in headless Chromium** (SwiftShader software-renders ~215k skinned NPC triangles). The player crawled at 0.25 m/s in tests, so the flee never triggered. Worse, the old perf numbers were bogus: the probe counted its own rAF callbacks (120/s) instead of render-loop executions. Fixes: `debug.frames` counter in the loop is now the FPS source of truth, and all input-over-time tests run **headed** (`chromium.launch({ headless: false })` — real Metal GPU, 120 fps). Headless is fine for static screenshots only.
- (While chasing that: replaced `THREE.Timer` with timestamp math from `setAnimationLoop` — Timer wasn't the culprit, but the timestamp approach has fewer moving parts and Clock is deprecated anyway.)
- `scripts/npc-test.js`: drives the player at the nearest villager with shoreline-tangent steering (straight-line chase stalls on the lake boundary — the first naive version sprinted into the water forever). Asserts FLEE < 12m with run anim, calm-down > 25m, no NaN positions. Passes: trigger at 11.4m, calm-down confirmed.
- Villager close-ups initially looked black — material dump showed all textures loaded fine (sRGB, 1–4K); they were just standing in tree shadow, backlit. Not a bug.
- Sky away from the sun read dark slate at exposure 0.75; retuned (turbidity 4.5, rayleigh 1.2, exposure 0.88) — blue in all directions now.

## P2 Milestone 4 — Fish (2026-06-10)

- `src/fish.js`: one pooled fish mesh (merged octahedron body + cone tail, ~0.8 long, metallic flat-shaded with a slight emissive lift so it reads against dark water), one ring mesh, one `Points` droplet cloud — all reused per jump, 3 draw calls total.
- Scheduler: 4–10s random interval; spawn point sampled in the 4–16m annulus from lake center, re-rolled unless `terrainHeight < −0.6` (belt-and-braces — the annulus is well inside the shore). `lastSpawn` exposed for test assertions.
- Arc: ballistic (v0 6.0, g 9.8, apex ≈1.8m, ~1.2s airtime) with slow horizontal drift; nose pitches along the velocity vector so the fish rotates through the arc. Splash on entry: expanding fading ring + ~26 droplets with per-droplet velocity and gravity.
- First version (0.45 long, v0 5.2, small ring) was a barely-visible speck from shore — scaled up 60%, jump raised, ring doubled.
- `scripts/fish-test.js` (headed): polls fish state, screenshots mid-arc (y>0.6) and during splash, asserts every observed spawn has ground < −0.6 (never on land). Passes clean.
- Verification gotcha: a forced close-up jump dead ahead of the camera was hidden behind the player; offset jumps to the side for inspection shots.

## P2 Milestone 5 — Hardening (2026-06-10)

- **Perf (headed Chromium, M5, sprinting, 1280×720)**:
  - Post ON: **120 fps (display-capped), 281 draw calls, 1.54M triangles**, 27 programs.
  - `?nopost=1`: **115 fps, 134 draw calls, 771k triangles**.
  - Phase 2 baseline before grass/NPCs/fish was 147 calls (post) / 65 (nopost). NPC skinned meshes and their shadow casters account for most of the growth. fps is the loop-execution count (`debug.frames`), not rAF.
- Full regression suite re-run green: WASD/run/jump screenshots (lake boundary still stops at knee depth, jump captured mid-air), camera orbit + zoom, touch joystick drives movement + hint fades, NPC flee/calm cycle, fish arc/splash with underwater spawn assertions, `npm run build` clean.
- **Fixed**: headed Chrome 404s `/favicon.ico` (headless never asks) — flagged by the harness's console-error gate. Inline SVG data-URI favicon.
- Recurring HMR race documented: any Playwright run launched seconds after a source edit can log `TypeError: Failed to fetch` when Vite reloads mid-connection. Re-run before believing a failure that follows an edit.

## Phase 2 screenshot gallery

| | |
| --- | --- |
| ![Post pipeline](docs/screenshots/p2-postfx.png) *SSAO + bloom + THREE.Sky* | ![Meadow](docs/screenshots/p2-meadow.png) *64k wind-blown grass blades* |
| ![Eye level](docs/screenshots/p2-grass-eye.png) *Meadow at eye level* | ![Flee](docs/screenshots/p2-flee.png) *Villager fleeing the player* |
| ![Fish](docs/screenshots/p2-fish.png) *Fish mid-arc* | ![Splash](docs/screenshots/p2-splash.png) *Splash ring on entry* |
| ![Jump](docs/screenshots/p2-jump.png) *Lake boundary + jump regression* | |

## Milestone 1 — Scaffold (2026-06-09)

- Vite 8.0.16 + Three.js 0.184.0, vanilla JS modules, no framework.
- Manual scaffold (package.json + index.html + src/main.js) instead of `npm create vite` — fewer template files to delete.
- Verification harness: `scripts/shoot.js` (Playwright + headless Chromium) loads the page, optionally holds keys (`--keys w:2000,shift+w:1500`), saves screenshots to `shots/` (gitignored), and fails on console errors.
- `renderer.setAnimationLoop` instead of `requestAnimationFrame` (plays nicer with potential XR and tab visibility).
- Pixel ratio capped at 2 to keep retina fill-rate sane.
- Screenshot check: grid + rotating cube render, no console errors. `npm run build` clean.

## Milestone 2 — World (2026-06-09)

- **Analytic terrain over raycasting**: `terrainHeight(x, z)` in `src/world.js` is a pure function (radial bowl profile + deterministic FBM value noise in `src/noise.js`). The mesh is displaced from it, and the character controller / prop scatter / camera anti-clip will sample it directly — no raycasts needed, always exact.
- Low-poly look: non-indexed geometry, `flatShading`, per-face vertex colors chosen by height + slope (lakebed → sand → grass → rock → snow).
- Water: `MeshStandardMaterial` patched via `onBeforeCompile` — vertex waves + fragment-stage normal wobble with a shared `uTime` uniform. (Already animated; milestone 6 only needs tuning.)
- Sky: gradient shader dome (BackSide sphere, `fog: false`) with a sun disc + halo baked into the fragment shader, matched to the directional light position.
- **Bug fixed**: water showed strong diagonal banding — the fragment normal wobble used two pure sine frequencies. Mixed in phase-modulated third frequencies and cut amplitude 0.18 → 0.08.
- **Tuning**: first screenshot from a high camera looked like a green crater; re-shot from eye height (+2.2) which is the real player view. Added 0.8-amplitude fine FBM detail outside the lake so near terrain shows facets.

## Milestone 3 — Character (2026-06-09)

- `src/character.js`: loads `Old Man Idle.fbx` (mesh + skeleton + idle clip), then Walking/Running/Jumping FBX in parallel, taking `animations[0]` from each, renamed to walk/run/jump, all on one `AnimationMixer`.
- Scale fixed by measuring the loaded bounding box and scaling to exactly 1.8 units tall (more robust than hardcoding 0.01).
- Root motion stripped proactively: hips `position` tracks frozen to frame-0 X/Z (Y bounce kept) so all clips play in place; the controller will own world movement.
- Material fixes: phong shininess 4, specular ~0.05 (Mixamo default is glossy), `map.colorSpace = SRGBColorSpace`, `frustumCulled = false` on skinned meshes (skinned bounds don't track the pose; mesh can vanish at screen edges otherwise).
- Character wrapped in a `Group` so controller transforms never fight the FBX root's 0.01 scale.
- Flaky verification note: one screenshot run logged `TypeError: Failed to fetch` — page loaded while Vite was mid-HMR from a just-saved edit. Not reproducible on re-run; harness counts console errors, so re-run before trusting a failure right after an edit.
- Screenshot check: character at human scale on the shore, idle pose (no T-pose), shadow cast, skin/clothing textures present, not dark or shiny.

## Milestone 4 — Movement (2026-06-09)

- `src/input.js`: key-state set keyed by `e.code`, queued jump (consumed once), `blur` listener clears keys (classic stuck-key bug), `touchState` object ready for the M6 joystick to feed the same paths, and an `onFirstInput` hook for the HUD fade.
- `src/controller.js`: camera-relative move vector (camera forward projected to XZ, right = fwd × up), eased speed (walk 2.1, run 5.4 m/s), damped heading turn (11 rad/s) so direction changes read as turns rather than snaps.
- Terrain following is just `pos.y = terrainHeight(x, z)` when grounded; jump is simple ballistic integration (v0 7.2, g 22) with landing when y returns to ground and vy ≤ 0.
- State machine: idle/walk/run/jump with 0.2s `crossFadeTo`; jump is `LoopOnce` + `clampWhenFinished`; airborne forces jump state, landing crossfades back via normal selection.
- Anti foot-slide: walk/run `timeScale = speed / clipNaturalSpeed` (1.6 and 4.2 m/s, eyeballed), clamped 0.6–1.8.
- Lake boundary implemented here (was scheduled for M6, but the controller owns position): if ground under the new position is deeper than 0.45 below water level, revert XZ and nudge outward. World edge clamp at r=135.
- Verified via held-key screenshots: W walks toward lake (camera-relative), Shift+W runs to the shore and is stopped at wading depth by the boundary, Space captured mid-air at 400ms.

## Milestone 5 — Camera (2026-06-09)

- `src/camera.js`: yaw/pitch/distance orbit rig. Follow smoothing via exponential damping (`1 - exp(-6dt)`) on the look-target only — the camera boom is rigid from the smoothed target, which avoids the "rubber-band lag" feel while still softening character motion.
- Drag orbit uses Pointer Events with pointer capture (works for mouse and touch); wheel zoom is exponential (`distance *= exp(deltaY/1000)`), clamped 2.2–13.
- Terrain avoidance is two-stage: (1) march 10 samples along the boom and pull the camera in front of the first blocked sample; (2) hard floor clamp `terrainHeight + 0.3` at the final position, both using the analytic height function — no raycasts.
- **Bug fixed**: initial yaw was π, which spawned the camera between the character and the lake, framing empty hills. Flipped to 0 so the opening shot looks across the lake at the rim.
- Extended `scripts/shoot.js` with `--drag dx,dy` and `--scroll dy`.
- Verified: follow during walk, 350px drag orbits ~100°, scroll -600 zooms to ~3.3m, pitch floored at -0.15 keeps the camera above terrain (no underground view).

## Milestone 6 — Dressing (2026-06-09)

- `src/dressing.js`: 600 pines + 48 rocks as two `InstancedMesh`es (merged geometry per type, vertex colors) → 2 draw calls for all props. Seeded mulberry32 PRNG so placement is identical every load.
- Placement rules: annulus 24–130m from center, trees only on grass (0.7 < y < 21, slope < 0.45) with an FBM density mask for natural clumping/clearings; per-instance scale, rotation, and slight brightness tint via `instanceColor`.
- `src/hud.js`: DOM overlay injected from JS — controls hint (touch vs desktop wording chosen by `(pointer: coarse)`/`maxTouchPoints`) that fades 1.8s after first input; Mixamo attribution bottom-right; on touch, a pointer-event joystick (push >85% = run) + JUMP button that feed `touchState` in input.js.
- Sun + shadow camera now follow the player each frame so shadows work across the whole 135m playable radius (frustum is only ±55).
- Water animation was already in (M2); left as-is.
- Verified: desktop screenshot shows forested bowl, hint, attribution; touch context (Playwright `hasTouch`) shows joystick/JUMP; functional drag of the joystick moves the character and hint fades to opacity 0. No tree/character collision — accepted scope cut for a walking demo, noted in README.

## Milestone 7 — Hardening (2026-06-09)

- Perf probe (`scripts/perf-test.js`, run while holding Shift+W): **34 draw calls, 103,808 triangles, 9 shader programs, ~116–120 fps** in headless Chromium — well clear of the 60fps target for an M-series GPU.
- Production bundle verified end-to-end: `vite preview` on :4173, screenshot identical to dev, same perf numbers, no console errors (FBX paths with spaces work in the built bundle).
- Bundle: 636 kB JS (168 kB gzip) — the Vite >500 kB chunk warning is just Three.js itself; acceptable for a 3D demo, left unsplit.
- `window.__lakewalk = { renderer, scene }` exposed for the perf probe; negligible and ships.
- Final acceptance sweep: all criteria pass (see README + gallery below).

## Screenshot gallery

| | |
| --- | --- |
| ![Spawn](docs/screenshots/spawn.png) *Spawn: chase camera framing the lake* | ![Overview](docs/screenshots/overview.png) *Dressed scene with HUD* |
| ![Jump](docs/screenshots/jump.png) *Mid-jump at the shoreline* | ![Close-up](docs/screenshots/closeup.png) *Zoomed in (scroll)* |
| ![Touch](docs/screenshots/touch.png) *Touch UI: joystick + JUMP* | ![World](docs/screenshots/world-only.png) *Bare world (Milestone 2)* |
