// Top bar at 390 and 360 px: every pill/chip ends inside the screen, nothing is clipped, text is 13px+.
// Matrix: clocks "Wed 21:00 Closed" and "Thu 00:14 Closed", energy 100 and 125, cash $12,345 and $3,000. Also shots in OUT.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v11/';
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (n, ok, x = '') => { if (!ok) { console.log(`FAIL  ${n}  ${x}`); fails++; } };
const browser = await chromium.launch();
let n = 0;
async function run(w, hh, mm, day, en, cash, shotName) {
  const c = await browser.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await c.addInitScript(({ hh, mm, day }) => { const R = Date; const base = new R(2026, 11, day, hh, mm).getTime(); const t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; }, { hh, mm, day });
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5199/supermarket-game/'); await p.waitForTimeout(1200);
  await p.locator('[data-act="open"]').first().click({ force: true }); await p.waitForTimeout(800);
  await p.evaluate(({ en, cash }) => { const h = window.__shop; h.state.questions = []; h.state.energy = en; h.state.cash = cash; h.refresh(); }, { en, cash });
  await p.waitForTimeout(400);
  const r = await p.evaluate(() => {
    const items = [...document.querySelectorAll('#hud > .pill, #hud > .chip')].map((e) => ({ id: e.id || e.className, right: Math.round(e.getBoundingClientRect().right), clipped: e.scrollWidth > e.clientWidth + 1 }));
    const small = [...document.querySelectorAll('#hud *')].filter((e) => e.children.length === 0 && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.textContent);
    return { items, small, cw: document.documentElement.clientWidth, txt: document.getElementById('hud').textContent.replace(/\s+/g, ' ') };
  });
  const tag = `${w}px ${hh}:${String(mm).padStart(2, '0')} energy ${en} $${cash}`;
  n++;
  check(`${tag}: every item right edge <= ${w}`, r.items.every((i) => i.right <= w), JSON.stringify(r.items));
  check(`${tag}: nothing clipped inside an item`, r.items.every((i) => !i.clipped), JSON.stringify(r.items));
  check(`${tag}: text 13px+`, r.small.length === 0, r.small.join(','));
  check(`${tag}: no page errors`, errs.length === 0, errs.join('|'));
  if (shotName) { await p.screenshot({ path: OUT + shotName + '.png', clip: { x: 0, y: 0, width: w, height: 90 } }); console.log(OUT + shotName + '.png', r.txt); }
  await c.close();
}
for (const w of [390, 360])
  for (const [hh, mm, day] of [[21, 0, 30], [0, 14, 31], [14, 20, 29]])
    for (const en of [100, 125]) for (const cash of [12345, 3000, 99999]) await run(w, hh, mm, day, en, cash);
for (const w of [390, 360]) {
  await run(w, 0, 14, 31, 100, 12345, `topbar-${w}-100-closed`);
  await run(w, 14, 20, 29, 100, 3000, `topbar-${w}-100-open`);
  await run(w, 14, 20, 29, 115, 3000, `topbar-${w}-115of125`);
}
await browser.close();
console.log(fails ? `${fails} FAILED of ${n} runs` : `all ${n} runs passed`);
process.exit(fails ? 1 : 0);
