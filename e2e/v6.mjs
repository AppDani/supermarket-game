// Design pass 4 (free 3D models) screenshots at 390x844 (DPR 2) plus target|ours side-by-sides. OUT = playable-test-shots-v6.
import { chromium } from 'playwright';
import fs from 'node:fs';
const GAME_URL = 'http://localhost:5199/supermarket-game/?q=' + (process.env.Q || 'high');
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v6/';
fs.mkdirSync(OUT, { recursive: true });
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (n) => !ONLY.length || ONLY.includes(n);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
  await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.state.energy = 10; h.refresh(); });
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
  if (want('04-orders')) {
    await page.evaluate(() => window.__shop.show('orders')); await page.waitForTimeout(300);
    await page.locator('[data-act^="qty:"][data-act$=":10"]').nth(0).click(); await page.locator('[data-act^="qty:"][data-act$=":10"]').nth(2).click(); await page.waitForTimeout(300);
    await shot(page, '04-orders'); 
  }
  if (want('11-panel-open-counter')) { await page.evaluate(() => window.__shop.show('orders')); await shot(page, '11-panel-open-counter'); }
  if (want('05-shelves')) { await page.evaluate(() => window.__shop.show('shelves')); await shot(page, '05-shelves'); }
  if (want('06-money')) { await page.evaluate(() => window.__shop.show('money')); await shot(page, '06-money'); }
  if (want('08-stock')) { await page.evaluate(() => window.__shop.show('stock')); await shot(page, '08-stock'); }
  if (want('09-shelf-picker')) { await page.evaluate(() => window.__shop.show('shelves')); await page.waitForTimeout(300); await click('[data-act="spot:0"]'); await shot(page, '09-shelf-picker'); }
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
for (const n of shots) {
  await pg.setContent(`<body style="margin:0;background:#101418;display:flex;gap:28px;padding:18px;color:#cfd6dd;font:600 18px -apple-system,sans-serif;justify-content:center">
    <div>Target<br><img style="height:980px;margin-top:8px;border-radius:14px" src="${b64(target, 'image/jpeg')}"></div>
    <div>Ours: ${n}<br><img style="height:980px;margin-top:8px;border-radius:14px" src="${b64(OUT + n + '.png', 'image/png')}"></div></body>`);
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: OUT + 'sbs-' + n + '.png' });
}
await b2.close();
console.log('errors:', errors);
