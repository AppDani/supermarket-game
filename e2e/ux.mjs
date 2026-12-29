// UX pass screenshots at 390x844 (folder playable-test-shots-v4).
import { chromium } from 'playwright';
import fs from 'node:fs';

const GAME_URL = process.env.URL || 'http://localhost:5199/supermarket-game/?q=high';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v4/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => {
  const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } }
  window.Date = D;
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
const shot = async (name) => { await page.waitForTimeout(700); const f = OUT + name + '.png'; await page.screenshot({ path: f }); console.log(f); };
const click = async (sel) => { await page.locator(sel).first().click({ timeout: 4000 }); await page.waitForTimeout(250); };
const ev = (fn, arg) => page.evaluate(fn, arg);
const hold = async () => { const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(400); };

await page.goto(GAME_URL);
await page.waitForTimeout(1500);
await click('[data-act="open"]');
await page.waitForTimeout(1500);
await ev(() => { const h = window.__shop; h.state.questions = []; h.state.energy = 10; h.refresh(); });

// 1 main screen with the "Do this now" hint (give it something to say: a delivery sitting in boxes)
await ev(() => {
  const h = window.__shop, s = h.state;
  s.lots.push({ pid: 'milk', qty: 40, arrive: h.now(), exp: h.now() + 5 * 86400000, boxed: true, unitCost: 1.3, orderId: 77 });
  s.lots.push({ pid: 'eggs', qty: 24, arrive: h.now(), exp: h.now() + 10 * 86400000, boxed: true, unitCost: 2.6, orderId: 77 });
  h.refresh();
});
await shot('01-main-screen-hint');
await ev(() => { const s = window.__shop.state; s.lots = s.lots.filter((l) => l.orderId !== 77); window.__shop.refresh(); });

// 2 skip-ahead popover, 3 time picker
await hold();
await shot('02-skip-popover');
await click('[data-act="jd:1"]'); await click('[data-act="jh:1"]'); await click('[data-act="jh:1"]'); await click('[data-act="jh:1"]');
await shot('03-time-picker');
await click('.popover .btn.x');

// requests: seed asks, then show open and handled states
await ev(() => {
  const h = window.__shop, s = h.state, t = h.now();
  s.requests = { apples: 12, lactosefree: 7, rice: 5, oat: 4, catfood: 3 };
  s.reqLast = { apples: t - 3600000, lactosefree: t - 7200000, rice: t - 86400000, oat: t - 5400000, catfood: t - 3 * 3600000 };
  // rice already planned, catfood ordered, lactose-free on shelf, apples not stocked, oat not sold
  s.plan[8] = 'rice';
  s.orders.push({ id: 91, lines: [{ pid: 'catfood', qty: 50, unitCost: 0.7 }], placedTs: t, arriveTs: t + 2 * 86400000, total: 35, arrived: false });
  s.lots.push({ pid: 'lactosefree', qty: 60, arrive: t, exp: t + 9 * 86400000, boxed: false, unitCost: 1.9, orderId: 0 });
  s.plan[9] = 'lactosefree'; s.shelves[9] = 'lactosefree';
  s.handled = [{ id: 'apples', ts: t - 3600000, asked: 14, sold: 31 }];
  h.refresh();
});
await ev(() => { const p = document.getElementById('panel'); const h = [...p.querySelectorAll('h2.sec')].find((x) => /asked/.test(x.textContent)); p.scrollTo(0, h.offsetTop - 8); });
await shot('04a-requests-open');
await ev(() => document.getElementById('panel').scrollTo(0, 99999));
await shot('04b-requests-handled');
await ev(() => { window.__shop.state.handled = []; window.__shop.state.requests = {}; window.__shop.state.plan[8] = null; window.__shop.state.shelves[9] = null; window.__shop.state.plan[9] = null; window.__shop.refresh(); });

// customer question with the request status line
await ev(() => window.__shop.ask('apples')); await ev(() => document.getElementById('panel').scrollTo(0, 0));
await shot('05-customer-question');
await ev(() => { window.__shop.state.questions = []; window.__shop.refresh(); });

// shelves: 10 spots, then picker
await click('#tabs button[aria-label="Shelves"]');
await shot('06-shelves-10-spots');
await click('[data-act="spot:8"]');
await shot('07-shelf-picker-fresh');
await click('[data-act="scat:pantry"]');
await shot('08-shelf-picker-pantry');
await click('[data-act="place:8:snacks"]');
await page.waitForTimeout(150);
await shot('09-shelf-placed-pop');
// add-spot tile + confirm
await ev(() => { window.__shop.state.cash = 6000; window.__shop.refresh(); });
await click('[data-act="addspot"]');
await shot('10-shelves-add-spot-confirm');
await click('[data-act="buyspot"]');
await shot('11-shelves-spot-bought');

