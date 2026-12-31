// A week with empty shelves, played through the screens: hire all three, never order, skip a day, then a week. Checks the reputation, the wording and the
// colours of the report, and that the message after opening the shop stays clear of a panel that opens under it. Saves shots, and strips of a person turning.
// Usage: node e2e/v20.mjs [baseUrl] [outDir]
import { chromium } from 'playwright';
import fs from 'node:fs';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const OUT = process.argv[3] ?? process.env.OUT ?? '/Users/danielarog/orca/workspaces/supermarket-game/playable-test-shots-v20/';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const open = async (W, H, scale = 2) => {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: scale, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { const R = Date; const base = new R(2027, 0, 4, 9, 40).getTime(); const t0 = R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
  const page = await ctx.newPage(); page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(URL); await page.waitForTimeout(1200); return page;
};
for (const [W, H] of [[390, 844], [360, 800]]) {
  const page = await open(W, H);
  const shot = async (n) => { await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}${n}-${W}.png` }); };
  const act = async (a) => { await page.locator(`[data-act="${a}"]`).first().click(); };
  const skip = async (n) => { const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up(); await page.waitForTimeout(250); await act(`skip:${n}`); await page.waitForTimeout(500); };
  await act('open'); await page.waitForTimeout(400);
  // the message is up: open the tall Staff panel under it and look at every frame
  await page.evaluate(() => { window.__gap = []; const look = () => { const t = document.querySelector('#toast'); if (t.classList.contains('show')) window.__gap.push(document.querySelector('#panel').getBoundingClientRect().top - t.getBoundingClientRect().bottom); }; const f = () => { setTimeout(look, 0); requestAnimationFrame(f); }; f(); }); // (after the frame is drawn, not in the middle of it)
  await act('staff'); await page.waitForTimeout(500); await shot('01-message-above-staff');
  const gap = await page.evaluate(() => [window.__gap.length, Math.min(...window.__gap), document.querySelector('#toast').innerText]);
  check(`${W}: the message about the first customers never lies under the Staff panel`, gap[0] > 20 && gap[1] >= 0 && /customers/.test(gap[2]), JSON.stringify(gap));
  for (const id of ['tomas', 'priya', 'gus']) { await act(`hire:${id}`); await page.waitForTimeout(600); }
  await skip(24); check(`${W}: the look-around hint does not lie on the report`, await page.evaluate(() => { const h = document.querySelector('.panhint'); if (!h) return true; const b = h.getBoundingClientRect(); const top = document.elementsFromPoint(b.x + b.width / 2, b.y + b.height / 2)[0]; return !h.contains(top) && Number(getComputedStyle(h).zIndex || 0) < Number(getComputedStyle(document.querySelector('#overlay')).zIndex); }));
  const day = await page.locator('.receipt').innerText(); await act('reportClose'); await page.waitForTimeout(300);
  check(`${W}: after one day the report names the day`, /[+−][\d.]+ on Monday\. Main reason: /.test(day), day.slice(-300));
  const rep0 = await page.evaluate(() => window.__shop.state.rep);
  await skip(168); const text = await page.locator('.receipt').innerText(), rep1 = await page.evaluate(() => window.__shop.state.rep);
  check(`${W}: a week with empty shelves costs about 3 points a day, with all three at work`, rep1 < rep0 - 14 && rep1 > rep0 - 25, `${rep0} -> ${rep1}`);
  check(`${W}: one reputation line for the week, with the main reason`, /−[\d.]+ in 7 days\. Main reason: customers found empty shelves\./.test(text) && !/for the day\./.test(text) && (text.match(/Main reason/g) ?? []).length === 1, text.slice(-420));
  const sold = Number(/Items sold\s+(\d+)/.exec(text)?.[1]), said = Number(/about (\d+) customers?/.exec(text)?.[1] ?? 0);
  check(`${W}: Tomás is not credited with more customers than items were sold`, said <= sold && (said > 0 || /hardly anybody found something to buy/.test(text)), `${said} of ${sold}`);
  const red = await page.evaluate(() => [...document.querySelectorAll('.receipt .loss')].map((e) => e.innerText.replace(/\s+/g, ' ')));
  check(`${W}: red only for money lost (not for goods sold, wages or bills)`, !red.some((x) => /Goods sold|Wages|Bills|Rent|Electricity|Cash change/.test(x)), red.join(' | '));
  await shot('02-empty-week-report-top');
  for (const [n, sel] of [['03-empty-week-report-staff', 'YOUR STAFF'], ['04-empty-week-report-end', 'PROFIT']]) { await page.evaluate((t) => { const r = document.querySelector('.receipt'), e = [...r.querySelectorAll('div')].find((x) => x.textContent === t); r.scrollTop = e.offsetTop - r.offsetTop - 20; }, sel); await shot(n); }
  check(`${W}: no page errors`, page.errors.length === 0, page.errors.join(' | ')); await page.context().close();
}
{ // strips: one person turning round, 8 frames in a row at 60 a second
  const page = await open(390, 844, 3); await page.locator('[data-act="open"]').first().click(); await page.waitForTimeout(400);
  await page.evaluate(() => { const h = window.__shop, d = () => ({ days: 0, customers: 0, sales: 0, unpacked: 0, saved: 0, cleaned: 0, bags: 0 }); h.state.questions = []; h.state.staff = ['priya', 'gus'].map((id) => ({ id, from: h.now() - 9e7, owed: 1, days: 1, mood: 70, why: [], low: 0, done: d() })); h.refresh(); });
  await page.waitForTimeout(9000);
  await page.evaluate(() => { const s = window.__shop.scene; window.__step = s.step.bind(s); s.step = () => {}; document.querySelector('#panel').style.visibility = 'hidden'; document.querySelector('#toast').style.visibility = 'hidden'; }); // from here the picture is stepped by hand
  for (const who of ['gus', 'lena', 'owner']) {
    await page.evaluate((who) => { const s = window.__shop.scene; for (const w of s.walkers) if (w.sprite !== who || w.stage === 'owner') w.el.style.visibility = 'hidden';
      if (who === 'owner') { if (!s.walkers.some((w) => w.stage === 'owner')) s.ownerWalk('unpack'); } else if (!s.walkers.some((w) => w.sprite === who)) s.spawn(true, undefined, who);
      const w = s.walkers.find((x) => (who === 'owner' ? x.stage === 'owner' : x.sprite === who && x.stage !== 'owner')); window.__w = w; w.el.style.visibility = ''; w.hold = 0; w.img.style.opacity = '1'; w.inside = true; w.x = 455; w.y = 545; w.face = 1; w.fs = 1; w.route = [{ p: [487, 545] }, { p: [415, 545] }]; w.stage = who === 'owner' ? 'owner' : w.stage;
      s.focusArt(480, 500, 2.6); }, who);
    await page.waitForTimeout(900);
    const pics = []; let turned = -1;
    for (let i = 0; i < 400 && pics.length < 90; i++) {
      const side = await page.evaluate(() => { window.__step(1 / 60); return window.__w.face; });
      const near = await page.evaluate(() => window.__w.x > 477);
      if (turned < 0 && side === -1) turned = pics.length;
      if (near || turned >= 0) pics.push(await page.screenshot({ clip: await page.evaluate(() => { const g = window.__shop.scene.geo, w = window.__w; return { x: 487 * g.s + g.tx - 55, y: 545 * g.s + g.ty - 128, width: 110, height: 145 }; }) }));
      if (turned >= 0 && pics.length >= turned + 6) break;
    }
    const strip = pics.slice(Math.max(0, turned - 2), turned + 6);
    const p = await browser.newPage({ viewport: { width: 1360, height: 230 } });
    await p.setContent(`<body style="margin:0;background:#222;display:flex;gap:4px">${strip.map((b) => `<img style="width:166px" src="data:image/png;base64,${b.toString('base64')}">`).join('')}`); await p.waitForTimeout(200);
    await p.screenshot({ path: `${OUT}10-turning-${who}.png` }); await p.close();
    check(`strip of ${who} turning`, turned >= 0 && strip.length === 8, `${turned} ${pics.length}`);
  }
  await page.context().close();
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all good', OUT); process.exit(fails ? 1 : 0);
