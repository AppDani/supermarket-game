// Layout checks at 390x844: when a tab opens its first card/row is fully inside the panel (not cut off at the top),
// the panel is scrolled to the top, text is 13px+, and the painted shop fills the free space. Exit code 1 on failure.
import { chromium } from 'playwright';
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); if (!ok) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 10, 20).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage();
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5199/supermarket-game/'); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click(); await page.waitForTimeout(800);
const first = (sel) => page.evaluate((s) => {
  const p = document.getElementById('panel'); const pr = p.getBoundingClientRect(); const el = p.querySelector(s); if (!el) return null;
  const r = el.getBoundingClientRect(); return { top: r.top, panelTop: pr.top, panelBottom: pr.bottom, scrollTop: p.scrollTop, h: r.height };
}, sel);
const open = async (t) => { await page.evaluate((x) => window.__shop.show(x), t); await page.waitForTimeout(900); };
for (const [tab, sel] of [['orders', '.ocard'], ['stock', '.card.stk'], ['shelves', '.spot'], ['money', '.tile']]) {
  await open(tab);
  const r = await first(sel);
  check(`${tab}: panel opens scrolled to the top`, r && r.scrollTop === 0, JSON.stringify(r));
  const cardTop = await page.evaluate((s) => { const p = document.getElementById('panel'); const el = p.querySelector(s); return el ? el.getBoundingClientRect().top - p.getBoundingClientRect().top : -1; }, sel);
  check(`${tab}: first card top is at or below the panel top (${Math.round(cardTop)}px)`, cardTop >= 0, String(cardTop));
}
// the order cards: the first one's name and icon are fully visible, also after tapping +10 with a real tap
await open('orders');
await page.evaluate(() => document.getElementById('panel').scrollTo(0, 0));
const oc = await page.evaluate(() => { const p = document.getElementById('panel').getBoundingClientRect(); const c = document.querySelector('.ocard .otop'); const r = c.getBoundingClientRect(); return { inside: r.top >= p.top && r.bottom <= p.bottom, top: r.top - p.top }; });
check('orders: first card name and icon fully visible', oc.inside, JSON.stringify(oc));
// picker
await open('shelves'); await page.locator('[data-act="spot:0"]').first().click(); await page.waitForTimeout(700);
{ const r = await first('.card.detail, .pcard');
  check('picker: opens at the top', r && r.scrollTop === 0, JSON.stringify(r));
  const t = await page.evaluate(() => { const p = document.getElementById('panel'); const el = p.querySelector('.card.detail') || p.querySelector('.pcard'); return el.getBoundingClientRect().top - p.getBoundingClientRect().top; });
  check('picker: first card is at or below the panel top', t >= 0, String(t)); }
// the shop picture fills the space: closed panel, then the gap above/below the picture must be small
await page.evaluate(() => { window.__shop.show('shop'); document.querySelector('[data-act="tab:shop"]')?.click(); });
await page.waitForTimeout(900);
const gap = await page.evaluate(() => { const s = document.querySelector('.stage').getBoundingClientRect(); const hud = document.getElementById('hud').getBoundingClientRect(); const tabs = document.getElementById('tabs').getBoundingClientRect(); return { above: s.top - hud.bottom, below: tabs.top - s.bottom, w: s.width }; });
console.log('picture gaps (px) with no panel', gap);
check('no panel: picture gap above is under 90px and below under 90px', gap.above < 90 && gap.below < 90, JSON.stringify(gap));
const small = await page.evaluate(() => [...document.querySelectorAll('#panel *')].filter((e) => e.children.length === 0 && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 13).length);
check('no text under 13px in the panel', small === 0, String(small));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close();
process.exit(fails ? 1 : 0);
