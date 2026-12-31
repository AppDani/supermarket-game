// Busy shop shots at 390x844 (DPR 2): every look at most once. OUT = playable-test-shots-v15.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v15/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage();
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.addStyleTag({ content: '#toast{display:none!important}' });
await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.refresh(); h.show('shop'); document.querySelector('#tabs button.on')?.click(); });
const step = (s) => page.evaluate((s) => { const sc = window.__shop.scene; sc.update({ ...sc.lastOpts, perHour: 40 }); for (let i = 0; i < s * 10; i++) sc.step(0.1); return sc.walkers.map((w) => w.sprite).join(','); }, s);
await page.evaluate(() => { { const sc = window.__shop.scene; sc.walkers.forEach((w) => w.el.remove()); sc.walkers.length = 0; } window.__shop.scene.rush(8); window.__shop.scene.seedCustomers(6); });
for (const [i, s] of [[1, 14], [2, 20], [3, 16]]) { const l = await step(s); await page.waitForTimeout(300); await page.screenshot({ path: OUT + `0${i}-busy-shop.png` }); console.log(i, l); }
await browser.close();
