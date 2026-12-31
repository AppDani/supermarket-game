// The employees in the picture: at opening they come in from the street, Tomás takes the till and the owner walks to the coffee corner; a delivery makes
// Priya fetch a box from outside; Gus takes a bag out now and then; at a rush the owner helps next to Tomás and goes back; letting Tomás go sends
// the owner back to the till; at closing everybody walks out; a page opened during the day finds them at work. Only hired people's pictures are
// loaded. Steps the scene by hand. Usage: node e2e/staffshop.mjs [baseUrl]
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2027, 0, 5, 10, 20).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [], art = new Set();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { const m = /(faces|people)\/|assets\//.test(r.url()) && r.resourceType() === 'image' ? /(tomas|priya|gus)(-walk)?/.exec(r.url()) : null; if (m) art.add(m[0]); });
await page.goto(URL); await page.waitForTimeout(900);
await page.locator('[data-act="open"]').first().click(); await page.waitForTimeout(7000);
check('with nobody hired no employee picture is loaded', art.size === 0, [...art].join());
const hired = (ids) => page.evaluate((ids) => { const h = window.__shop, d = () => ({ days: 0, customers: 0, sales: 0, unpacked: 0, saved: 0, cleaned: 0, bags: 0 }); h.state.questions = []; h.state.staff = ids.map((id) => ({ id, from: h.now() - 9e7, owed: 1, days: 1, mood: 70, why: [], low: 0, done: d() })); h.refresh(); }, ids);
await hired(['tomas', 'priya', 'gus']);
const r = await page.evaluate(() => {
  let a = 77; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const sc = window.__shop.scene, o = {}; const who = (id) => sc.walkers.find((w) => w.sprite === id);
  const shown = (el) => !!el && !el.classList.contains('gone');
  const run = (s, stop) => { for (let i = 0; i < s * 10; i++) { sc.step(0.1); if (stop?.(i / 10)) return i / 10; } return null; };
  const up = (x) => sc.update({ ...sc.lastOpts, ...x });
  up({}); sc.step(0.1);
  // arrival
  o.atFirst = [sc.till, sc.ownerAt]; o.fromStreet = run(12, () => who('tomas') && who('priya') && who('gus')); o.outside = !who('gus').inside;
  o.till = run(60, () => sc.till === 'tomas'); o.corner = run(40, () => sc.ownerAt === 'corner' && !sc.ownerOut);
  o.figures = [shown(sc.figs.tomas.el), shown(sc.figs.owner.el), shown(sc.idle.el)];
  // delivery
  run(20); up({ unpacked: 1 }); o.fetch = run(60, () => { const w = who('priya'); return w && !w.inside; }); o.backIn = run(60, () => { const w = who('priya'); return w.inside && !w.route.length && w.spot >= 0; });
  o.bag = run(150, () => { const w = who('gus'); return w && !w.inside; });
  // the rush: the owner helps next to Tomás and returns to the corner
  run(30, () => !sc.ownerOut); sc.ownerWalk('serve'); o.help = run(40, () => { const w = sc.walkers.find((x) => x.stage === 'owner'); return w && Math.hypot(w.x - 474, w.y - 395) < 3; }); o.returned = run(60, () => !sc.ownerOut) !== null && sc.ownerAt === 'corner' && shown(sc.idle.el);
  // each chore starts and ends in the corner
  o.chores = ['clean', 'garbage', 'unpack'].map((k) => { sc.ownerWalk(k); return run(80, () => !sc.ownerOut) !== null && sc.ownerAt === 'corner'; });
  // let Tomás go
  up({ staff: ['priya', 'gus'] }); sc.step(0.1); o.walksOut = who('tomas')?.stage; o.ownerTill = run(60, () => sc.ownerAt === 'till' && !sc.ownerOut); o.gone = run(60, () => !who('tomas')) !== null || !who('tomas'); o.figures2 = [shown(sc.figs.tomas.el), shown(sc.figs.owner.el), shown(sc.idle.el)];
  // closing with all three
  up({ staff: ['tomas', 'priya', 'gus'] }); run(90, () => sc.till === 'tomas' && sc.ownerAt === 'corner' && !sc.ownerOut);
  up({ open: false }); sc.step(0.1); o.closing = run(90, () => sc.walkers.length === 0); o.dark = [shown(sc.cash.el), shown(sc.figs.tomas.el), shown(sc.idle.el)];
  // the next morning
  up({ open: true }); o.again = run(90, () => sc.till === 'tomas') !== null; run(60, () => !sc.ownerOut);
  return o;
});
console.log(JSON.stringify(r));
check('at opening they come from the street; until Tomás is there the owner has the till', r.atFirst[0] === 'owner' && r.atFirst[1] === 'till' && r.fromStreet !== null && r.outside);
check('Tomás walks to the till and takes over; the owner goes to the coffee corner', r.till !== null && r.corner !== null && r.figures.join() === 'true,false,true', JSON.stringify(r));
check('a delivery: Priya goes out for a box and brings it to a shelf', r.fetch !== null && r.backIn !== null);
check('Gus takes a bag out now and then', r.bag !== null);
check('at a rush the owner helps next to Tomás, then goes back to the corner', r.help !== null && r.returned);
check('her chores start and end in the corner', r.chores.every(Boolean), r.chores.join());
check('Tomás let go: he walks out and the owner takes the till again', r.walksOut === 'out' && r.ownerTill !== null && r.gone && r.figures2.join() === 'false,true,false', JSON.stringify(r));
check('at closing everybody walks out and nobody is left standing', r.closing !== null && !r.dark.some(Boolean), JSON.stringify([r.closing, r.dark]));
check('the next morning Tomás is back at the till', r.again);
// a page opened in the middle of the day
await page.evaluate(() => { const h = window.__shop; h.refresh(); window.dispatchEvent(new Event('pagehide')); });
const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(e.message)); await p2.goto(URL); await p2.waitForTimeout(1500);
check('a page opened during the day finds them at work', await p2.evaluate(() => { const s = window.__shop.scene; return s.till === 'tomas' && s.ownerAt === 'corner' && ['priya', 'gus'].every((id) => s.walkers.some((w) => w.sprite === id && w.inside)); }));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all good'); process.exit(fails ? 1 : 0);
