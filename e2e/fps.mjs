// Measures frame rate in headless Chromium (software rendering, so far slower than a phone GPU) and shows the adaptive fallback.
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [label, url, dpr] of [['q0 bloom + reflections, DPR 2 (capped 1.75)', '?q=high', 2], ['q1 no bloom/reflections, glow sprites, DPR 2 (capped 1.5)', '?q=low', 2], ['q2 lightest, DPR 1', '?q=lowest', 2], ['adaptive (starts full, drops effects when slow), DPR 2', '', 2]]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('http://localhost:5199/supermarket-game/' + url);
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => new Promise((res) => { const s = window.__shop.scene; s.frames = 0; setTimeout(() => res({ fps: +(s.frames / 8).toFixed(1), quality: s.quality, calls: s.renderer.info.render.calls, tris: s.renderer.info.render.triangles }), 8000); }));
  console.log(label, JSON.stringify(r));
  await ctx.close();
}
await browser.close();
