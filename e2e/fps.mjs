// Measures the animation frame rate of the painted shop in headless Chromium (software compositing, so far slower than a phone GPU),
// with the shop open and 5 customers walking. There is no 3D and no quality setting any more.
import { chromium } from 'playwright';
const browser = await chromium.launch();
for (const [label, dpr] of [['DPR 2', 2], ['DPR 3', 3]]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('http://localhost:5199/supermarket-game/');
  await page.waitForTimeout(2000);
  if (await page.locator('[data-act="open"]').count()) await page.locator('[data-act="open"]').click();
  await page.evaluate(() => { window.__shop.scene.rush(5); });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => new Promise((res) => { const s = window.__shop.scene; s.frames = 0; s.maxFrameMs = 0; setTimeout(() => res({ fps: +(s.frames / 8).toFixed(1), worstFrameMs: Math.round(s.maxFrameMs), domNodes: document.getElementsByTagName('*').length }), 8000); }));
  console.log(label, JSON.stringify(r));
  await ctx.close();
}
await browser.close();
