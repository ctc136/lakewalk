// Hunter verification: spawns on first tag (with banner), closes distance on
// open ground, red vignette near the player, catch ends the game, restart
// removes it. Headed, ?test=1.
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

// 1. First tag spawns the Hunter with the roar banner.
await page.evaluate(() => window.__test.tag(0));
await page.waitForTimeout(350);
let s = await page.evaluate(() => ({
  active: window.__test.hunter.active,
  banner: !!document.querySelector('.roar-banner'),
  dist: window.__test.hunter.distanceTo(window.__lakewalk.character.root.position),
}));
if (!s.active) fail('hunter did not spawn on first tag');
if (!s.banner) fail('no roar banner');
console.log(`hunter spawned at ${s.dist.toFixed(1)}m with banner`);
await page.screenshot({ path: 'shots/p3m3-spawn.png' });

// 2. Gets around the lake (player standing still). It spawns dead opposite,
// so it must circle the shore — the old straight-line chase stalled at ~50m.
const d0 = s.dist;
await page.waitForTimeout(15000);
const d1 = await page.evaluate(() =>
  window.__test.hunter.distanceTo(window.__lakewalk.character.root.position)
);
if (d1 >= 30) fail(`hunter not getting around the lake: ${d0.toFixed(1)} -> ${d1.toFixed(1)} in 15s`);
console.log(`hunter closed ${d0.toFixed(1)} -> ${d1.toFixed(1)}m in 15s`);

// 3. Vignette at close range.
await page.evaluate(() => window.__test.teleportHunterToPlayer(8));
await page.waitForTimeout(300);
const vig = await page.evaluate(() => window.__lakewalk.post.vignette.uniforms.uIntensity.value);
if (vig < 0.5) fail(`vignette weak at 8u: ${vig.toFixed(2)}`);
console.log(`vignette intensity at ~8u: ${vig.toFixed(2)}`);
await page.screenshot({ path: 'shots/p3m3-vignette.png' });

// 4. Catch → GAMEOVER.
await page.evaluate(() => window.__test.teleportHunterToPlayer(1.4));
await page.waitForTimeout(1600);
s = await page.evaluate(() => ({ state: window.__lakewalk.game.state }));
if (s.state !== 'GAMEOVER') fail(`expected GAMEOVER after catch, got ${s.state}`);
console.log('catch -> GAMEOVER');
await page.screenshot({ path: 'shots/p3m3-gameover.png' });

// 5. Restart clears the Hunter and restores the world.
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
s = await page.evaluate(() => ({
  state: window.__lakewalk.game.state,
  active: window.__test.hunter.active,
  visible: window.__test.hunter.root.visible,
  alive: window.__lakewalk.npcs.aliveCount(),
}));
if (s.state !== 'START') fail(`expected START, got ${s.state}`);
if (s.active || s.visible) fail('hunter survived restart');
if (s.alive !== 5) fail(`expected 5 villagers after restart, got ${s.alive}`);
console.log('restart: hunter gone, 5 villagers, START screen');

// 6. WIN path with hunter active: tag all 5 — hunter must not block the win.
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await page.evaluate(() => window.__test.tagAll());
await page.waitForTimeout(800);
s = await page.evaluate(() => ({ state: window.__lakewalk.game.state }));
if (s.state !== 'WIN') fail(`expected WIN after tagAll, got ${s.state}`);
console.log('tagAll -> WIN with hunter active');
await page.screenshot({ path: 'shots/p3m3-win.png' });

console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
if (errors.length) process.exitCode = 1;
console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS');
await browser.close();
