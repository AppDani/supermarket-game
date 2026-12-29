// Plays the game in a real headless browser at 390x844 and saves a screenshot of each step.
// Usage: npm run e2e   (needs the dev server: npm run dev -- --port 5199, or set URL)
import { chromium } from 'playwright';
import fs from 'node:fs';

const GAME_URL = process.env.URL || 'http://localhost:5199/supermarket-game/?q=high';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v2/playthrough/';
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
// Start the phone clock on a Tuesday at 10:20 (local), then let it run normally.
await ctx.addInitScript(() => {
  const R = Date; const base = new R(2026, 11, 29, 10, 20).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } }
  // @ts-ignore
  window.Date = D;
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

let n = 0;
const shot = async (name) => {
  n++;
  const f = `${OUT}${String(n).padStart(2, '0')}-${name}.png`;
  await page.waitForTimeout(500);
  await page.screenshot({ path: f });
  console.log('shot', f);
};
const click = async (sel, opts = {}) => { await page.locator(sel).first().click({ timeout: 4000, ...opts }); await page.waitForTimeout(150); };
const tab = (name) => click(`#tabs button[aria-label="${name}"]`);
const st = () => page.evaluate(() => { const s = window.__shop.state; return { cash: s.cash, rep: s.rep, energy: s.energy, bankrupt: !!s.bankrupt, od: s.overdraftSince, now: new Date(window.__shop.now()).toString().slice(0, 21) }; });
const skip = async (label, quiet = false) => {
  const box = await page.locator('#p-clock').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
  await page.waitForTimeout(300);
  if (!quiet) await shot('skip-sheet');
  await click(`[data-act="skip:${label}"]`);
  await page.waitForTimeout(500);
};

await page.goto(GAME_URL);
await page.waitForTimeout(1500);
await shot('first-visit');
await click('[data-act="open"]');
await shot('opening-crowd-served');
console.log('state after open', await st());

// serve the queue at the till
await page.waitForTimeout(2500);
await click('[data-act="serve"]');
await shot('served-queue');

// turn the shop with one finger and zoom with a two-finger pinch (real touch events)
const cam = () => page.evaluate(() => window.__shop.scene.camera.position.toArray().map((v) => +v.toFixed(1)));
const cdp = await ctx.newCDPSession(page);
const tp = (id, x, y) => ({ x, y, id });
console.log('camera start', await cam());
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(1, 120, 300)] });
for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(1, 120 + i * 14, 300)] }); await page.waitForTimeout(30); }
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(700);
console.log('camera after one-finger turn', await cam());
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(1, 160, 300), tp(2, 230, 300)] });
for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(1, 160 - i * 8, 300), tp(2, 230 + i * 8, 300)] }); await page.waitForTimeout(30); }
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(700);
console.log('camera after pinch zoom-in', await cam());
await shot('turned-and-zoomed');
await click('#tabs button[aria-label="Shop"]'); // collapse the panel: see the whole shop
await shot('panel-collapsed');
await click('#tabs button[aria-label="Shop"]');

// shelves + prices
await tab('Shelves');
await shot('shelves');
await page.selectOption('select[data-slot="7"]', '');
await click('[data-act="price:coffee:-0.1"]');
await click('[data-act="price:bread:0.1"]');
await shot('shelves-edited');

// orders
await tab('Orders');
for (let i = 0; i < 6; i++) await click('[data-act="qty:bread:10"]');
for (let i = 0; i < 4; i++) await click('[data-act="qty:milk:10"]');
for (let i = 0; i < 4; i++) await click('[data-act="qty:eggs:10"]');
for (let i = 0; i < 5; i++) await click('[data-act="qty:bananas:10"]');
for (let i = 0; i < 6; i++) await click('[data-act="qty:water:10"]');
for (let i = 0; i < 3; i++) await click('[data-act="qty:pasta:10"]');
for (let i = 0; i < 2; i++) await click('[data-act="qty:coffee:10"]');
for (let i = 0; i < 2; i++) await click('[data-act="qty:toilet:10"]');
await shot('orders-draft');
await click('[data-act="order"]');
await shot('order-placed');
await tab('Money');
await shot('money');
await tab('Shop');

