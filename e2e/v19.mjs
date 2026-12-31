// Shots of the staff screens and the shop with all three employees, at 390x844 and 360x800.
// Usage: node e2e/v19.mjs [baseUrl] [outDir]
import { chromium } from 'playwright';
import fs from 'node:fs';
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const OUT = process.argv[3] ?? process.env.OUT ?? '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v19/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
for (const [W, H] of [[390, 844], [360, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { const R = Date; const base = new R(2027, 0, 4, 9, 40).getTime(); const t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
  const page = await ctx.newPage(); page.on('pageerror', (e) => console.log('ERROR', e.message));
  const shot = async (n) => { await page.waitForTimeout(450); await page.screenshot({ path: `${OUT}${n}-${W}.png` }); };
  const act = async (a) => { await page.locator(`[data-act="${a}"]`).first().click(); await page.waitForTimeout(500); };
  const quiet = async () => { await page.waitForTimeout(3700); };
  const jump = async (h) => { await page.evaluate((h) => { const g = window.__shop; g.state.skipMs += h * 3600_000; }, h); };
  const skip = async (h) => { // the real skip-ahead popover, one week or one day or one hour at a time
    for (const n of [168, 24, 1]) while (h >= n) { h -= n; const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up(); await page.waitForTimeout(250); await act(`skip:${n}`); if (h > 0 && await page.locator('[data-act="reportClose"]').count()) await act('reportClose'); }
  };
  void jump;
  await page.goto(URL); await page.waitForTimeout(1200);
  await page.fill('#shopname', 'Fig & Barrel'); await act('open'); await page.waitForTimeout(4000);
  await page.evaluate(() => { const s = window.__shop.state; s.questions = []; s.cash = 3400; s.rep = 60; window.__shop.refresh(); });
  await page.evaluate(() => { const p = document.querySelector('#panel'), r = p.querySelector('.staffrow'); p.scrollTop = r.offsetTop - 60; }); await shot('01-shop-tab-staff-row');
  await act('staff'); await shot('02-staff-for-hire');
  await page.evaluate(() => { document.querySelector('#panel').scrollTop = 330; }); await shot('03-staff-for-hire-2');
  await page.evaluate(() => { document.querySelector('#panel').scrollTop = 9999; }); await shot('04-staff-for-hire-3');
  await page.evaluate(() => { window.__shop.state.cash = 300; window.__shop.refresh(); document.querySelector('#panel').scrollTop = 0; }); await shot('05-not-enough-cash');
  await page.evaluate(() => { window.__shop.state.cash = 6400; window.__shop.refresh(); });
  await act('hire:tomas'); await shot('06-hired-starts-tomorrow'); await act('hire:priya'); await act('hire:gus'); await quiet();
  // four days with repeat orders
  await page.evaluate(() => { const s = window.__shop.state; for (const [i, pid] of ['bread', 'milk', 'chicken', 'water', 'bananas', 'snacks', 'eggs', 'cheese', 'coffee', 'pasta'].entries()) { s.plan[i] = pid; } s.standing = ['bread', 'milk', 'chicken', 'water', 'bananas', 'eggs'].map((pid, i) => ({ id: i + 1, pid, qty: { bread: 75, milk: 60, chicken: 25, water: 70, bananas: 50, eggs: 25 }[pid], days: [0, 1, 2, 3, 4, 5, 6], paused: false, from: 0 })); });
  await skip(24 * 3); await shot('07-report-top'); 
  for (const [n, sel] of [['08-report-staff', 'YOUR STAFF'], ['09-report-profit', 'PROFIT']]) { await page.evaluate((t) => { const r = document.querySelector('.receipt'); const e = [...r.querySelectorAll('div')].find((x) => x.textContent === t); if (e) r.scrollTop = e.offsetTop - r.offsetTop - 20; }, sel); await shot(n); }
  await act('reportClose'); await quiet();
  await page.evaluate(() => { window.__shop.state.questions = []; window.__shop.show('shop'); });
  await shot('10-shop-tab');
  await act('staff'); await shot('11-staff-working');
  await page.evaluate(() => { document.querySelector('#panel').scrollTop = 330; }); await shot('12-staff-working-2');
  await page.evaluate(() => { document.querySelector('#panel').scrollTop = 0; });
  await act('askgo:tomas'); await page.evaluate(() => { document.querySelector('.card.confirm').scrollIntoView({ block: 'center' }); }); await shot('13-let-go-confirm'); await act('keep');
  await page.evaluate(() => { const s = window.__shop.state, m = s.staff[1]; m.mood = 14; m.low = 3; const d = new Date(window.__shop.now()); d.setHours(7, 0, 0, 0); d.setDate(d.getDate() + 3); m.notice = d.getTime(); m.why = [{ id: 'waste', d: -9, ts: window.__shop.now() - 2e7 }, { id: 'waste', d: -9, ts: window.__shop.now() - 9e7 }]; window.__shop.refresh(); [...document.querySelectorAll('.card.stf')][1].scrollIntoView({ block: 'start' }); }); await shot('14-notice');
  for (const [i, who, key] of [[15, 'tomas', 'credit'], [16, 'priya', 'shelter'], [17, 'gus', 'mop']]) { await page.evaluate(([w, k]) => { const g = window.__shop; g.state.staffAsk = { id: 90, who: w, key: k, ts: g.now() }; g.show('shop'); }, [who, key]); await page.waitForTimeout(400); await shot(`${i}-asks-${who}`); }
  await page.evaluate(() => { const g = window.__shop; g.state.staffAsk = undefined; g.state.staff[1].mood = 70; g.state.staff[1].low = 0; delete g.state.staff[1].notice; g.show('money'); }); await page.waitForTimeout(400); await shot('18-money');
  await page.evaluate(() => { document.querySelector('#panel').scrollTop = 230; }); await shot('19-money-2');
  if (await page.locator('.tab-x').count()) void 0;
  await act('close'); await page.waitForTimeout(9000);
  for (const i of [1, 2, 3]) { await shot(`2${i - 1}-shop-with-all-three-${i}`); await page.waitForTimeout(5000); }
  if (W === 390) { // close up: the till with Tomás, and the owner in the coffee corner
    await page.evaluate(() => window.__shop.scene.focusArt(520, 420, 2.6)); await page.waitForTimeout(900); await shot('23-close-till');
    await page.evaluate(() => window.__shop.scene.focusArt(230, 420, 2.6)); await page.waitForTimeout(900); await shot('24-close-corner');
    for (const w of ['priya', 'gus']) { await page.evaluate((w) => { const s = window.__shop.scene, x = s.walkers.find((v) => v.sprite === w); s.focusArt(x.x, x.y - 30, 2.6); }, w); await page.waitForTimeout(700); await shot(`25-close-${w}`); }
  }
  await ctx.close();
}
// the keyed walk frames and the standing pictures of the three, on dark and on light
for (const n of ['tomas', 'priya', 'gus']) {
  const data = (f) => `data:image/webp;base64,${fs.readFileSync(new globalThis.URL(`../src/art/people/${f}.webp`, import.meta.url)).toString('base64')}`;
  const p = await browser.newPage({ viewport: { width: 1500, height: 100 } });
  const block = (bg) => `<div style="background:${bg};padding:16px"><img src="${data(n)}" style="height:380px;display:block;margin:0 auto 12px"><img src="${data(n + '-walk')}" style="width:1468px;display:block"></div>`;
  await p.setContent(`<body style="margin:0">${block('#14100e')}${block('#ffffff')}`); await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}30-keyed-${n}.png`, fullPage: true }); await p.close();
}
await browser.close(); console.log('shots in', OUT);
