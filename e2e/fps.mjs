// Measures frame rate in headless Chromium (software rendering, so far slower than a phone GPU) and shows the adaptive fallback.
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [label, url, dpr] of [['full effects, DPR 2', '?q=high', 2], ['full effects, DPR 1', '?q=high', 1], ['adaptive (starts full, drops effects when slow), DPR 2', '', 2]]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('http://localhost:5199/supermarket-game/' + url);
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => new Promise((res) => { const s = window.__shop.scene; s.frames = 0; setTimeout(() => res({ fps: +(s.frames / 8).toFixed(1), quality: s.quality, calls: s.renderer.info.render.calls, tris: s.renderer.info.render.triangles }), 8000); }));
  console.log(label, JSON.stringify(r));
  await ctx.close();
}
await browser.close();
