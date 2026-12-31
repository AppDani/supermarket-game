// v16 shots at 390x844 (DPR 2): (1) a strip, one frame every 8 s for 160 s with a customer question left unanswered, (2) three busy-shop shots. OUT = playable-test-shots-v16.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v16/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.addStyleTag({ content: '#toast{display:none!important}' });
const sc = (f, a) => page.evaluate(f, a);
await sc(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.refresh(); h.show('shop'); document.querySelector('#tabs button.on')?.click(); });
await page.waitForTimeout(600);
// 1. the strip: question left open
await sc(() => { const s = window.__shop.scene; s.rush(6); s.seedCustomers(4); window.__shop.ask('lactosefree'); document.querySelector('#tabs button.on')?.click(); });
const sheet = await ctx.newPage(); await sheet.setViewportSize({ width: 1500, height: 900 });
const imgs = [];
for (let i = 0; i < 20; i++) {
  if (i % 5 === 2) await sc(() => { const s = window.__shop.scene; s.rush(3); s.seedCustomers(3); });
  await sc(() => { document.querySelector('#tabs button.on')?.click(); });
  imgs.push([(await page.screenshot({ clip: { x: 0, y: 90, width: 390, height: 400 } })).toString('base64'), i * 8]);
  await page.waitForTimeout(8000);
}
await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:12px sans-serif">${imgs.map(([s, t]) => `<div style="display:inline-block;margin:2px"><img style="width:290px;display:block" src="data:image/png;base64,${s}">${t}s</div>`).join('')}</body>`);
await sheet.waitForTimeout(300); await sheet.screenshot({ path: OUT + '01-strip-question-open-160s.png', fullPage: true });
// 2. busy shots (stepped by hand)
await sc(() => { const h = window.__shop; h.state.questions = []; h.refresh(); const s = h.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; s.rush(8); s.seedCustomers(6); });
for (const [i, secs] of [[2, 14], [3, 22], [4, 18]]) {
  await sc((secs) => { const s = window.__shop.scene; s.update({ ...s.lastOpts, perHour: 40 }); for (let k = 0; k < secs * 10; k++) s.step(0.1); return 0; }, secs);
  await page.waitForTimeout(300); await page.screenshot({ path: OUT + `0${i}-busy-shop.png` });
}
console.log('errors', JSON.stringify(errors));
await browser.close();
