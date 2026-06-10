// Headless verification: loads the page, optionally simulates input, captures screenshots.
// Usage: node scripts/shoot.js <outName> [--keys w:2000,shift+w:1500] [--wait 3000] [--url http://localhost:5173]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const outName = args[0] || 'shot';
const get = (flag, def) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : def;
};
const url = get('--url', 'http://localhost:5173');
const wait = parseInt(get('--wait', '2500'), 10);
const keySpec = get('--keys', null);

mkdirSync('shots', { recursive: true });

// --headed uses the real GPU: required when simulating input over time,
// because headless software rendering runs the loop at ~2fps.
const browser = await chromium.launch({ headless: !args.includes('--headed') });
const touch = args.includes('--touch');
const page = await browser.newPage({
  viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
  hasTouch: touch,
  isMobile: touch,
});

const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(wait);

let shotIndex = 0;
const snap = async (suffix) => {
  const file = `shots/${outName}${suffix ? '-' + suffix : ''}.png`;
  await page.screenshot({ path: file });
  console.log(`saved ${file}`);
  shotIndex++;
};

if (keySpec) {
  await snap('before');
  for (const part of keySpec.split(',')) {
    const [combo, msStr] = part.split(':');
    const ms = parseInt(msStr || '1000', 10);
    const keys = combo.split('+');
    const mapped = keys.map((k) => {
      if (k === 'shift') return 'Shift';
      if (k === 'space') return ' ';
      return k;
    });
    for (const k of mapped) await page.keyboard.down(k);
    await page.waitForTimeout(ms);
    await snap(combo.replace(/\+/g, '_'));
    for (const k of mapped.reverse()) await page.keyboard.up(k);
    await page.waitForTimeout(150);
  }
} else if (!args.includes('--drag') && !args.includes('--scroll')) {
  await snap('');
}

const dragSpec = get('--drag', null);
if (dragSpec) {
  const [dx, dy] = dragSpec.split(',').map(Number);
  await page.mouse.move(640, 360);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(640 + (dx * i) / 10, 360 + (dy * i) / 10);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(600);
  await snap('drag');
}

const scrollSpec = get('--scroll', null);
if (scrollSpec) {
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, Number(scrollSpec));
  await page.waitForTimeout(600);
  await snap('scroll');
}

if (errors.length) {
  console.log('CONSOLE ERRORS:');
  for (const e of errors) console.log('  ' + e);
  process.exitCode = 1;
} else {
  console.log('no console errors');
}

await browser.close();
