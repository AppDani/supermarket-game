// Owner walking test shots at 390x844 (DPR 2): an 8-frame filmstrip on the shop background, an unzoomed shot and a zoomed shot while she walks. OUT = playable-test-shots-v13.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v13/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(); const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
const sc = (f, a) => page.evaluate(f, a);
await page.addStyleTag({ content: '#toast { display: none !important; }' });
const prep = async () => { await sc(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.state.dirt = 80; h.state.energy = 100; h.refresh(); }); await sc(() => { document.querySelector('#tabs button.on')?.click(); }); await page.waitForTimeout(700); };
const owner = () => sc(() => { const e = document.querySelector('.stage .pp .wk:not(.cw)'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.56, y: r.bottom, h: r.height, mv: e.closest('.pp').dataset.mv }; });
const startChore = async () => { await sc(() => window.__shop.show('shop')); await page.waitForTimeout(400); await page.locator('[data-act="clean"]').first().click({ force: true }); await sc(() => { document.querySelector('#tabs button.on')?.click(); }); };
// 1. unzoomed, mid-walk
await prep(); await startChore(); await page.waitForTimeout(1200);
await page.screenshot({ path: OUT + '01-unzoomed-walking.png' }); console.log(OUT + '01-unzoomed-walking.png');
await page.waitForTimeout(8000);
// 2. zoomed on her while she walks
await sc(() => { window.__shop.state.dirt = 80; window.__shop.refresh(); });
await startChore(); await page.waitForTimeout(1700);
const pos = (await sc(() => window.__shop.scene.ownerPos())) ?? { x: 400, y: 480 };
await sc((p) => window.__shop.scene.focusArt(p.x, p.y - 30, 2), pos); await page.waitForTimeout(500);
await page.screenshot({ path: OUT + '02-zoomed-walking.png' }); console.log(OUT + '02-zoomed-walking.png');
await page.waitForTimeout(8000);
// 3. the filmstrip: 8 frames, 100 ms apart, around her, on the shop background
await sc(() => window.__shop.scene.resetView(false));
await sc(() => { window.__shop.state.dirt = 80; window.__shop.refresh(); });
await sc(() => window.__shop.scene.focusArt(330, 470, 1.7));
await startChore(); await page.waitForTimeout(1100);
const frames = [];
for (let i = 0; i < 8; i++) {
  const o = await owner();
  if (o) { const w = 170, h = 230, x = Math.max(0, Math.min(390 - w, o.x - w / 2)), y = Math.max(0, Math.min(844 - h, o.y - h * 0.86)); frames.push((await page.screenshot({ clip: { x, y, width: w, height: h } })).toString('base64')); }
  await page.waitForTimeout(100);
}
const p2 = await ctx.newPage(); await p2.setViewportSize({ width: 8 * 170 + 7 * 6 + 16, height: 246 });
await p2.setContent(`<body style="margin:8px;background:#0b1220;display:flex;gap:6px">${frames.map((f) => `<img style="width:170px;height:230px" src="data:image/png;base64,${f}">`).join('')}</body>`);
await p2.screenshot({ path: OUT + '03-filmstrip-owner-walk.png' }); console.log(OUT + '03-filmstrip-owner-walk.png', frames.length, 'frames');
await browser.close(); console.log('errors:', errors);
