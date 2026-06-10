// Bisect the post pipeline: toggle passes and report average canvas luma.
import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => console.log('[page]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', String(e)));

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.waitForTimeout(3500);

const luma = async () =>
  page.evaluate(() => {
    const c = document.querySelector('canvas');
    const off = document.createElement('canvas');
    off.width = 64;
    off.height = 36;
    const ctx = off.getContext('2d');
    ctx.drawImage(c, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return (sum / (d.length / 4)).toFixed(1);
  });

console.log('all passes on, luma:', await luma());

await page.evaluate(() => (window.__lakewalk.post.bloom.enabled = false));
await page.waitForTimeout(300);
console.log('bloom off, luma:', await luma());

await page.evaluate(() => {
  window.__lakewalk.post.bloom.enabled = true;
  window.__lakewalk.post.ssao.enabled = false;
});
await page.waitForTimeout(300);
console.log('ssao off (bloom on), luma:', await luma());

await browser.close();
