// Regression checks for the 5 bugs bonk found on 3598b1f (390x844, real headless browser).
// Usage: npm run dev -- --port 5199, then: node e2e/bonk.mjs        (env: URL, OUT)
// Screenshots (bugs 1-3) go to OUT; the process exits 1 if any check fails.
import { chromium } from 'playwright';
import fs from 'node:fs';

const GAME_URL = process.env.URL || 'http://localhost:5199/supermarket-game/';
const OUT = process.env.OUT || '/tmp/bonk-shots/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
let fails = 0;
const ONLY = (process.env.ONLY || '123456').split('');
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); if (!ok) fails++; };

const live = [];
async function newCtx() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // phone clock: Tuesday 10:20, then runs normally
  await ctx.addInitScript(() => {
    const R = Date; const base = new R(2026, 11, 29, 10, 20).getTime(); const t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } }
    window.Date = D;
  });
  live.push(ctx);
  return ctx;
}
const api = (page) => ({
  click: async (sel, opts = {}) => { await page.locator(sel).first().click({ timeout: 4000, ...opts }); await page.waitForTimeout(150); },
  // open a tab without toggling it closed when it is already the open one
  tab: async (name) => { await page.evaluate((n) => window.__shop.show(n.toLowerCase()), name); await page.waitForTimeout(250); },
  shot: async (file) => { await page.waitForTimeout(500); await page.screenshot({ path: OUT + file }); },
  skip: async (label) => {
    const box = await page.locator('#p-clock').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(300);
    await page.locator(`[data-act="skip:${label}"]`).first().click(); await page.waitForTimeout(500);
    if (await page.locator('[data-act="reportClose"]').count()) await page.locator('[data-act="reportClose"]').first().click();
    await page.waitForTimeout(200);
  },
  text: () => page.locator('#panel').innerText(),
});
async function start(ctx) {
  const page = await ctx.newPage();
  await page.goto(GAME_URL); await page.waitForTimeout(1500);
  return page;
}
async function opened(ctx) {
  const page = await start(ctx); const a = api(page);
  await a.click('[data-act="open"]'); await page.waitForTimeout(800);
  return { page, a };
}
async function repeatCoffee(a) { // coffee repeat order, then skip past its first 06:00 run
  await a.tab('Orders'); await a.click('[data-act="ocat:all"]'); await a.click('[data-act="soedit:coffee"]'); await a.click('[data-act="sosave"]');
  await a.skip('24');
}

// ---- 1: saving an edit must not un-pause a paused repeat order ----

if (ONLY.includes('1')) try {
  const ctx = await newCtx(); const { page, a } = await opened(ctx);
  await repeatCoffee(a);
  await a.tab('Orders'); await a.click('[data-act="sopause:coffee"]');
  const paused = () => page.evaluate(() => { const o = window.__shop.state.standing[0]; const p = o.pending ?? o; return p.paused; });
  check('1 pause works', (await paused()) === true);
  await a.click('[data-act="soedit:coffee"]');
  await a.shot('bug1-editor-paused.png');
  const ed = await a.text();
  check('1 editor says the order is paused and offers resume', /paused/i.test(ed) && /resume/i.test(ed), ed.slice(0, 200));
  await a.click('[data-act="soq:5"]'); await a.click('[data-act="sosave"]');
  check('1 still paused after Save change', (await paused()) === true);
  await a.shot('bug1-after-save.png');
  const before = await page.evaluate(() => window.__shop.state.orders.filter((o) => o.standing).length);
  await a.skip('24'); await a.skip('24');
  const after = await page.evaluate(() => window.__shop.state.orders.filter((o) => o.standing).length);
  check('1 nothing bought while paused', after === before, `${before} -> ${after}`);
  // resume from the editor
  await a.tab('Orders'); await a.click('[data-act="soedit:coffee"]'); await a.click('[data-act="soresume:coffee"]'); await a.click('[data-act="sosave"]');
  check('1 resume from the editor works', (await paused()) === false);
  await ctx.close();
} catch (e) { for (const c of live.splice(0)) await c.close().catch(() => {}); check('1 no crash', false, String(e.message).split('\n')[0]); }

// ---- 2: shelf spot taps must not shift the layout or swap products ----