// the shop idles for a few seconds: measure smoothness of the 3D scene
await page.evaluate(() => { window.__shop.scene.frames = 0; window.__shop.scene.maxFrameMs = 0; });
await page.waitForTimeout(4000);
console.log('idle 4s', await page.evaluate(() => ({ frames: window.__shop.scene.frames, maxFrameMs: Math.round(window.__shop.scene.maxFrameMs), quality: window.__shop.scene.quality })));

// let the day go by to closing time (skip 1 hour at a time) and plan the night
console.log('before skip', await st());
for (let i = 0; i < 11; i++) {
  await skip('1', i > 0 && i < 10);
  if (await page.locator('[data-act="reportClose"]').count()) { if (i === 10) await shot('report-closing-time'); await click('[data-act="reportClose"]'); }
}
await shot('night-closed-shop');
console.log('CHECK closed shop: waiting questions =', await page.locator('.qcard').count(), '| toast text =', JSON.stringify(await page.locator('#toast').innerText()));
await tab('Shelves');
await page.selectOption('select[data-slot="4"]', 'coffee');
await shot('night-shelf-plan');
await tab('Shop');

// skip to the next morning and read the report
await skip('24');
await shot('report-after-1-day');
await click('[data-act="reportClose"]');
await shot('morning-boxes-waiting');
// unpack deliveries, clean, garbage
for (let i = 0; i < 4; i++) { const b = page.locator('[data-act^="unpack:"]:not([disabled])'); if (await b.count()) { await b.first().click(); await page.waitForTimeout(200); } }
const cl = page.locator('[data-act="clean"]:not([disabled])'); if (await cl.count()) await cl.click();
const gb = page.locator('[data-act="garbage"]:not([disabled])'); if (await gb.count()) await gb.click();
await shot('chores-done');
console.log('after chores', await st());

// answer a customer question if one is waiting
if (await page.locator('.ans').count()) { await shot('customer-question'); await click('.ans.a0'); await shot('question-answered'); }

// a week passes with no new orders: sell-outs, expiry, bills
await skip('168');
await shot('report-after-1-week');
await click('[data-act="reportClose"]');
console.log('after week', await st());
await tab('Money'); await shot('money-after-week');

// run into overdraft: spend nearly all the cash on coffee, unpack it when it arrives, then let weeks pass
await tab('Orders');
let s = await st();
const clicks = Math.floor(Math.max(0, s.cash - 60) / 48);
for (let i = 0; i < Math.min(clicks, 90); i++) await page.locator('[data-act="qty:coffee:10"]').click({ delay: 0 });
await shot('orders-all-in-on-coffee');
await click('[data-act="order"]');
console.log('after big order', await st());
for (let i = 0; i < 2; i++) { await skip('24', true); if (await page.locator('[data-act="reportClose"]').count()) await click('[data-act="reportClose"]'); }
await tab('Shop');
{ const b = page.locator('[data-act^="unpack:"]:not([disabled])'); while (await b.count()) { await b.first().click(); await page.waitForTimeout(200); } }
let weeks = 0;
while ((await st()).od === null && weeks++ < 6) {
  await skip('168', true);
  if (await page.locator('[data-act="reportClose"]').count()) { if (weeks === 1) await shot('report-week'); await click('[data-act="reportClose"]'); }
  console.log('week', weeks, await st());
}
await shot('overdraft-banner');
await tab('Money'); await shot('money-overdraft');
let guard = 0;
while (!(await st()).bankrupt && guard++ < 16) {
  await skip('24', true);
  if (await page.locator('[data-act="reportClose"]').count()) { if (guard === 1) await shot('report-overdraft-day'); await click('[data-act="reportClose"]'); }
  console.log('overdraft day', guard, await st());
}
await page.waitForTimeout(500);
await shot('bankruptcy-receipt');
await click('[data-act="restart"]');
await shot('restarted');
console.log('after restart', await st());

const perf = await page.evaluate(() => ({ frames: window.__shop.scene.frames, drawCalls: window.__shop.scene.renderer.info.render.calls, triangles: window.__shop.scene.renderer.info.render.triangles }));
console.log('perf', perf);
console.log('console errors/warnings:', errors.length ? errors : 'none');
await browser.close();