// 18 spots: scene + screen
await ev(() => { const h = window.__shop, s = h.state; s.cash = 50000; while (s.plan.length < 18) s.plan.push(null); const ids = ['tomatoes','cheese','oj','chicken','snacks','dishsoap','apples','rice','lactosefree','catfood']; for (let i = 0; i < 18; i++) if (!s.plan[i]) s.plan[i] = ids[i % ids.length] ?? null; s.shelves = [...s.plan]; for (const id of ids) s.lots.push({ pid: id, qty: 80, arrive: h.now(), exp: null, boxed: false, unitCost: 1, orderId: 0 }); h.refresh(); });
await click('#tabs button[aria-label="Shelves"]'); // collapse to show the shop
await shot('12-shop-18-spots-3d');
await click('#tabs button[aria-label="Shelves"]');
await shot('13-shelves-18-spots');

// back to 10 spots for the 3D shot at the start layout
await ev(() => { const s = window.__shop.state; s.plan = s.plan.slice(0, 10); s.shelves = s.shelves.slice(0, 10); window.__shop.refresh(); });
await click('#tabs button[aria-label="Shelves"]');
await shot('14-shop-10-spots-3d');

// orders
await ev(() => { const s = window.__shop.state; s.cash = 3100; window.__shop.refresh(); });
await click('#tabs button[aria-label="Orders"]');
await click('[data-act="qty:bread:10"]'); await click('[data-act="qty:bread:10"]'); await click('[data-act="qty:bananas:10"]');
await shot('15-orders-fresh');
await click('[data-act="ocat:pantry"]');
await shot('16-orders-pantry');
await click('[data-act="soedit:snacks"]');
await shot('17-repeat-editor');
await click('[data-act="sod:all"]'); await click('[data-act="sod:2"]'); await click('[data-act="sod:4"]');
await click('[data-act="sosave"]');
await ev(() => document.getElementById('panel').scrollTo(0, 0));
await click('[data-act="ocat:fresh"]');
await click('[data-act="soedit:bread"]');
await click('[data-act="sosave"]');
await ev(() => document.getElementById('panel').scrollTo(0, 0));
await shot('18-standing-orders-list');
await click('[data-act="order"]');
await page.waitForTimeout(200);
await shot('19-order-placed-pop');

// back room with expiry badges
await ev(() => {
  const h = window.__shop, s = h.state, t = h.now();
  const d = new Date(t); d.setHours(7, 0, 0, 0); const m7 = d.getTime();
  s.lots = s.lots.filter((l) => !['bread', 'milk', 'chicken', 'eggs'].includes(l.pid));
  s.lots.push({ pid: 'bread', qty: 12, arrive: m7, exp: m7 + 2 * 86400000, boxed: false, unitCost: 1.4, orderId: 0 }, { pid: 'bread', qty: 6, arrive: m7 - 86400000, exp: m7 + 86400000, boxed: false, unitCost: 1.4, orderId: 0 },
    { pid: 'chicken', qty: 15, arrive: m7, exp: m7 + 3 * 86400000, boxed: false, unitCost: 4.2, orderId: 0 }, { pid: 'milk', qty: 30, arrive: m7, exp: m7 + 7 * 86400000, boxed: false, unitCost: 1.3, orderId: 0 },
    { pid: 'eggs', qty: 24, arrive: m7, exp: m7 + 9 * 86400000, boxed: true, unitCost: 2.6, orderId: 55 });
  h.refresh();
});
await click('#tabs button[aria-label="Stock"]');
await shot('20-back-room-expiry');
await click('#tabs button[aria-label="Shop"]');
await shot('21-main-expiry-hint');

// jump to a chosen time (today 22:00), then a standing order that is skipped for lack of cash
await hold();
await click('[data-act="jd:-1"]');
for (let i = 0; i < 5; i++) await click('[data-act="jh:1"]');
await shot('22a-time-picker-today-22');
await page.locator('[data-act="jumpGo"]').click(); await page.waitForTimeout(900);
if (await page.locator('[data-act="reportClose"]').count()) await click('[data-act="reportClose"]');
await ev(() => { const s = window.__shop.state; s.cash = 5; window.__shop.refresh(); });
await hold();
await page.locator('[data-act="skip:24"]').click(); await page.waitForTimeout(900);
await shot('22-report-standing-skipped');
await ev(() => document.querySelector('.receipt').scrollTo(0, 99999));
await shot('23-report-bottom');
await click('[data-act="reportClose"]');
await click('#tabs button[aria-label="Money"]');
await shot('24-money');
console.log('console errors:', errors);
await browser.close();
