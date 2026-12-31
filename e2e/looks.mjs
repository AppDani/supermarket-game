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
  const sc = window.__shop.scene; const h = window.__shop;
  const out = { dup: 0, dupDom: 0, max: 0, askMiss: 0, askSteps: 0, askMismatch: 0, askInLine: 0, askAway: 0, rushLeft: -1, seen: new Set(), entered: 0, left: 0, minDist: 1e9, minPair: '', frozen: 0, crowd: 0, rushAfterClose: -1 };
  sc.walkers.forEach((w) => w.el.remove()); sc.walkers.length = 0;
  sc.update({ ...sc.lastOpts, perHour: 40, open: true });
  const looks = () => sc.walkers.filter((w) => w.stage !== 'owner').map((w) => w.sprite);
  const domLooks = () => [...document.querySelectorAll('.stage .pp img')].map((i) => /people\/([a-z]+)/.exec(i.src)?.[1]).filter((n) => n && n !== 'owner');
  const still = new Map(); const known = new Set(); let t = 0, lastMove = 0;
  const run = (secs, each) => { for (let i = 0; i < secs * 10; i++) { sc.step(0.1); t += 0.1;
    const ws = sc.walkers.filter((w) => w.stage !== 'owner' && !(w.delay > 0)); const l = ws.map((w) => w.sprite); out.max = Math.max(out.max, l.length); l.forEach((x) => out.seen.add(x));
    if (new Set(l).size !== l.length) out.dup++; const d = domLooks(); if (new Set(d).size !== d.length) out.dupDom++;
    for (const w of ws) { if (!known.has(w)) { known.add(w); out.entered++; } still.set(w, w.moving || w.hold > 0 ? 0 : (still.get(w) ?? 0) + 0.1); if (w.moving) lastMove = t; }
    for (const w of [...known]) if (!sc.walkers.includes(w)) { known.delete(w); still.delete(w); out.left++; }
    const st = ws.filter((w) => (still.get(w) ?? 0) >= 1 && ['browse', 'queue', 'pay', 'ask'].includes(w.stage));
    for (let a = 0; a < st.length; a++) for (let b = a + 1; b < st.length; b++) { const dd = Math.hypot(st[a].x - st[b].x, st[a].y - st[b].y); if (dd < out.minDist) { out.minDist = dd; out.minPair = `${st[a].sprite}@${Math.round(st[a].x)},${Math.round(st[a].y)} ${st[b].sprite}@${Math.round(st[b].x)},${Math.round(st[b].y)} ${st[a].stage}/${st[b].stage}`; } }
    if (each) each(); } };
  for (let k = 0; k < 4; k++) { sc.rush(8); sc.seedCustomers(6); run(60); }          // a busy hour: 8 + 6 customers pushed in every minute
  out.rushLeft = sc.rushWait;
  // a question stays open for 5 simulated minutes (nobody answers): the asker waits aside, everybody else keeps shopping, paying and leaving
  sc.walkers.forEach((w) => w.el.remove()); sc.walkers.length = 0; known.clear(); still.clear(); sc.spawn(false, 'pay', 'okafor'); // Ms. Okafor stands at the till when her question opens
  sc.rush(4); run(0.5); h.ask('lactosefree');
  const card = () => document.querySelector('.qcard .portrait')?.getAttribute('src') ?? '';
  const e0 = out.entered, l0 = out.left; let move = 0, windows = 0, quietMax = 0, quiet = 0;
  const ticks = [60, 120, 180, 240];
  run(300, () => { if (ticks.includes(Math.round(out.askSteps / 10)) && out.askSteps % 10 === 0) { sc.rush(5); sc.seedCustomers(4); } out.askSteps++; const ws = sc.walkers.filter((w) => w.stage !== 'owner');
    const a = ws.find((w) => w.sprite === 'okafor'); if (!a) out.askMiss++; else if ((a.stage === 'queue' || a.stage === 'pay') && out.askSteps > 300) out.askInLine++; // (30 s to walk out of the line they were already in)
    if (!/okafor/.test(card())) out.askMismatch++;
    if (ws.some((w) => w.moving)) quiet = 0; else { quiet += 0.1; quietMax = Math.max(quietMax, quiet); } });
  out.enteredQ = out.entered - e0; out.leftQ = out.left - l0; out.quietMax = Math.round(quietMax);
  out.askerAt = (() => { const a = sc.walkers.find((w) => w.sprite === 'okafor'); return a ? [Math.round(a.x), Math.round(a.y), a.stage] : null; })();
  // answered: the asker carries on, nothing stays behind
  h.state.questions = []; h.refresh(); run(60);
  // closing the shop clears customers still waiting for a look
  sc.rush(8); sc.rush(8); sc.update({ ...sc.lastOpts, open: false }); run(1); out.rushAfterClose = sc.rushWait;
  out.sec = t; out.seen = [...out.seen].sort().join(',');
  return out;
});
console.log(JSON.stringify(r));
check('a busy hour reached every look (customers really crowded)', r.max >= 5, String(r.max));
check('no look is drawn twice at any step', r.dup === 0 && r.dupDom === 0, `walkers ${r.dup} dom ${r.dupDom}`);
check('customers waiting for a look do appear later', r.rushLeft >= 0 && r.rushLeft <= 12, String(r.rushLeft));
check('the person asking is drawn at every step of the question', r.askSteps > 0 && r.askMiss === 0, `${r.askMiss}/${r.askSteps}`);
check('the asker matches the portrait on the card', r.askMismatch === 0, `${r.askMismatch}/${r.askSteps}`);
check('the asker never holds the till or a place in line', r.askInLine === 0 && r.askerAt && r.askerAt[2] === 'ask', `${r.askInLine} steps in line, now ${JSON.stringify(r.askerAt)}`);
check('with the question open for 5 minutes people keep entering and leaving', r.enteredQ >= 10 && r.leftQ >= 10, `entered ${r.enteredQ} left ${r.leftQ}`);
check('the shop never stands still for 20 s while the question is open', r.quietMax < 20, `longest quiet spell ${r.quietMax} s`);
check('standing people are at least 26 units apart', r.minDist >= 26, `${r.minDist.toFixed(1)}: ${r.minPair}`);
check('rush customers waiting for a look are cleared when the shop closes', r.rushAfterClose === 0, String(r.rushAfterClose));
check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close(); process.exit(fails ? 1 : 0);
