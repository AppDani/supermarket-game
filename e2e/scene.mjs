// Scene-only screenshot at 390x844 (DPR 2) with the panel collapsed. HOUR/MIN/NAME/OUT/Q/CLOSED env.
import { chromium } from 'playwright';
import fs from 'node:fs';
const HH = +(process.env.HOUR || 17), MM = +(process.env.MIN || 40), NAME = process.env.NAME || 'scene';
const OUT = process.env.OUT || '/tmp/scene/'; fs.mkdirSync(OUT, { recursive: true });
const Q = process.env.Q || 'high';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(({ __H, __M }) => {
  const R = Date; const base = new R(2026, 11, 29, __H, __M).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } }
  window.Date = D;
}, { __H: HH, __M: MM });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:5199/supermarket-game/?q=${Q}`);
await page.waitForTimeout(1500);
if (await page.locator('[data-act="open"]').count()) await page.locator('[data-act="open"]').click();
await page.waitForTimeout(800);
if (process.env.COLLAPSE !== '0') await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); document.querySelector('[data-act="tab:shop"]')?.click(); });
await page.waitForTimeout(+(process.env.WAIT || 4500));
await page.screenshot({ path: OUT + NAME + '.png' });
console.log(OUT + NAME + '.png', 'errors:', errors, 'fps', await page.evaluate(() => window.__shop.scene.fps));
await browser.close();
