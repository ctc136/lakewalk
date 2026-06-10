// Measures draw calls, triangle count, and frame rate while walking.
// Usage: node scripts/perf-test.js [--url http://localhost:5173]
import { chromium } from 'playwright';

const urlIdx = process.argv.indexOf('--url');
const url = urlIdx >= 0 ? process.argv[urlIdx + 1] : 'http://localhost:5173';

// Headed = real GPU. Headless software rendering is 50x slower on skinned
// meshes and would measure SwiftShader, not the game.
const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);

// Walk + run while measuring so it's a worst-ish case.
await page.keyboard.down('Shift');
await page.keyboard.down('w');

// Count actual render-loop executions (debug.frames), not rAF callbacks —
// rAF keeps firing at display rate even when the loop is the bottleneck.
const stats = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const { renderer, debug } = window.__lakewalk;
      const f0 = debug.frames;
      const t0 = performance.now();
      setTimeout(() => {
        resolve({
          fps: ((debug.frames - f0) / ((performance.now() - t0) / 1000)).toFixed(1),
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          programs: renderer.info.programs.length,
        });
      }, 3000);
    })
);
await page.keyboard.up('w');
await page.keyboard.up('Shift');

console.log(JSON.stringify(stats, null, 2));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
process.exitCode = errors.length ? 1 : 0;
