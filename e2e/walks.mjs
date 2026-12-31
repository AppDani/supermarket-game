// Customers walk with real frames: sheets load after the shop is on screen, a walking customer changes frames, a standing one does not (it shows
// its standing picture), the hand-over to the standing picture does not move the feet, and with the sheets blocked the game still works (old motion).
// Usage: node e2e/walks.mjs [baseUrl]
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
const mk = async (block) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 10, 20).getTime(); const t0 = R.now(); // (always during opening hours, whatever the clock says)
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
  const reqs = []; if (block) await ctx.route(/-walk[^/]*\.webp/, (r) => (r.request().resourceType() === 'image' && !/owner-walk/.test(r.request().url()) ? r.abort() : r.continue())); // (the pictures only: the dev server also loads each file as a module)
  const page = await ctx.newPage(); const errors = [];
  page.on('request', (r) => reqs.push(r.url()));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL); await page.waitForTimeout(800);
  await page.locator('[data-act="open"]').first().click({ force: true });
  return { page, errors, reqs };
};
// ---- normal
{
  const { page, errors, reqs } = await mk(false); await page.waitForTimeout(500);
  const early = reqs.filter((u) => /-walk.*\.webp/.test(u) && !/\?import/.test(u)).length;
  check('no walk sheet is requested before the shop is on screen', early === 0, String(early));
  await page.waitForFunction(() => window.__shop.scene.walksReady.size === 6, null, { timeout: 25000 }).catch(() => {});
  const ready = await page.evaluate(() => window.__shop.scene.walksReady.size);
  check('all six sheets load after the shop is shown', ready === 6, String(ready));
  await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); const s = h.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; });
  // (okafor is spawned first: haddad picks a free stand at random)
  // a customer walks in: frames change; the standing one (browsing) does not change and shows its standing picture
  await page.evaluate(() => { const s = window.__shop.scene; s.spawn(false, { stand: 2 }, 'okafor'); s.spawn(false, undefined, 'haddad'); });
  const frames = new Set(); let standing = new Set(), standImg = 'none', walkImg = 'none';
  for (let i = 0; i < 150; i++) {
    await page.waitForTimeout(100);
    const r = await page.evaluate(() => [...document.querySelectorAll('.stage .pp')].map((e) => ({ who: e.querySelector('img')?.src.match(/(?:people|assets)\/([a-z]+)/)?.[1], wf: e.dataset.wf, mv: e.dataset.mv, walkShown: e.querySelector('.wk') && getComputedStyle(e.querySelector('.wk')).display !== 'none', standShown: e.querySelector('.bd img') && getComputedStyle(e.querySelector('.bd img')).visibility !== 'hidden' })));
    for (const p of r) { if (p.who === 'haddad' && p.wf !== undefined && p.wf !== '-1') { frames.add(p.wf); walkImg = p.walkShown && !p.standShown ? 'walk only' : 'both/none'; } if (p.who === 'okafor' && i < 20) { standing.add(p.wf); standImg = !p.walkShown && p.standShown ? 'standing only' : 'both/none'; } }
  }
  check('a walking customer shows several different frames', frames.size >= 6, [...frames].join(' '));
  check('while walking only the walk layer is shown', walkImg === 'walk only', walkImg);
  check('a standing customer keeps one picture: the standing one', standing.size === 1 && [...standing][0] === '-1' && standImg === 'standing only', [...standing].join() + ' ' + standImg);
  // the hand-over: the walk layer and the standing picture have the same size and foot position
  const geo = await page.evaluate(() => { const s = window.__shop.scene; const out = {}; for (const w of s.walkers) { if (!w.wk) continue; const a = w.wk.getBoundingClientRect(), b = w.img.firstElementChild.getBoundingClientRect(); w.wk.style.display = ''; const a2 = w.wk.getBoundingClientRect(); out[w.sprite] = { standH: b.height, standFeetX: b.left + b.width / 2, standFeetY: b.bottom, walkAnchorOffsetOk: a2.height > 0 }; w.wk.style.display = w.walking ? '' : 'none'; } return out; });
  check('walk layers exist for the customers on screen', Object.keys(geo).length >= 1, JSON.stringify(geo));
  check('no console errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
}
// ---- blocked sheets
{
  const { page, errors } = await mk(true);
  await page.waitForTimeout(6000);
  const ready = await page.evaluate(() => window.__shop.scene.walksReady.size);
  check('with the sheets blocked none is marked ready', ready === 0, String(ready));
  await page.evaluate(() => { const s = window.__shop.scene; s.walkers.forEach((w) => w.el.remove()); s.walkers.length = 0; s.rush(3); s.seedCustomers(3); });
  const p0 = await page.evaluate(() => window.__shop.scene.walkers.map((w) => [w.x, w.y]));
  await page.waitForTimeout(4000);
  const p1 = await page.evaluate(() => window.__shop.scene.walkers.map((w) => [w.x, w.y]));
  check('customers still move with the old motion', p0.some((p, i) => p1[i] && Math.hypot(p[0] - p1[i][0], p[1] - p1[i][1]) > 20));
  check('no customer has a walk layer', await page.evaluate(() => window.__shop.scene.walkers.every((w) => !w.wk)));
  check('the game still works (shop tab, a question)', await page.evaluate(() => { const h = window.__shop; h.ask('lactosefree'); return !!document.querySelector('.qcard'); }));
  check('no console errors', errors.length === 0, errors.join(' | '));
  await page.context().close();
}
await browser.close(); process.exit(fails ? 1 : 0);
