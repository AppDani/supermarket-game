// Shots for design pass 11: a rush group arriving one after another, people passing the island shelf with a clear gap, two busy-shop shots.
// Usage: node e2e/v18.mjs [baseUrl] [outDir]
import { chromium } from 'playwright';
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const OUT = process.argv[3] ?? '../playable-test-shots-v18';
const b = await chromium.launch();
const sheet = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(URL); await p.waitForTimeout(1500);
await p.locator('[data-act="open"]').first().click({ force: true }); await p.waitForTimeout(6000);
await p.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); h.show('shop'); const s = h.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; s.update({ ...s.lastOpts, perHour: 40, open: true }); });
const strip = async (name, clip, n, gap, w = 300) => {
  const imgs = []; const t = Date.now();
  for (let i = 0; i < n; i++) { imgs.push([(await p.screenshot({ clip })).toString('base64'), ((Date.now() - t) / 1000).toFixed(1)]); await p.waitForTimeout(gap); }
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:12px sans-serif">${imgs.map(([s, ms]) => `<div style="display:inline-block;margin:2px"><img style="width:${w}px;display:block" src="data:image/png;base64,${s}">${ms} s</div>`).join('')}</body>`);
  await sheet.waitForTimeout(300); await sheet.screenshot({ path: `${OUT}/${name}`, fullPage: true });
};
// 1. a rush group coming round the corner and along the pavement
await p.evaluate(() => window.__shop.scene.rush(5));
await strip('rush-arrival.png', { x: 0, y: 330, width: 260, height: 150 }, 16, 700, 300);
// 2. past the island in a busy shop
await p.evaluate(() => { const s = window.__shop.scene; s.rush(6); s.seedCustomers(3); });
await p.waitForTimeout(6000);
await strip('past-island.png', { x: 120, y: 215, width: 230, height: 140 }, 20, 400, 300);
// 3. busy-shop shots
await p.evaluate(() => { const s = window.__shop.scene; s.rush(6); s.seedCustomers(4); });
await p.waitForTimeout(9000); await p.screenshot({ path: `${OUT}/busy-shop-1.png` });
await p.waitForTimeout(7000); await p.screenshot({ path: `${OUT}/busy-shop-2.png` });
console.log('errors', JSON.stringify(errs)); await b.close();
