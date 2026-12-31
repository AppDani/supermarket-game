// Legs fix shots at 390x844 (DPR 3): filmstrips of the clean and garbage trips (camera follows her), her at the till, a customer at each stand. OUT = playable-test-shots-v14.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v14/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(); const errors = [];
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
const sc = (f, a) => page.evaluate(f, a);
await page.addStyleTag({ content: '#toast { display: none !important; }' });
await sc(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.state.dirt = 80; h.state.garbage = 4; h.state.energy = 100; h.refresh(); h.show('shop'); });
await sc(() => { document.querySelector('#tabs button.on')?.click(); }); await page.waitForTimeout(700);
const owner = () => sc(() => { const o = window.__shop.scene.ownerPos(); return o; });
const startChore = async (act) => { await sc(() => window.__shop.show('shop')); await page.waitForTimeout(300); if (act === 'garbage') await sc(() => window.__shop.scene.ownerWalk('garbage')); else await page.locator(`[data-act="${act}"]`).first().click({ force: true }); await sc(() => { document.querySelector('#tabs button.on')?.click(); }); };
const strip = async (name, act, n, gap, zoom) => {
  await sc(() => { window.__shop.scene.resetView(false); window.__shop.state.dirt = 80; window.__shop.state.garbage = 4; window.__shop.refresh(); });
  await startChore(act); await page.waitForTimeout(250);
  const frames = [];
  for (let i = 0; i < n; i++) {
    const o = await owner();
    if (o) { await sc((p) => window.__shop.scene.focusArt(p.x, p.y - 30, p.z), { ...o, z: zoom }); await page.waitForTimeout(120);
      const r = await sc(() => { const e = document.querySelector('.stage .pp .wk:not(.cw)'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width * 0.5, y: b.bottom, h: b.height }; });
      if (r) { const w = 170, h = 230, x = Math.max(0, Math.min(390 - w, r.x - w / 2)), y = Math.max(0, Math.min(844 - h, r.y - h * 0.8)); frames.push((await page.screenshot({ clip: { x, y, width: w, height: h } })).toString('base64')); } }
    await page.waitForTimeout(gap);
  }
  const cols = Math.ceil(frames.length / 2), p2 = await ctx.newPage(); await p2.setViewportSize({ width: cols * 176 + 16, height: 2 * 236 + 16 });
  await p2.setContent(`<body style="margin:8px;background:#0b1220;display:grid;grid-template-columns:repeat(${cols},170px);gap:6px">${frames.map((f) => `<img style="width:170px;height:230px" src="data:image/png;base64,${f}">`).join('')}</body>`);
  await p2.screenshot({ path: OUT + name }); await p2.close(); console.log(OUT + name, frames.length, 'frames');
  await page.waitForTimeout(3000);
};
await strip("01-filmstrip-clean-trip.png", "clean", 40, 150, 1.6);
await sc(() => window.__shop.scene.resetView(false));
await strip("02-filmstrip-garbage-trip.png", "garbage", 60, 300, 1.4);
// till: wait until the chore is over, then zoom on her at the till
await sc(() => window.__shop.scene.resetView(false)); await page.waitForTimeout(500);
await sc(() => window.__shop.scene.focusArt(530, 430, 2)); await page.waitForTimeout(700);
await page.screenshot({ path: OUT + '03-till-zoom.png' }); console.log('till');
await sc(() => window.__shop.scene.focusArt(500, 430, 1)); await page.waitForTimeout(500);
// customers at each stand
const n = await sc(() => window.__shop.scene.shelvesN ?? 19);
let k = 0;
for (let s = 0; s < 18; s++) {
  const ok = await sc((s) => { const sc = window.__shop.scene; sc.walkers.forEach((w) => w.el.remove()); sc.walkers.length = 0; const w = sc.spawn(false, { stand: s }); if (!w) return null; w.wait = -999; return [w.x, w.y]; }, s);
  if (!ok) continue; k++;
  await sc((p) => window.__shop.scene.focusArt(p[0], p[1] - 30, 2), ok); await page.waitForTimeout(550);
  await page.screenshot({ path: OUT + `04-customer-stand-${String(s).padStart(2, '0')}.png` });
}
console.log('customers', k, 'errors:', errors);
await browser.close();
