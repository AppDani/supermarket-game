// Nobody is ever drawn narrower than 85% of their width, also while turning round: a busy shop with all three employees, rushes and owner chores for 40 s,
// every drawn frame of every person looked at (customers, employees, the owner on a chore, whoever stands at the till or in the corner).
// Usage: node e2e/turns.mjs [baseUrl]
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
for (const sheets of [true, false]) { // with the walk sheets, and with them blocked (the old bouncing motion)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { const R = Date; const base = new R(2027, 0, 5, 16, 20).getTime(); const t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
  if (!sheets) await ctx.route(/-walk[^/]*\.webp/, (r) => (r.request().resourceType() === 'image' && !/owner-walk/.test(r.request().url()) ? r.abort() : r.continue()));
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL); await page.waitForTimeout(900); await page.locator('[data-act="open"]').first().click(); await page.waitForTimeout(500);
  await page.evaluate(() => { const h = window.__shop, d = () => ({ days: 0, customers: 0, sales: 0, unpacked: 0, saved: 0, cleaned: 0, bags: 0 }); h.state.questions = []; h.state.staff = ['tomas', 'priya', 'gus'].map((id) => ({ id, from: h.now() - 9e7, owed: 1, days: 1, mood: 70, why: [], low: 0, done: d() })); h.refresh(); });
  await page.waitForTimeout(sheets ? 9000 : 1000);
  const r = await page.evaluate(() => new Promise((res) => {
    const sc = window.__shop.scene, out = { frames: 0, samples: 0, min: 9, who: '', turns: {}, quick: 0, quickWho: '', people: {} };
    const last = new WeakMap(), kinds = ['clean', 'unpack', 'garbage', 'serve']; let k = 0, trips = 0, t0 = performance.now(), next = 0;
    const f = (t) => {
      if (t - t0 > next) { next += 6000; sc.rush(3); sc.ownerWalk(kinds[k++ % 4]); sc.update({ ...sc.lastOpts, perHour: 40, unpacked: ++trips }); }
      out.frames++;
      for (const el of document.querySelectorAll('.stage .pp')) {
        if (el.classList.contains('gone') || el.style.visibility === 'hidden') continue;
        const w = sc.walkers.find((x) => x.el === el), name = w ? (w.stage === 'owner' ? 'owner' : w.sprite) : 'standing';
        for (const b of el.querySelectorAll('.bd')) {
          const cs = getComputedStyle(b); if (cs.display === 'none') continue;
          const m = new DOMMatrixReadOnly(cs.transform), sx = Math.hypot(m.a, m.b), side = m.a < 0 ? -1 : 1;
          out.samples++; out.people[name] = 1; if (sx < out.min) { out.min = sx; out.who = name; }
          const p = last.get(b); if (p && p.side !== side) { out.turns[name] = (out.turns[name] ?? 0) + 1; if (t - p.at < 300) { out.quick++; out.quickWho = name; } }
          if (!p || p.side !== side) last.set(b, { side, at: p ? t : -9999 });
        }
      }
      if (t - t0 < 40000) requestAnimationFrame(f); else res(out);
    };
    requestAnimationFrame(f);
  }));
  const L = sheets ? 'walk sheets' : 'without sheets';
  console.log(JSON.stringify(r));
  check(`${L}: nobody is ever narrower than 85%`, r.min >= 0.85, `${(r.min * 100).toFixed(0)}% (${r.who})`);
  check(`${L}: customers, employees and the owner really turned round (at least 20 turns)`, Object.values(r.turns).reduce((a, b) => a + b, 0) >= 20 && r.turns.owner > 0 && (r.turns.gus ?? 0) + (r.turns.priya ?? 0) > 0, JSON.stringify(r.turns));
  check(`${L}: nobody turns back within 0.3 s`, r.quick === 0, `${r.quick} (${r.quickWho})`);
  check(`${L}: no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all good'); process.exit(fails ? 1 : 0);
