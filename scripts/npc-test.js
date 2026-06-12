// Drives the player toward the nearest villager and confirms FLEE triggers,
// then confirms the villager calms back down once out of range.
import { chromium } from 'playwright';

// Headed: headless Chromium software-renders skinned meshes at ~2fps, which
// makes timing-based behavior tests meaningless.
const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.waitForTimeout(4500);
await page.keyboard.press('Enter'); // dismiss the Phase 3 START screen
await page.waitForTimeout(300);

const snapshot = () =>
  page.evaluate(() => {
    const { npcs, character } = window.__lakewalk;
    const p = character.root.position;
    return {
      player: [p.x, p.z],
      npcs: npcs.villagers.map((v) => ({
        state: v.state,
        anim: v.anim,
        x: v.root.position.x,
        z: v.root.position.z,
        dist: Math.hypot(v.root.position.x - p.x, v.root.position.z - p.z),
      })),
    };
  });

const aimAtNearest = () =>
  page.evaluate(() => {
    const { npcs, character, cameraRig } = window.__lakewalk;
    const p = character.root.position;
    let best = null;
    let bestD = 1e9;
    for (const v of npcs.villagers) {
      const d = Math.hypot(v.root.position.x - p.x, v.root.position.z - p.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    const n = best.root.position;
    // Does the straight segment p->n dip into the lake (circle r=24 at 0,0)?
    const dx = n.x - p.x;
    const dz = n.z - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const t = Math.max(0, Math.min(1, -(p.x * dx + p.z * dz) / (len * len)));
    const cx = p.x + dx * t;
    const cz = p.z + dz * t;
    let dirX;
    let dirZ;
    if (Math.hypot(cx, cz) > 24) {
      dirX = dx / len;
      dirZ = dz / len;
    } else {
      // Walk the shoreline: tangent in the villager's angular direction,
      // pushed outward when too close to the water.
      const pr = Math.hypot(p.x, p.z) || 1;
      const cross = p.x * n.z - p.z * n.x; // sign picks the short way around
      const s = cross > 0 ? 1 : -1;
      dirX = (-p.z / pr) * s;
      dirZ = (p.x / pr) * s;
      const out = Math.max(0, 26 - pr) * 0.15;
      dirX += (p.x / pr) * out;
      dirZ += (p.z / pr) * out;
      const dl = Math.hypot(dirX, dirZ) || 1;
      dirX /= dl;
      dirZ /= dl;
    }
    // Player forward = -(sin yaw, cos yaw): aim forward along dir.
    cameraRig.yaw = Math.atan2(-dirX, -dirZ);
    return bestD;
  });

let s = await snapshot();
console.log('initial states:', s.npcs.map((n) => `${n.state}@${n.dist.toFixed(0)}m`).join(' '));

await page.keyboard.down('Shift');
await page.keyboard.down('w');

let fleeSeen = false;
let fleeShot = false;
for (let i = 0; i < 90; i++) {
  await aimAtNearest();
  await page.waitForTimeout(300);
  s = await snapshot();
  if (i % 6 === 0) {
    const nearest = Math.min(...s.npcs.map((n) => n.dist));
    console.log(
      `t=${(i * 0.3).toFixed(1)}s player=(${s.player[0].toFixed(1)},${s.player[1].toFixed(1)}) nearest=${nearest.toFixed(1)}`
    );
  }
  const fleeing = s.npcs.filter((n) => n.state === 'FLEE');
  if (fleeing.length && !fleeSeen) {
    fleeSeen = true;
    console.log(
      `FLEE triggered at dist ${Math.min(...fleeing.map((n) => n.dist)).toFixed(1)} (anim=${fleeing[0].anim})`
    );
  }
  // Screenshot a beat after the trigger so the run crossfade has finished.
  if (fleeSeen && !fleeShot && i > 2) {
    await page.screenshot({ path: 'shots/p2m3-flee.png' });
    fleeShot = true;
    break;
  }
}
await page.keyboard.up('w');
await page.keyboard.up('Shift');

if (!fleeSeen) {
  console.log('FAIL: no villager entered FLEE');
  process.exitCode = 1;
} else {
  // Wait for the fleeing villager to get out of range and calm down.
  let calmed = false;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(400);
    s = await snapshot();
    if (s.npcs.every((n) => n.state !== 'FLEE')) {
      calmed = true;
      break;
    }
  }
  console.log(calmed ? 'villager calmed down (left FLEE past safe distance)' : 'FAIL: still fleeing after 16s');
  if (!calmed) process.exitCode = 1;
  const bad = s.npcs.find((n) => !Number.isFinite(n.x) || !Number.isFinite(n.z));
  if (bad) {
    console.log('FAIL: NaN position', bad);
    process.exitCode = 1;
  }
  console.log('final states:', s.npcs.map((n) => `${n.state}/${n.anim}@${n.dist.toFixed(0)}m`).join(' '));
}

console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'no page errors');
if (errors.length) process.exitCode = 1;
await browser.close();
