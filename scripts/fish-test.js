// Waits for fish jumps: screenshots one mid-arc and one during the splash,
// and asserts every spawn point is genuinely underwater.
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.waitForTimeout(4500);

// Aim the camera across the lake so jumps are in frame.
await page.evaluate(() => {
  window.__lakewalk.cameraRig.yaw = 0;
  window.__lakewalk.cameraRig.pitch = 0.25;
});

const spawns = [];
let arcShot = false;
let splashShot = false;
const deadline = Date.now() + 45000;
while (Date.now() < deadline && (!arcShot || !splashShot)) {
  const s = await page.evaluate(() => {
    const f = window.__lakewalk.fish;
    return {
      state: f.state,
      t: f.jumpT,
      spawn: f.lastSpawn,
      y: f.fish.position.y,
    };
  });
  if (s.state === 'jumping' && s.y > 0.6 && !arcShot) {
    await page.screenshot({ path: 'shots/p2m4-fish-arc.png' });
    arcShot = true;
    spawns.push(s.spawn);
    console.log(`arc shot at y=${s.y.toFixed(2)} spawn=(${s.spawn.x.toFixed(1)},${s.spawn.z.toFixed(1)}) ground=${s.spawn.ground.toFixed(2)}`);
  }
  if (s.state === 'splash' && !splashShot) {
    await page.screenshot({ path: 'shots/p2m4-fish-splash.png' });
    splashShot = true;
    spawns.push(s.spawn);
    console.log('splash shot captured');
  }
  await page.waitForTimeout(60);
}

const wet = spawns.every((sp) => sp.ground < -0.6);
console.log(arcShot && splashShot ? 'captured arc + splash' : `TIMEOUT: arc=${arcShot} splash=${splashShot}`);
console.log(wet ? 'all spawns underwater' : 'FAIL: spawn on land!');
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
process.exitCode = arcShot && splashShot && wet && !errors.length ? 0 : 1;
await browser.close();
