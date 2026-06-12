// Functional check for the virtual joystick: drag it forward, confirm the
// character moves and the controls hint fades after first input.
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: false }); // real GPU for real movement
const page = await browser.newPage({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.waitForTimeout(3500);

// Phase 3: first tap dismisses the START screen (that's the mobile begin UX).
await page.mouse.click(422, 100);
await page.waitForTimeout(400);

const before = await page.screenshot({ path: 'shots/m6-joy-before.png' });

// Joystick center: left 28 + 60, bottom 28 + 60.
const cx = 88;
const cy = 390 - 88;
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx, cy - 50, { steps: 5 }); // push forward
await page.waitForTimeout(2000);
await page.screenshot({ path: 'shots/m6-joy-during.png' });
await page.mouse.up();

await page.waitForTimeout(3600); // 1.8s delay + fade
const hintOpacity = await page.evaluate(
  () => getComputedStyle(document.querySelector('.hud-hint')).opacity
);
console.log('hint opacity after input ~5.6s:', hintOpacity);
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no page errors');
await browser.close();
process.exitCode = errors.length ? 1 : 0;
