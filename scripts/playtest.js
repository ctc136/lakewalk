// Scripted playtest bot: plays a full run like a middling human — chases the
// nearest villager (shoreline-aware steering), sprint-bursts to close, attacks
// in range, breaks off to flee when the Hunter gets close. Reports outcome.
// Usage: node scripts/playtest.js ["NPC.fleeSpeed:4.2,GAME.stamina.drainPerSec:0.18"]
import { chromium } from 'playwright';

const tune = process.argv[2] || '';
const url = `http://localhost:5173/?test=1${tune ? `&tune=${encodeURIComponent(tune)}` : ''}`;

const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(4500);
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await page.keyboard.down('w');

let shiftDown = false;
const setShift = async (want) => {
  if (want === shiftDown) return;
  shiftDown = want;
  if (want) await page.keyboard.down('Shift');
  else await page.keyboard.up('Shift');
};

const deadline = Date.now() + (parseFloat(process.env.MAXMIN) || 5) * 60 * 1000;
let lastAttack = 0;
let result = null;
let tick = 0;
// Sprint latch with hysteresis: engage on a substantial bar, hold until
// empty. Prevents threshold-flapping that dribbles stamina away.
let sprintLatch = false;

while (Date.now() < deadline) {
  const s = await page.evaluate(() => {
    const { game, controller, npcs, character } = window.__lakewalk;
    const hunter = window.__test.hunter;
    const p = character.root.position;
    let nearest = null;
    let nd = 1e9;
    for (const v of npcs.villagers) {
      if (!v.alive) continue;
      const d = Math.hypot(v.root.position.x - p.x, v.root.position.z - p.z);
      if (d < nd) {
        nd = d;
        nearest = [v.root.position.x, v.root.position.z];
      }
    }
    return {
      state: game.state,
      elapsed: game.elapsed,
      tagged: game.tagged,
      stamina: controller.stamina,
      px: p.x,
      pz: p.z,
      nearest,
      nd,
      hunterActive: hunter.active,
      hd: hunter.active ? hunter.distanceTo(p) : 999,
      hx: hunter.root.position.x,
      hz: hunter.root.position.z,
    };
  });

  if (s.state === 'WIN' || s.state === 'GAMEOVER') {
    result = s;
    break;
  }

  if (process.env.TELEMETRY && tick++ % 9 === 0) {
    console.log(
      `t=${s.elapsed.toFixed(0)}s r=${Math.hypot(s.px, s.pz).toFixed(0)} hd=${s.hd === 999 ? '-' : s.hd.toFixed(1)} sta=${s.stamina.toFixed(2)} nd=${s.nd.toFixed(1)} tags=${s.tagged}`
    );
  }

  // Decide steering: flee the hunter when it's close, otherwise hunt.
  let dirX;
  let dirZ;
  let wantSprint = false;
  const threat = s.hunterActive ? Math.max(0, Math.min(1, (22 - s.hd) / 12)) : 0;
  if (threat >= 1) {
    // Kite around the lake: the Hunter can't cut through deep water, so
    // circling the shore ring at r≈30 is the strong escape line.
    const pr = Math.hypot(s.px, s.pz) || 1;
    const cross = s.px * s.hz - s.pz * s.hx;
    const sgn = cross > 0 ? 1 : -1;
    dirX = (-s.pz / pr) * sgn;
    dirZ = (s.px / pr) * sgn;
    const rErr = 30 - pr;
    dirX += (s.px / pr) * Math.max(-0.6, Math.min(0.6, rErr * 0.08));
    dirZ += (s.pz / pr) * Math.max(-0.6, Math.min(0.6, rErr * 0.08));
    wantSprint = true; // under threat: sprint while the bar lasts, tired-jog after
    sprintLatch = true;
  } else if (s.nearest) {
    // Graded avoidance: blend villager pursuit with away-from-hunter as the
    // hunter closes, so the bot never blindly walks into it head-on.
    dirX = (s.nearest[0] - s.px) / (s.nd || 1);
    dirZ = (s.nearest[1] - s.pz) / (s.nd || 1);
    if (threat > 0) {
      const ax = s.px - s.hx;
      const az = s.pz - s.hz;
      const al = Math.hypot(ax, az) || 1;
      dirX = dirX * (1 - threat) + (ax / al) * threat * 1.5;
      dirZ = dirZ * (1 - threat) + (az / al) * threat * 1.5;
    }
    // Latched sprint: engage with a substantial bar, hold until empty.
    if (!sprintLatch && s.stamina > 0.55 && s.nd > 2) sprintLatch = true;
    if (sprintLatch && s.stamina < 0.07 && threat < 0.4) sprintLatch = false;
    wantSprint = sprintLatch;
  } else {
    dirX = 0;
    dirZ = 1;
  }
  const len = Math.hypot(dirX, dirZ) || 1;
  dirX /= len;
  dirZ /= len;

  // Lake-aware: if the straight line dips into the lake, walk the tangent.
  await page.evaluate(
    ([dx, dz]) => {
      const { character, cameraRig } = window.__lakewalk;
      const p = character.root.position;
      const tx = p.x + dx * 12;
      const tz = p.z + dz * 12;
      const t = Math.max(0, Math.min(1, -(p.x * dx + p.z * dz) / 144));
      const cx = p.x + dx * 12 * t;
      const cz = p.z + dz * 12 * t;
      let ox = dx;
      let oz = dz;
      if (Math.hypot(cx, cz) < 23 && Math.hypot(tx, tz) < 26) {
        const pr = Math.hypot(p.x, p.z) || 1;
        const sgn = p.x * (p.z + dz) - p.z * (p.x + dx) > 0 ? -1 : 1;
        ox = (-p.z / pr) * sgn + (p.x / pr) * 0.25;
        oz = (p.x / pr) * sgn + (p.z / pr) * 0.25;
        const l = Math.hypot(ox, oz) || 1;
        ox /= l;
        oz /= l;
      }
      cameraRig.yaw = Math.atan2(-ox, -oz);
    },
    [dirX, dirZ]
  );
  await setShift(wantSprint);

  // Attack when a villager is in range (and not too often).
  if (s.nearest && s.nd < 2.3 && Date.now() - lastAttack > 1100) {
    lastAttack = Date.now();
    await page.keyboard.press('f');
  }

  await page.waitForTimeout(110);
}

await page.keyboard.up('w');
if (shiftDown) await page.keyboard.up('Shift');

if (!result) {
  console.log(`RESULT: TIMEOUT (5min) — likely too hard`);
  const s = await page.evaluate(() => ({
    tagged: window.__lakewalk.game.tagged,
    elapsed: window.__lakewalk.game.elapsed,
  }));
  console.log(`tagged ${s.tagged}/5 in ${s.elapsed.toFixed(0)}s`);
} else {
  console.log(
    `RESULT: ${result.state} — tagged ${result.tagged}/5 in ${result.elapsed.toFixed(0)}s (tune: ${tune || 'defaults'})`
  );
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await browser.close();
