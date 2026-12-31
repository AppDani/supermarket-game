// The same customer look is never on screen twice, also when more customers than looks arrive; waiting customers appear once a look is free;
// whoever asks a question is drawn and matches the portrait on the card. Steps the scene by hand (0.1 s a step, ~6 simulated minutes of a busy hour).
// Usage: node e2e/looks.mjs [baseUrl]
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { const R = Date; const base = new R(2026, 11, 29, 17, 40).getTime(); const t0 = R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
const page = await ctx.newPage(); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL); await page.waitForTimeout(1500);
await page.locator('[data-act="open"]').first().click({ force: true }); await page.waitForTimeout(1500);
await page.evaluate(() => { const h = window.__shop; h.state.questions = []; h.refresh(); h.show('shop'); });
const r = await page.evaluate(() => {
  const sc = window.__shop.scene; const out = { dup: 0, dupDom: 0, max: 0, askMiss: 0, askSteps: 0, askMismatch: 0, rushLeft: -1, seen: new Set() };
  sc.walkers.length = 0; document.querySelectorAll('.stage .pp').forEach((e) => { if (e.querySelector('.hd') === null) e.remove(); });
  sc.update({ ...sc.lastOpts, perHour: 40, open: true });
  const looks = () => sc.walkers.filter((w) => w.stage !== 'owner').map((w) => w.sprite);
  const domLooks = () => [...document.querySelectorAll('.stage .pp img')].map((i) => /people\/([a-z]+)/.exec(i.src)?.[1]).filter((n) => n && n !== 'owner');
  let t = 0;
  const run = (secs, each) => { for (let i = 0; i < secs * 10; i++) { sc.step(0.1); t += 0.1; const l = looks(); out.max = Math.max(out.max, l.length); l.forEach((x) => out.seen.add(x));
    if (new Set(l).size !== l.length) out.dup++; const d = domLooks(); if (new Set(d).size !== d.length) out.dupDom++; if (each) each(); } };
  for (let k = 0; k < 4; k++) { sc.rush(8); sc.seedCustomers(6); run(60); }          // a busy hour: 8 + 6 customers pushed in every minute
  out.rushLeft = sc.rushWait;
  // a question: the asker is drawn and matches the portrait
  const h = window.__shop; h.ask('lactosefree'); // Ms. Okafor
  const card = () => document.querySelector('.qcard .portrait')?.getAttribute('src') ?? '';
  run(40, () => { out.askSteps++; if (!looks().includes('okafor')) out.askMiss++; if (!/okafor/.test(card())) out.askMismatch++; });
  h.state.questions = []; h.refresh(); run(30);
  out.sec = t; out.seen = [...out.seen].sort().join(',');
  return out;
});
console.log(JSON.stringify(r));
check('a busy hour reached every look (customers really crowded)', r.max >= 5, String(r.max));
check('no look is drawn twice at any step', r.dup === 0 && r.dupDom === 0, `walkers ${r.dup} dom ${r.dupDom}`);
check('customers waiting for a look do appear later', r.rushLeft <= 8, String(r.rushLeft));
check('the person asking is drawn at every step of the question', r.askSteps > 0 && r.askMiss === 0, `${r.askMiss}/${r.askSteps}`);
check('the asker matches the portrait on the card', r.askMismatch === 0, `${r.askMismatch}/${r.askSteps}`);
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
