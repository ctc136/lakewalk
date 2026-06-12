// Escape-viability micro-test: with the Hunter 13m behind on open ground,
// (1) a full-stamina sprint must GAIN distance, (2) the tired jog must lose
// it only slowly (≈1 m/s), giving 10s+ of survival to reach cover/geometry.
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:5173/?test=1', { waitUntil: 'networkidle' });
await page.waitForTimeout(4500);

const fail = (msg) => {
  console.log('FAIL:', msg);
  process.exitCode = 1;
};

await page.keyboard.press('Enter');
await page.waitForTimeout(300);

// Open ground run: player at (60, 30) heading outward along +z; hunter 13m behind.
await page.evaluate(() => {
  const { controller, cameraRig } = window.__lakewalk;
  controller.root.position.set(45, 0, 20);
  controller.heading = Math.atan2(1, 1);
  window.__test.hunter.spawn(controller.root.position);
  const h = window.__test.hunter.root.position;
  h.set(45 - 9.2, 0, 20 - 9.2); // 13m behind on the diagonal
  // Player forward = -(sin yaw, cos yaw): to run along +x+z (away from the
  // hunter), yaw = atan2(-1, -1).
  cameraRig.yaw = Math.atan2(-1, -1);
});
await page.waitForTimeout(200);

const dist = () =>
  page.evaluate(() =>
    window.__test.hunter.distanceTo(window.__lakewalk.character.root.position)
  );
const stamina = () => page.evaluate(() => window.__lakewalk.controller.stamina);

// Phase 1: full-bar sprint, 5s.
const d0 = await dist();
await page.keyboard.down('Shift');
await page.keyboard.down('w');
await page.waitForTimeout(5000);
const d1 = await dist();
const s1 = await stamina();
const st1 = await page.evaluate(() => window.__lakewalk.game.state);
console.log(`sprint 5s: ${d0.toFixed(1)}m -> ${d1.toFixed(1)}m (stamina ${s1.toFixed(2)}, state ${st1})`);
if (st1 !== 'PLAYING') fail(`game ended during sprint phase (${st1})`);
if (d1 <= d0 + 1.5) fail(`sprint did not meaningfully outrun the hunter (+${(d1 - d0).toFixed(1)}m)`);

// Phase 2: keep Shift held until exhausted, then measure jog closure for 6s.
await page.waitForTimeout(3500); // burn the rest of the bar
const d2 = await dist();
const s2 = await stamina();
await page.waitForTimeout(6000);
const d3 = await dist();
await page.keyboard.up('w');
await page.keyboard.up('Shift');
const rate = (d2 - d3) / 6;
console.log(`tired jog 6s: ${d2.toFixed(1)}m -> ${d3.toFixed(1)}m (closure ${rate.toFixed(2)} m/s, stamina was ${s2.toFixed(2)})`);
if (d3 < 2.5) fail('hunter caught the jogging player within the micro-test window');
if (rate > 2.0) fail(`jog closure too fast: ${rate.toFixed(2)} m/s (should be ~1)`);

console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
if (errors.length) process.exitCode = 1;
console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS');
await browser.close();
