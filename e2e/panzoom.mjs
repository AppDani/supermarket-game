// Pan and zoom of the painted shop at 390x844: wheel, mouse drag, double tap, two-finger pinch and one-finger drag (real touch
// events through CDP). A tap on a shelf spot must still pick that spot after pan and zoom; a drag must not count as a tap;
// the picture must always cover the free window; hi-res pictures load only after zooming past 1.3x. Frame times are measured.
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
const hiLoaded = []; page.on('request', (r) => { if (/shop-(empty|full)-hi/.test(r.url()) && !r.url().includes('?import')) hiLoaded.push(r.url()); });
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.state.panHint = true; h.refresh(); document.querySelector('[data-act="tab:shop"]')?.click(); });
// collapse the panel so the whole picture is free
await page.evaluate(() => { const b = document.querySelector('#tabs button.on'); b?.click(); }); await page.waitForTimeout(700);
check('no hi-res picture requested at first load', hiLoaded.length === 0, hiLoaded.join());
const cam = () => page.evaluate(() => { const sc = window.__shop.scene; const r = document.querySelector('.stage').getBoundingClientRect(); const hud = document.getElementById('hud').getBoundingClientRect(); const tb = document.getElementById('tabs').getBoundingClientRect(); return { z: sc.zoom, l: r.left, r: r.right, t: r.top, b: r.bottom, hudB: hud.bottom, tabT: tb.top, sel: sc.selected }; });
const covers = (c) => c.l <= 0.6 && c.r >= 389.4 && c.t <= c.hudB + 0.6 && c.b >= c.tabT - 0.6;
let c = await cam(); check('starts at 1x', Math.abs(c.z - 1) < 1e-6, JSON.stringify(c));
// --- wheel zoom around a point
await page.mouse.move(200, 420); await page.mouse.wheel(0, -900); await page.waitForTimeout(500);
c = await cam(); check('wheel zooms in', c.z > 1.5, JSON.stringify(c)); check('picture covers the window after wheel zoom', covers(c), JSON.stringify(c));
await page.waitForTimeout(1200);
check('hi-res pictures requested once zoom passed 1.3x', hiLoaded.length === 2, hiLoaded.join());
// --- mouse drag pans, far, in every direction, never an empty border
const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8); await page.mouse.up(); await page.waitForTimeout(900); };
const before = await cam();
await drag(100, 300, 300, 450); c = await cam();
check('drag moves the picture', Math.abs(c.l - before.l) > 20 || Math.abs(c.t - before.t) > 20, JSON.stringify([before, c]));
for (const [a, b, d, e] of [[350, 600, 40, 80], [40, 80, 350, 600], [350, 100, 30, 500], [30, 500, 350, 100]]) { await drag(a, b, d, e); c = await cam(); check(`no empty border after a long drag (${a},${b})->(${d},${e})`, covers(c), JSON.stringify(c)); }
// --- a tap on a shelf spot still picks that spot after zoom and pan
const chip = (i) => page.evaluate((i) => { const e = document.querySelectorAll('.stage .c3')[i].getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; }, i);
await page.evaluate(() => window.__shop.scene.resetView(false)); await page.waitForTimeout(600);
const i = 5; // Island, top
let p = await chip(i);
await page.mouse.move(p.x, p.y); await page.mouse.wheel(0, -700); await page.waitForTimeout(600);
p = await chip(i); check('the spot is on screen after zooming at it', p.x > 20 && p.x < 370 && p.y > 90 && p.y < 760, JSON.stringify(p));
// a drag that starts on the spot is not a tap
await page.mouse.move(p.x, p.y); await page.mouse.down(); for (let k = 1; k <= 6; k++) await page.mouse.move(p.x - k * 9, p.y + k * 5); await page.mouse.up(); await page.waitForTimeout(500);
c = await cam(); check('a drag over a spot does not select it', c.sel === -1, JSON.stringify(c));
p = await chip(i); await page.mouse.click(p.x, p.y); await page.waitForTimeout(600);
c = await cam(); check('tap on the spot after zoom and pan selects it', c.sel === i, JSON.stringify(c));
await page.evaluate(() => window.__shop.show('shop')); await page.evaluate(() => { document.querySelector('#tabs button.on')?.click(); }); await page.waitForTimeout(500);
await page.evaluate(() => window.__shop.scene.setSelected(-1));
// --- double tap on the floor toggles 1x and 2x
await page.evaluate(() => window.__shop.scene.resetView(false)); await page.waitForTimeout(500);
await page.mouse.click(70, 700); await page.waitForTimeout(120); await page.mouse.click(70, 700); await page.waitForTimeout(700);
c = await cam(); check('double tap on the floor zooms to 2x', c.z > 1.9, JSON.stringify(c));
await page.mouse.click(200, 400); await page.waitForTimeout(120); await page.mouse.click(200, 400); await page.waitForTimeout(700);
c = await cam(); check('a second double tap returns to 1x', Math.abs(c.z - 1) < 0.01, JSON.stringify(c));
// --- real touch: pinch and one-finger drag through CDP
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await touch('touchStart', [[150, 420], [240, 420]]);
for (let k = 1; k <= 10; k++) { await touch('touchMove', [[150 - k * 8, 420], [240 + k * 8, 420]]); await page.waitForTimeout(16); }
await touch('touchEnd', []); await page.waitForTimeout(500);
c = await cam(); check('two-finger pinch zooms in', c.z > 1.5, JSON.stringify(c)); check('picture covers the window after pinch', covers(c), JSON.stringify(c));
const l0 = c.l, t0 = c.t;
await touch('touchStart', [[300, 600]]);
for (let k = 1; k <= 10; k++) { await touch('touchMove', [[300 - k * 12, 600 - k * 14]]); await page.waitForTimeout(16); }
await touch('touchEnd', []); await page.waitForTimeout(900);
c = await cam(); check('one-finger drag pans', Math.abs(c.l - l0) > 20 || Math.abs(c.t - t0) > 20, JSON.stringify([l0, t0, c]));
check('picture covers the window after the drag', covers(c), JSON.stringify(c));
await touch('touchStart', [[150, 420], [240, 420]]);
for (let k = 1; k <= 10; k++) { await touch('touchMove', [[150 + k * 4, 420], [240 - k * 4, 420]]); await page.waitForTimeout(16); }
await touch('touchEnd', []); await page.waitForTimeout(500);
c = await cam(); check('pinching in returns to 1x', c.z < 1.05, JSON.stringify(c));
// --- a touch tap on a spot at 1x still selects it
await page.evaluate(() => window.__shop.scene.resetView(false)); await page.waitForTimeout(500);
p = await chip(i); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(600);
c = await cam(); check('touch tap on a spot at 1x selects it', c.sel === i, JSON.stringify(c));
await page.evaluate(() => { window.__shop.show('shop'); window.__shop.scene.setSelected(-1); document.querySelector('#tabs button.on')?.click(); }); await page.waitForTimeout(500);
// --- frame times with 8 people walking while panning and zooming
await page.evaluate(() => { const sc = window.__shop.scene; sc.rush(6); sc.seedCustomers(3); });
await page.waitForTimeout(2500);
const nPeople = await page.evaluate(() => document.querySelectorAll('.stage .pp').length);
await page.evaluate(() => { window.__ft = []; let last = performance.now(); const f = (t) => { window.__ft.push(t - last); last = t; if (!window.__stop) requestAnimationFrame(f); }; requestAnimationFrame(f); });
await page.mouse.move(200, 420);
for (let k = 0; k < 12; k++) { await page.mouse.wheel(0, k % 2 ? 160 : -160); await page.waitForTimeout(60); }
await page.mouse.move(100, 300); await page.mouse.down(); for (let k = 0; k < 60; k++) { await page.mouse.move(100 + k * 3, 300 + (k % 20) * 4); await page.waitForTimeout(16); } await page.mouse.up();
await page.waitForTimeout(1200);
const ft = await page.evaluate(() => { window.__stop = true; return window.__ft.slice(5); });
ft.sort((a, b) => a - b);
const avg = ft.reduce((a, b) => a + b, 0) / ft.length, p95 = ft[Math.floor(ft.length * 0.95)], max = ft[ft.length - 1];
console.log(`frames ${ft.length}, people on screen ${nPeople}, avg ${avg.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`);
check('headless frame time while panning and zooming with people walking: p95 under 34 ms', p95 < 34, String(p95));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
