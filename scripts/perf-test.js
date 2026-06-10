// Measures draw calls, triangle count, and frame rate while walking.
// Usage: node scripts/perf-test.js [--url http://localhost:5173]
import { chromium } from 'playwright';

const urlIdx = process.argv.indexOf('--url');
const url = urlIdx >= 0 ? process.argv[urlIdx + 1] : 'http://localhost:5173';

const browser = await chromium.launch({ args: ['--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);

// Walk + run while measuring so it's a worst-ish case.
await page.keyboard.down('Shift');
await page.keyboard.down('w');

const stats = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const { renderer } = window.__lakewalk;
      let frames = 0;
      const t0 = performance.now();
      const tick = () => {
        frames++;
        if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
        else {
          resolve({
            fps: (frames / 3).toFixed(1),
            drawCalls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            geometries: renderer.info.memory.geometries,
            textures: renderer.info.memory.textures,
            programs: renderer.info.programs.length,
          });
        }
      };
      requestAnimationFrame(tick);
    })
);
await page.keyboard.up('w');
await page.keyboard.up('Shift');

console.log(JSON.stringify(stats, null, 2));
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
process.exitCode = errors.length ? 1 : 0;
