// Milestone-1 game-flow test: START gate, stamina drain, WIN via test hooks,
// restart fully resets world state. Headed (real GPU) like all timing tests.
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

const snap = () =>
  page.evaluate(() => {
    const { game, controller, npcs, character } = window.__lakewalk;
    return {
      state: game.state,
      enabled: controller.enabled,
      stamina: controller.stamina,
      alive: npcs.aliveCount(),
      pos: [character.root.position.x, character.root.position.z],
      elapsed: game.elapsed,
    };
  });

// 1. START screen: controller disabled, W does nothing.
let s = await snap();
if (s.state !== 'START' || s.enabled) fail(`expected START/disabled, got ${s.state}/${s.enabled}`);
await page.screenshot({ path: 'shots/p3m1-start.png' });
await page.keyboard.down('w');
await page.waitForTimeout(800);
await page.keyboard.up('w');
let s2 = await snap();
if (Math.hypot(s2.pos[0] - s.pos[0], s2.pos[1] - s.pos[1]) > 0.1) fail('player moved on START screen');

// 2. Enter begins the game.
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
s = await snap();
if (s.state !== 'PLAYING' || !s.enabled) fail(`expected PLAYING/enabled, got ${s.state}/${s.enabled}`);

// 3. Sprint drains stamina.
await page.keyboard.down('Shift');
await page.keyboard.down('w');
await page.waitForTimeout(3000);
await page.keyboard.up('w');
await page.keyboard.up('Shift');
s = await snap();
if (s.stamina > 0.7) fail(`stamina did not drain (still ${s.stamina.toFixed(2)})`);
console.log(`stamina after 3s sprint: ${s.stamina.toFixed(2)}`);
await page.screenshot({ path: 'shots/p3m1-hud.png' });

// 4. WIN when all villagers are gone (test-hook kill; real tagging is M2).
await page.evaluate(() => {
  for (const v of window.__test.villagers) {
    v.alive = false;
    v.root.visible = false;
  }
});
await page.waitForTimeout(400);
s = await snap();
if (s.state !== 'WIN') fail(`expected WIN, got ${s.state}`);
await page.screenshot({ path: 'shots/p3m1-win.png' });

// 5. Enter restarts: back to START with the world fully reset.
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
s = await snap();
if (s.state !== 'START') fail(`expected START after restart, got ${s.state}`);
if (s.alive !== 5) fail(`expected 5 villagers after restart, got ${s.alive}`);
if (s.stamina < 1) fail(`stamina not reset (${s.stamina})`);
if (s.elapsed !== 0) fail(`timer not reset (${s.elapsed})`);
if (Math.hypot(s.pos[0] - 0, s.pos[1] - 30) > 0.5) fail(`player not at spawn (${s.pos})`);
console.log('restart reset: 5 villagers, stamina 1, timer 0, player at spawn');

console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
if (errors.length) process.exitCode = 1;
console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS');
await browser.close();
