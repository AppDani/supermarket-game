// The owner walks to a chore with real walking frames: the walk sheet is shown, the frame changes while she moves and follows the distance
// (no frame change when she stands), she is mirrored when she walks the other way, the cashier fades out and comes back. 0 console errors.
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.state.dirt = 80; h.refresh(); window.__shop.show('shop'); });
await page.waitForTimeout(600);
check('cashier is on show before the chore', await page.evaluate(() => !document.querySelector('.stage .pp .hd').closest('.pp').classList.contains('gone')));
await page.locator('[data-act="clean"]').first().click({ force: true });
const sample = () => page.evaluate(() => { const w = document.querySelector('.stage .pp .wk:not(.cw)'); if (!w) return null; return { pos: w.style.backgroundPositionX, tf: w.style.transform, mv: w.closest('.pp').dataset.mv, tr: w.closest('.pp').style.transform }; });
let cashGone = false, sheetW = 0;
const seen = new Set(); const flips = new Set(); const mvs = new Set(); let first = null;
for (let i = 0; i < 90; i++) { await page.waitForTimeout(100); const s = await sample(); if (!s) { if (first) break; continue; } first ??= s;
  if (!cashGone) cashGone = await page.evaluate(() => document.querySelector('.stage .pp .hd').closest('.pp').classList.contains('gone'));
  if (!sheetW) sheetW = await page.evaluate(async () => { const m = /url\("?([^")]+)"?\)/.exec(document.querySelector('.stage .pp .wk:not(.cw)').style.backgroundImage); const i = new Image(); i.src = m[1]; await i.decode(); return i.naturalWidth * 1000 + i.naturalHeight; });
  seen.add(s.pos); flips.add(/scale\(-/.test(s.tf) ? 'mirrored' : 'normal'); mvs.add(s.mv); }
check('the walk sheet element appears', first !== null);
check('several different frames are shown while she walks', seen.size >= 6, [...seen].join(' '));
check('she is drawn both ways round (mirrored for the other direction)', flips.size === 2, [...flips].join());
check('she stands (frame 0) at the dirt and walks in between', mvs.has('0') && mvs.has('1'), [...mvs].join());
check('the cashier faded out while she was away', cashGone);
check('the walk sheet is a real 12-frame image (2340 x 480)', sheetW === 2340480, String(sheetW));
for (let i = 0; i < 100 && await page.evaluate(() => !!document.querySelector('.stage .pp .wk:not(.cw)')); i++) await page.waitForTimeout(100); // (the trip length depends on where the dirt is)
await page.waitForTimeout(800);
check('the owner element is gone and the cashier is back', await page.evaluate(() => !document.querySelector('.stage .pp .wk:not(.cw)') && !document.querySelector('.stage .pp .hd').closest('.pp').classList.contains('gone')));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
