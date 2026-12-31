// The first employees, played for real: hire, skip a week, get the wage bill, read the report, answer a question, let go. Also: tap targets of
// 48 px and text of 13 px or more on the new screens, nothing red there, the staff are in the save, and an old save loads with nobody hired.
// Usage: node e2e/staff.mjs [baseUrl]
import { chromium } from 'playwright';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
for (const [W, H] of [[390, 844], [360, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { const R = Date; const base = new R(2027, 0, 4, 9, 40).getTime(); const t0 = R.now(); // a Monday
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(base + (R.now() - t0)); } static now() { return base + (R.now() - t0); } } window.Date = D; });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
  const st = (f) => page.evaluate(f);
  const act = async (a) => { await page.locator(`[data-act="${a}"]`).first().click(); await page.waitForTimeout(500); };
  const toast = () => page.locator('#toast').innerText();
  const skipWeek = async () => { const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up(); await page.waitForTimeout(200); await act('skip:168'); };
  const looks = (where) => st(() => {
    const out = { small: [], tiny: [], red: [], wide: 0 };
    const p = document.querySelector('#overlay .receipt') ?? document.querySelector('#panel');
    out.wide = p.scrollWidth - p.clientWidth;
    for (const b of p.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (r.height < 47.5 || r.width < 47.5) out.small.push(`${b.innerText || b.getAttribute('aria-label')} ${r.width | 0}x${r.height | 0}`); }
    for (const e of p.querySelectorAll('*')) { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; const c = getComputedStyle(e); if (parseFloat(c.fontSize) < 13) out.tiny.push(e.textContent.slice(0, 30)); const m = c.color.match(/[\d.]+/g).map(Number); if (m[0] > 190 && m[1] < 150 && m[2] < 150) out.red.push(e.textContent.slice(0, 40)); }
    return out;
  }).then((o) => { check(`${W}: ${where}: buttons 48 px, text 13 px, nothing wider than the panel`, !o.small.length && !o.tiny.length && o.wide <= 0, JSON.stringify(o)); return o; });

  await page.goto(URL); await page.waitForTimeout(900);
  await act('open'); await page.waitForTimeout(600);
  await st(() => { const g = window.__shop; g.state.questions = []; g.state.cash = 5000; for (const l of g.state.lots) { l.qty = 9999; l.exp = null; } g.refresh(); });
  check(`${W}: the Staff row is on the Shop tab from day 1, and there are still five tabs`, await page.locator('.staffrow').count() === 1 && await page.locator('#tabs button').count() === 5);
  await act('staff'); const l1 = await looks('Staff, nobody hired'); check(`${W}: nothing red on the Staff screen`, l1.red.length === 0, l1.red.join('|'));
  check(`${W}: three people, each with wage, cost a day, tasks and temperament`, await st(() => { const c = [...document.querySelectorAll('.card.stf')]; const t = c.map((x) => x.innerText); return c.length === 3 && /\$420 a week/.test(t[0]) && /costs \$60 a day/.test(t[0]) && /\$385/.test(t[1]) && /\$55 a day/.test(t[1]) && /\$245/.test(t[2]) && /\$35 a day/.test(t[2]) && c.every((x) => x.querySelectorAll('li').length >= 2); }));
  // not enough cash: the button is off and says why
  await st(() => { window.__shop.state.cash = 100; window.__shop.refresh(); });
  check(`${W}: too little cash: hiring is off and says why`, await page.locator('[data-act="hire:tomas"]').isDisabled() && /You need \$420 in cash/.test(await page.locator('.card.stf').first().innerText()));
  await st(() => { window.__shop.state.cash = 5000; window.__shop.refresh(); });
  const e0 = await st(() => [window.__shop.state.cash, Math.round(window.__shop.state.energy)]);
  await page.locator('[data-act="hire:tomas"]').dblclick(); await page.waitForTimeout(600);
  check(`${W}: Tomás is hired once, for free, and starts tomorrow at 07:00 (a double tap changes nothing else)`, await st(() => window.__shop.state.staff.map((m) => m.id).join()) === 'tomas' && /starts tomorrow at 07:00/.test(await toast()) && JSON.stringify(e0) === JSON.stringify(await st(() => [window.__shop.state.cash, Math.round(window.__shop.state.energy)])), await toast());
  await act('hire:priya'); await act('hire:gus'); await act('close');
  // the wage bill announced on the Money page
  await act('tab:money'); const money = await page.locator('#panel').innerText();
  check(`${W}: the Money page shows the wages in the next bills (six days until Monday)`, /Next bills: \$1,775/.test(money) && /Tomás, 6 days by payday\s*\$360/.test(money) && /Gus, 6 days by payday\s*\$210/.test(money), money.slice(0, 400));
  await looks('Money');
  // a week later
  await skipWeek();
  const rep = await page.locator('.receipt').innerText();
  check(`${W}: the report lists the wages paid by days worked`, /Wages Tomás, 6 days \(Mon\)\s*-\$360\.00/.test(rep) && /Wages Priya, 6 days \(Mon\)\s*-\$330\.00/.test(rep) && /Wages Gus, 6 days \(Mon\)\s*-\$210\.00/.test(rep), rep.slice(0, 1500));
  check(`${W}: one line on what each one did`, /Tomás, 7 days\. Served/.test(rep) && /Priya, 7 days\./.test(rep) && /Gus, 7 days\. Cleaned/.test(rep));
  const num = (re) => Number((rep.match(re)?.[1] ?? 'NaN').replace(/,/g, ''));
  const sum = num(/PROFIT\s*\nSales\s*\$([\d,.]+)/) - num(/cost you\)\s*-\$([\d,.]+)/) - (/thrown out\s*-\$/.test(rep) ? num(/thrown out\s*-\$([\d,.]+)/) : 0) - num(/\nBills\s*-\$([\d,.]+)/) - num(/Wages for the days worked\s*-\$([\d,.]+)/);
  check(`${W}: wages of the 7 days worked (7 × $150) are in the profit, once, and it adds up`, num(/Wages for the days worked\s*-\$([\d,.]+)/) === 1050 && Math.abs(sum - num(/\nPROFIT\s*\$([\d,.]+)/)) < 0.02, `${sum} ${num(/\nPROFIT\s*\$([\d,.]+)/)}`);
  await looks('report');
  await act('reportClose');
  check(`${W}: the shop was kept clean and nothing is in boxes`, await st(() => window.__shop.state.dirt < 25 && window.__shop.state.garbage < 25 && !window.__shop.state.lots.some((l) => l.boxed)));
  // a question on the card
  await st(() => { const g = window.__shop; g.state.questions = []; g.state.staffAsk = { id: 77, who: 'gus', key: 'mop', ts: g.now() }; g.show('shop'); }); await page.waitForTimeout(500);
  check(`${W}: an employee's question uses the question card, with name and job`, /Cleaner\s*· Gus/.test(await page.locator('.qcard .qwho').innerText()) && await page.locator('.qcard .ans').count() === 2);
  await looks('question'); const m0 = await st(() => window.__shop.state.staff[2].mood); await act('sans:77:0');
  check(`${W}: answering closes it and moves the mood`, await page.locator('[data-act^="sans:"]').count() === 0 && (await st(() => window.__shop.state.staff[2].mood) > m0 || m0 === 100));
  // reload
  const before = await st(() => JSON.stringify(window.__shop.state.staff)); await page.waitForTimeout(300); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.evaluate(() => { window.__keep = 1; });
  check(`${W}: the staff are in the save`, before === await st(() => JSON.stringify(JSON.parse(localStorage.getItem('supermarket-game:save:v1')).staff)));
  // let go
  await st(() => { const g = window.__shop; g.state.questions = []; g.state.staffAsk = undefined; g.show('shop'); }); await act('staff'); await looks('Staff, three hired');
  const s0 = await st(() => { const s = window.__shop.state, m = s.staff[0]; return { cash: s.cash, rep: s.rep, owed: m.owed * 60, other: s.staff[1].mood }; });
  await act('askgo:tomas'); check(`${W}: letting go asks first and names the days owed`, await st(() => window.__shop.state.staff.length) === 3 && new RegExp(`\\$${s0.owed}`).test(await page.locator('.card.confirm').innerText())); await looks('confirm step');
  await act('keep'); check(`${W}: keep changes nothing`, await st(() => window.__shop.state.staff.length) === 3 && await page.locator('.card.confirm').count() === 0);
  await act('askgo:tomas'); await act('letgo:tomas');
  const s1 = await st(() => { const s = window.__shop.state; return { cash: s.cash, rep: s.rep, ids: s.staff.map((m) => m.id).join(), other: s.staff[0].mood }; });
  check(`${W}: Tomás has left, is paid, reputation stays, the others mind a little`, s1.ids === 'priya,gus' && Math.abs(s0.cash - s1.cash - s0.owed) < 0.01 && s1.rep === s0.rep && s1.other === Math.max(0, s0.other - 6), JSON.stringify([s0, s1]));
  check(`${W}: rehiring waits 7 days and says so`, await page.locator('[data-act="hire:tomas"]').isDisabled() && /hired again from/.test(await page.locator('#panel').innerText()));
  check(`${W}: no console errors`, errors.length === 0, errors.join(' | '));
  // an old save (written before there were employees)
  await st(() => { const s = JSON.parse(localStorage.getItem('supermarket-game:save:v1')); delete s.staff; delete s.staffLeft; delete s.staffAsk; delete s.nextAskId; delete s.life.wages; delete s.today.wages; window.__old = JSON.stringify(s); });
  const old = await st(() => window.__old); const p2 = await ctx.newPage(); await page.close();
  await p2.addInitScript((o) => { localStorage.setItem('supermarket-game:save:v1', o); }, old); await p2.goto(URL); await p2.waitForTimeout(900);
  check(`${W}: an old save opens as it was, with nobody hired`, await p2.evaluate((o) => { const a = JSON.parse(o), b = window.__shop.state; return !b.staff && Math.abs(a.cash - b.cash) < 1500 && a.dayNo <= b.dayNo && a.shopName === b.shopName; }, old));
  await ctx.close();
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all good'); process.exit(fails ? 1 : 0);
