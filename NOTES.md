# Lakewalk — Build Notes

Running log of decisions and bugs, milestone by milestone.

## Milestone 1 — Scaffold (2026-06-09)

- Vite 8.0.16 + Three.js 0.184.0, vanilla JS modules, no framework.
- Manual scaffold (package.json + index.html + src/main.js) instead of `npm create vite` — fewer template files to delete.
- Verification harness: `scripts/shoot.js` (Playwright + headless Chromium) loads the page, optionally holds keys (`--keys w:2000,shift+w:1500`), saves screenshots to `shots/` (gitignored), and fails on console errors.
- `renderer.setAnimationLoop` instead of `requestAnimationFrame` (plays nicer with potential XR and tab visibility).
- Pixel ratio capped at 2 to keep retina fill-rate sane.
- Screenshot check: grid + rotating cube render, no console errors. `npm run build` clean.