if (ONLY.includes('2')) try {
  const ctx = await newCtx(); const { page, a } = await opened(ctx);
  await a.tab('Shelves');
  const plan = () => page.evaluate(() => JSON.stringify(window.__shop.state.plan));
  const n = () => page.evaluate(() => window.__shop.state.plan.length);
  const p0 = await plan(), n0 = await n();
  const pos = () => page.locator('.spot').first().boundingBox().then((b) => `${b.x},${b.y}`);
  await page.locator('[data-act="addspot"]').evaluate((el) => el.scrollIntoView({ block: 'center' })); // centre it: the shorter panel would hide it under the sticky Done bar
  await page.waitForTimeout(700); // let the panel's entry animation settle
  const y0 = await pos();
  await a.shot('bug2-before.png');
  await page.locator('[data-act="addspot"]').first().click({ clickCount: 3, delay: 20 });
  await page.waitForTimeout(400);
  await a.shot('bug2-after-triple-click.png');
  check('2 triple-click on Shelf spot: plan unchanged', (await plan()) === p0, await plan());
  check('2 confirm card is showing', (await page.locator('.confirm').count()) === 1);
  check('2 tiles did not move', (await pos()) === y0, `${y0} -> ${await pos()}`);
  check('2 still on the spots view, not a picker', /Your shelves/.test(await a.text()));
  await page.locator('[data-act="buyspot"]').first().click({ clickCount: 2, delay: 20 });
  await page.waitForTimeout(400);
  check('2 double-click Buy: bought once', (await n()) === n0 + 1, `${n0} -> ${await n()}`);
  check('2 double-click Buy: no picker opened', /Your shelves/.test(await a.text()) && !(await page.locator('.pgrid').count()), (await a.text()).slice(0, 80));
  check('2 double-click Buy: plan products unchanged', JSON.parse(await plan()).slice(0, n0).join() === JSON.parse(p0).join());
  // a stray tap right after a picker opened must not place a product
  await page.evaluate(() => new Promise((res) => { // a real double-tap: the second tap lands ~60 ms after the first
    document.querySelector('[data-act="spot:0"]').click();
    setTimeout(() => { document.querySelectorAll('.pcard')[3]?.click(); res(); }, 60);
  }));
  await page.waitForTimeout(300);
  check('2 a tap right after the picker opens does not place a product', JSON.parse(await plan()).slice(0, n0).join() === JSON.parse(p0).join());
  await ctx.close();
} catch (e) { for (const c of live.splice(0)) await c.close().catch(() => {}); check('2 no crash', false, String(e.message).split('\n')[0]); }

// ---- 3: a cancelled repeat order looks cancelled at once ----

if (ONLY.includes('3')) try {
  const ctx = await newCtx(); const { page, a } = await opened(ctx);
  await repeatCoffee(a);
  await a.tab('Shelves');
  const coffeeSpot = '.spot:has(.rbadge)';
  check('3 before cancel: shelf shows the repeat badge', (await page.locator(coffeeSpot).count()) >= 1);
  await a.shot('bug3-before-cancel-shelves.png');
  await a.tab('Orders'); await a.click('[data-act="soedit:coffee"]'); await a.click('[data-act="socancel:coffee"]');
  const card = page.locator('.ocard:has([data-act="soedit:coffee"]) [data-act="soedit:coffee"]');
  const label = (await card.innerText()).trim();
  await card.scrollIntoViewIfNeeded();
  await a.shot('bug3-orders-after-cancel.png');
  check('3 order card says "Repeat daily"', /Repeat daily/.test(label), label);
  await a.tab('Shelves');
  await a.shot('bug3-shelves-after-cancel.png');
  check('3 shelf has no repeat badge', (await page.locator('.rbadge').count()) === 0);
  await ctx.close();
} catch (e) { for (const c of live.splice(0)) await c.close().catch(() => {}); check('3 no crash', false, String(e.message).split('\n')[0]); }

// ---- 4: an older tab must not overwrite a newer save ----

