// Living shop screenshots at 390x844 (DPR 2): people mid-step, zoomed shelves and counter, a panned corner, the owner walking a chore,
// the first-time hint, plus filmstrips (6 frames, 100 ms apart) of one person walking and of the cashier greeting. OUT = playable-test-shots-v12.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v12/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(); const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
const shot = async (n, clip) => { await page.waitForTimeout(500); await page.screenshot({ path: OUT + n + '.png', ...(clip ? { clip } : {}) }); console.log(OUT + n + '.png'); };
const sc = (js) => page.evaluate(js);
await sc(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.state.dirt = 70; h.state.garbage = 60; h.refresh(); });
await sc(() => { document.querySelector('#tabs button.on')?.click(); }); // panel closed
await page.waitForTimeout(500);
await sc(() => { window.__shop.scene.rush(6); window.__shop.scene.seedCustomers(3); });
await page.waitForTimeout(6000);
await shot('01-unzoomed-people-mid-step');
await sc(() => window.__shop.scene.focusArt(330, 470, 2)); await shot('02-zoom-shelves', null);
await sc(() => window.__shop.scene.focusArt(540, 440, 2)); await shot('03-zoom-counter-cashier');
await sc(() => window.__shop.scene.focusArt(0, 0, 2)); await shot('04-panned-to-corner');
await sc(() => window.__shop.scene.resetView(false)); await page.waitForTimeout(400);
// owner walking a chore: open the Shop tab, press Clean, catch her on the way
await sc(() => { document.querySelector('[data-act="tab:shop"]')?.click(); }); await page.waitForTimeout(600);
await page.locator('[data-act="clean"]').first().click({ force: true });
await page.waitForTimeout(1100); await shot('05-owner-walking-to-the-dirt');
await page.waitForTimeout(6000);
// filmstrips
async function strip(name, pick, zoomJs) {
  if (zoomJs) await sc(zoomJs); await page.waitForTimeout(500);
  const frames = [];
  for (let i = 0; i < 6; i++) {
    const r = await page.evaluate(pick);
    const w = 150, h = 190, x = Math.max(0, Math.min(390 - w, r.x - w / 2)), y = Math.max(0, Math.min(844 - h, r.y - h * 0.72));
    frames.push((await page.screenshot({ clip: { x, y, width: w, height: h } })).toString('base64'));
    await page.waitForTimeout(100);
  }
  const p2 = await ctx.newPage();
  await p2.setViewport?.({ width: 6 * 150 * 2, height: 380 }).catch(() => {});
  await p2.setViewportSize({ width: 6 * 150 + 5 * 6 + 16, height: 190 + 16 });
  await p2.setContent(`<body style="margin:8px;background:#0b1220;display:flex;gap:6px">${frames.map((f) => `<img style="width:150px;height:190px" src="data:image/png;base64,${f}">`).join('')}</body>`);
  await p2.screenshot({ path: OUT + name + '.png' }); await p2.close(); console.log(OUT + name + '.png');
}
// one person walking: the first customer that is moving inside the shop
await sc(() => { window.__shop.scene.resetView(false); document.querySelector('#tabs button.on') || document.querySelector('[data-act="tab:shop"]')?.click(); });
await sc(() => { document.querySelector('#tabs button.on')?.click(); });
await sc(() => window.__shop.scene.rush(3)); await page.waitForTimeout(7000);
await sc(() => { window.__shop.scene.focusArt(300, 540, 1.5); });
await sc(() => { window.__pick = null; });
await strip('06-filmstrip-person-walking', () => {
  if (!window.__pick || !window.__pick.isConnected) {
    const els = [...document.querySelectorAll('.stage .pp[data-mv="1"]')].filter((e) => !e.querySelector('.hd'));
    for (const e of els) { const r = e.querySelector('.bd').getBoundingClientRect(); if (r.left > 30 && r.right < 360 && r.top > 100 && r.bottom < 700) { window.__pick = e; break; } }
  }
  const r = (window.__pick ?? document.querySelector('.stage .pp')).querySelector('.bd').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.bottom };
});
// the cashier greeting a customer who steps up to pay
await sc(() => { const sc2 = window.__shop.scene; sc2.focusArt(540, 440, 2); });
await page.waitForTimeout(800);
const pos = await sc(() => { const e = [...document.querySelectorAll('.stage .pp')].find((x) => x.querySelector('.hd')); const r = e.querySelector('.bd').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom }; });
const frames2 = [];
await sc(() => window.__shop.scene.seedCustomers(0)); // a customer steps up to the till
for (let i = 0; i < 6; i++) { const w = 150, h = 190; frames2.push((await page.screenshot({ clip: { x: Math.max(0, Math.min(240, pos.x - w / 2)), y: Math.max(0, pos.y - h * 0.78), width: w, height: h } })).toString('base64')); await page.waitForTimeout(100); }
{ const p2 = await ctx.newPage(); await p2.setViewportSize({ width: 6 * 150 + 5 * 6 + 16, height: 206 });
  await p2.setContent(`<body style="margin:8px;background:#0b1220;display:flex;gap:6px">${frames2.map((f) => `<img style="width:150px;height:190px" src="data:image/png;base64,${f}">`).join('')}</body>`);
  await p2.screenshot({ path: OUT + '07-filmstrip-cashier-greeting.png' }); await p2.close(); console.log(OUT + '07-filmstrip-cashier-greeting.png'); }
// the hint, as a first-time player sees it
await sc(() => { const h = window.__shop; h.state.panHint = false; h.refresh(); });
await page.reload(); await page.waitForTimeout(2800);
await sc(() => { document.querySelector('#tabs button.on')?.click(); });
await shot('08-first-time-hint');
await browser.close();
console.log('errors:', errors);
