// Design pass 7 screenshots at 390x844 (DPR 2) plus target|ours side-by-sides. OUT = playable-test-shots-v9.
import { chromium } from 'playwright';
import fs from 'node:fs';
const GAME_URL = 'http://localhost:5199/supermarket-game/';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v9/';
fs.mkdirSync(OUT, { recursive: true });
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (n) => !ONLY.length || ONLY.includes(n);
const browser = await chromium.launch();
const errors = [];
async function session(h, m) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(({ __H, __M }) => {
    const R = Date; const base = new R(2026, 11, 29, __H, __M).getTime(); const t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } }
    window.Date = D;
  }, { __H: h, __M: m });
  const page = await ctx.newPage();
  page.on('console', (x) => { if (x.type() === 'error') errors.push(x.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(GAME_URL);
  await page.waitForTimeout(1500);
  return { ctx, page };
}
const shots = [];
const shot = async (page, name, wait = 900) => { await page.waitForTimeout(wait); const f = OUT + name + '.png'; await page.screenshot({ path: f }); shots.push(name); console.log(f); };
const target = new URL('../docs/design/game-screen-target.jpg', import.meta.url).pathname;
const b64 = (f, t) => `data:${t};base64,` + fs.readFileSync(f).toString('base64');

{ // ---- dusk, shop open
  const { ctx, page } = await session(17, 40);
  await page.waitForTimeout(2500);
  const click = async (sel) => { await page.locator(sel).first().click({ timeout: 20000, force: true }); await page.waitForTimeout(300); };
  await click('[data-act="open"]'); await page.waitForTimeout(1500);
  await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.state.energy = 100; h.refresh(); });
  if (want('01-main-dusk')) {
    await page.evaluate(() => { const h = window.__shop, s = h.state; s.lots.push({ pid: 'milk', qty: 40, arrive: h.now(), exp: h.now() + 5 * 86400000, boxed: true, unitCost: 1.3, orderId: 77 }); h.refresh(); });
    await shot(page, '01-main-dusk');
    await page.evaluate(() => { const s = window.__shop.state; s.lots = s.lots.filter((l) => l.orderId !== 77); window.__shop.refresh(); });
  }
  if (want('02-customer-question')) {
    await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.ask('lactosefree'); });
    await shot(page, '02-customer-question', 3000);
    await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); });
  }
  if (want('04-orders')) { // the tab as it opens: no clicks, so the panel is not scrolled by the test
    await page.evaluate(() => window.__shop.show('orders')); await shot(page, '04-orders');
  }
  if (want('11-panel-open-counter')) { await page.evaluate(() => window.__shop.show('orders')); await shot(page, '11-panel-open-counter'); }
  if (want('05-shelves')) { // a mix of full, half and empty spots, 12 spots bought
    await page.evaluate(() => {
      const h = window.__shop, s = h.state, t = h.now();
      s.cash = 50000; while (s.plan.length < 12) s.plan.push(null);
      const ids = ['bread', 'milk', 'eggs', 'bananas', 'water', 'pasta', 'coffee', 'toilet', 'apples', 'rice', 'cheese', 'oj'];
      ids.forEach((id, i) => { s.plan[i] = id; }); s.shelves = [...s.plan];
      const level = { bread: 1, milk: 0.35, eggs: 0, bananas: 1, water: 0.3, pasta: 1, coffee: 0.4, toilet: 0, apples: 1, rice: 0.25, cheese: 1, oj: 0 };
      const goodDay = { bread: 70, milk: 60, eggs: 30, bananas: 40, water: 60, pasta: 25, coffee: 18, toilet: 20, apples: 35, rice: 15, cheese: 18, oj: 25 };
      s.lots = s.lots.filter((l) => l.boxed);
      for (const id of ids) if (level[id] > 0) s.lots.push({ pid: id, qty: Math.round(goodDay[id] * level[id] * 1.05), arrive: t, exp: null, boxed: false, unitCost: 1, orderId: 0 });
      h.refresh();
    });
    await page.evaluate(() => window.__shop.show('shelves')); await shot(page, '05-shelves', 1600);
    await page.evaluate(() => window.__shop.show('shop')); await page.evaluate(() => document.querySelector('[data-act="tab:shop"]')?.click()); await shot(page, '05b-shop-mixed-stock', 1600);
  }
  if (want('06-money')) { await page.evaluate(() => window.__shop.show('money')); await shot(page, '06-money'); }
  if (want('08-stock')) { await page.evaluate(() => window.__shop.show('stock')); await shot(page, '08-stock'); }
  if (want('09-shelf-picker')) { await page.evaluate(() => window.__shop.show('shop')); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector('[data-act="tab:shop"]')?.click()); await page.waitForTimeout(500);
    const bb = await page.locator('.c3').nth(1).boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(500); await shot(page, '09-shelf-picker'); }
  if (want('10-skip-popover')) {
    await page.evaluate(() => window.__shop.show('shop')); await page.waitForTimeout(300);
    const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(400);
    await shot(page, '10-skip-popover');
    await page.locator('.popover .btn.x').first().click({ force: true }); await page.waitForTimeout(300);
  }
  if (want('03-report')) {
    await page.evaluate(() => window.__shop.show('shop')); await page.waitForTimeout(300);
    const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(400);
    await click('[data-act="skip:24"]'); await page.waitForTimeout(1200);
    await shot(page, '03-report');
    await page.evaluate(() => { const o = document.querySelector('.receipt'); if (o) o.scrollTop = 99999; }); await shot(page, '03b-report-bottom', 400);
  }
  await ctx.close();
}
if (want('12-morning')) { // ---- morning, shop open
  const { ctx, page } = await session(8, 30);
  await page.waitForTimeout(1500);
  if (await page.locator('[data-act="open"]').count()) await page.locator('[data-act="open"]').click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); document.querySelector('[data-act="tab:shop"]')?.click(); });
  await shot(page, '12-morning', 3500);
  if (want('14-door-sign')) { // close-up of the door and the Open sign, with a customer arriving
    await page.evaluate(() => { window.__shop.scene.seedCustomers?.(); });
    await page.waitForTimeout(2500);
    const st = await page.locator('.stage').boundingBox();
    const k = st.width / 675;
    await page.screenshot({ path: OUT + '14-door-sign.png', clip: { x: st.x + 120 * k, y: st.y + 480 * k, width: 300 * k, height: 220 * k } }); console.log(OUT + '14-door-sign.png');
  }
  await ctx.close();
}
if (want('13-midday')) {
  const { ctx, page } = await session(13, 0);
  await page.waitForTimeout(1500);
  if (await page.locator('[data-act="open"]').count()) await page.locator('[data-act="open"]').click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); document.querySelector('[data-act="tab:shop"]')?.click(); });
  await shot(page, '13-midday', 3500);
  await ctx.close();
}
if (want('07-night-closed')) { // ---- night, shop closed
  const { ctx, page } = await session(22, 30);
  await page.evaluate(() => { const h = window.__shop; if (document.querySelector('[data-act="open"]')) { /* shop not opened yet: open first */ } });
  if (await page.locator('[data-act="open"]').count()) await page.locator('[data-act="open"]').click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); document.querySelector('[data-act="tab:shop"]')?.click(); });
  await shot(page, '07-night-closed', 4500);
  await ctx.close();
}
await browser.close();

// ---- side-by-side: target | ours
const b2 = await chromium.launch(); const pg = await b2.newPage({ viewport: { width: 1060, height: 1060 } });
for (const n of shots.filter((x) => !x.startsWith('14'))) {
  await pg.setContent(`<body style="margin:0;background:#101418;display:flex;gap:28px;padding:18px;color:#cfd6dd;font:600 18px -apple-system,sans-serif;justify-content:center">
    <div>Target<br><img style="height:980px;margin-top:8px;border-radius:14px" src="${b64(target, 'image/jpeg')}"></div>
    <div>Ours: ${n}<br><img style="height:980px;margin-top:8px;border-radius:14px" src="${b64(OUT + n + '.png', 'image/png')}"></div></body>`);
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: OUT + 'sbs-' + n + '.png' });
}
await b2.close();
console.log('errors:', errors);