if (ONLY.includes('4')) try {
  const ctx = await newCtx();
  const A = await start(ctx); const aa = api(A);
  await aa.click('[data-act="open"]'); await A.waitForTimeout(800);
  const B = await ctx.newPage(); await B.goto(GAME_URL); await B.waitForTimeout(1500); // tab B stays open on the old state
  await A.bringToFront();
  await aa.tab('Orders'); await aa.click('[data-act="ocat:all"]');
  for (let i = 0; i < 5; i++) await aa.click('[data-act="qty:coffee:10"]');
  await aa.click('[data-act="order"]'); await A.waitForTimeout(300);
  const ordersA = await A.evaluate(() => window.__shop.state.orders.length);
  await A.close();
  await B.waitForTimeout(7000); // B's own timers fire (5 s autosave)
  const C = await ctx.newPage(); await C.goto(GAME_URL); await C.waitForTimeout(1500);
  const ordersC = await C.evaluate(() => window.__shop.state.orders.length);
  const cashC = await C.evaluate(() => window.__shop.state.cash);
  check('4 order paid in tab A survives tab B', ordersC === ordersA && ordersA >= 1, `A=${ordersA} C=${ordersC} cash=${cashC}`);
  // B should have caught up with the newer save
  const ordersB = await B.evaluate(() => window.__shop.state.orders.length);
  check('4 the stale tab reloaded the newer save', ordersB === ordersA, `B=${ordersB}`);
  // and it keeps working both ways: B acts, C sees it after becoming current
  await ctx.close();
} catch (e) { for (const c of live.splice(0)) await c.close().catch(() => {}); check('4 no crash', false, String(e.message).split('\n')[0]); }

// ---- 5: the typed shop name survives re-renders ----

if (ONLY.includes('5')) try {
  const ctx = await newCtx(); const page = await start(ctx); const a = api(page);
  await page.locator('#shopname').fill('Dani Market');
  await page.evaluate(() => window.__shop.refresh());
  check('5 name survives a re-render', (await page.locator('#shopname').inputValue()) === 'Dani Market');
  await a.tab('Stock'); await a.tab('Shop');
  check('5 name survives switching tabs', (await page.locator('#shopname').inputValue()) === 'Dani Market', await page.locator('#shopname').inputValue());
  // typing while the hour changes: the box keeps its text and focus
  await page.locator('#shopname').focus(); await page.evaluate(() => { const i = document.getElementById('shopname'); i.setSelectionRange(i.value.length, i.value.length); }); await page.keyboard.type('!');
  await page.evaluate(() => { window.__shop.state.skipMs += 3600e3; });
  await page.waitForTimeout(2500);
  check('5 name survives the hour changing', (await page.locator('#shopname').inputValue()) === 'Dani Market!', await page.locator('#shopname').inputValue());
  await a.click('[data-act="open"]');
  const nm = await page.evaluate(() => window.__shop.state.shopName);
  check('5 the opened shop uses the typed name', nm === 'Dani Market!', nm);
  await ctx.close();
} catch (e) { for (const c of live.splice(0)) await c.close().catch(() => {}); check('5 no crash', false, String(e.message).split('\n')[0]); }

// ---- 6: a second tab (visible or hidden) must not wipe what the player is doing in the first ----

for (const hidden of [false, true]) if (ONLY.includes('6')) try {
  const tag = hidden ? '6 (tab B hidden)' : '6 (tab B visible)';
  const ctx = await newCtx();
  const A = await start(ctx); const aa = api(A);
  await aa.click('[data-act="open"]'); await A.waitForTimeout(800);
  const B = await ctx.newPage(); await B.goto(GAME_URL); await B.waitForTimeout(1500);
  if (hidden) await B.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await A.bringToFront();
  await aa.tab('Orders'); await aa.click('[data-act="ocat:all"]');
  for (let i = 0; i < 3; i++) await aa.click('[data-act="qty:coffee:10"]');
  const btn = () => A.locator('[data-act="order"]').first().innerText();
  check(`${tag} basket filled`, /Pay/.test(await btn()), await btn());
  // open the repeat order editor for coffee and keep it open
  await aa.click('[data-act="soedit:coffee"]');
  const editorOn = () => A.locator('[data-act="sosave"]').count();
  check(`${tag} editor opened`, (await editorOn()) === 1);
  await aa.click('[data-act="soq:5"]');
  await A.waitForTimeout(15000);
  check(`${tag} editor stays open 15 s`, (await editorOn()) === 1);
  await aa.click('[data-act="soq:5"]'); // +5 still works after the wait
  const v = await A.locator('.step .v').first().innerText();
  check(`${tag} +5 pressed after the wait`, v.trim() === '20', v);
  await aa.click('[data-act="soclose"]');
  const after = await btn();
  check(`${tag} basket stays 15 s`, /Pay/.test(after), after);
  await ctx.close();
} catch (e) { for (const c of live.splice(0)) await c.close().catch(() => {}); check('6 no crash', false, String(e.message).split('\n')[0]); }

await browser.close();
console.log(fails ? `\n${fails} check(s) FAILED` : '\nall checks passed');
process.exit(fails ? 1 : 0);
