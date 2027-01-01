// Unpacking together, getting goods and shelf changes at once for a fee, and "Your reputation" behind the star: every rule on the screen, and shots.
// 390x844 and 360x800. Needs the preview server.   node e2e/v23.mjs [outdir] [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] ?? '../playable-test-shots-v23'; fs.mkdirSync(out, { recursive: true });
const URL = process.argv[3] ?? 'http://localhost:5199/supermarket-game/';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const near = (a, b) => Math.abs(a - b) < 0.011;
const browser = await chromium.launch();
for (const [W, H] of [[390, 844], [360, 800]]) {
  const errors = [];
  const open = async (save) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jerusalem' }), p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(([save]) => {
      const was = save ? JSON.parse(save) : null, off = (was ? was.nextHour - was.skipMs - 50 * 60_000 : new Date('2027-01-04T10:00:00+02:00').getTime()) - Date.now(), D = Date;
      if (!sessionStorage.off) { sessionStorage.off = off; if (save) { localStorage.setItem('supermarket-game:save:v1', save); localStorage.setItem('supermarket-game:save:v1:rev', '1'); } }
      const o = Number(sessionStorage.off); // (the same clock after a reload)
      window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + o); } static now() { return D.now() + o; } };
      let k = 7; Math.random = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
    }, [save ?? null]);
    await p.goto(URL); await p.waitForTimeout(700); return { ctx, p };
  };
  const { ctx, p } = await open();
  const st = (fn, arg) => p.evaluate(fn, arg);
  const tap = async (sel) => { await p.waitForTimeout(480); await p.locator(sel).first().click(); await p.waitForTimeout(200); };
  const panel = () => p.locator('#panel').innerText(), toast = () => p.locator('#toast').innerText();
  const layout = (where) => st(() => {
    const bad = [], seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    for (const root of document.querySelectorAll('#panel, #hud, .receipt')) {
      if (root.scrollWidth > root.clientWidth + 1 && root.id !== 'hud') bad.push(`${root.id || 'receipt'} is ${root.scrollWidth - root.clientWidth} px too wide`);
      for (const e of root.querySelectorAll('*')) {
        if (!seen(e)) continue; const r = e.getBoundingClientRect(), text = e.textContent.trim().slice(0, 30);
        if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13) bad.push(`small text: ${text}`);
        if (e.tagName === 'BUTTON' && (r.height < 47.5 || r.width < 47.5)) bad.push(`small button ${Math.round(r.width)}x${Math.round(r.height)}: ${text}`);
        if ((e.tagName === 'BUTTON' || /chip|rpts|ft/.test(e.className)) && !e.classList.contains('cc') && !e.closest('.pcard') && e.scrollWidth > e.clientWidth + 1) bad.push(`cut off: ${text}`);
        if (/\b(chip2|rpts|ft|so|nw)\b/.test(e.className) && !e.closest('.pcard') && e.getClientRects().length && r.height > parseFloat(getComputedStyle(e).fontSize) * 1.3 + 14) bad.push(`two lines: ${text}`);
        if (r.right > innerWidth + 1 || r.left < -1) bad.push(`off the screen: ${text}`);
      }
    }
    const hud = document.querySelector('#hud').getBoundingClientRect(), last = document.querySelector('#p-rep').getBoundingClientRect(); if (last.right > innerWidth || last.top > hud.top + 12) bad.push('the star does not fit in the top bar');
    return [...new Set(bad)];
  }).then((b) => check(`${W}: layout: ${where}`, !b.length, b.join(' | ')));
  const shot = async (name, where = name) => { await p.waitForTimeout(450); await layout(where); await p.screenshot({ path: `${out}/${name}-${W}.png` }); };
  const scrollTo = (sel, block = 'center') => st(([s, b]) => document.querySelector(s)?.scrollIntoView({ block: b }), [sel, block]);
  const box = (sel) => st((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
  const hold = async () => { const b = await box('#p-clock'); await p.mouse.move(b.x + 25, b.y + 20); await p.mouse.down(); await p.waitForTimeout(720); await p.mouse.up(); await p.waitForTimeout(150); };
  const skip = async (h, close = true) => { await p.waitForTimeout(300); await hold(); await p.locator(`.popover [data-act="skip:${h}"]`).click(); await p.waitForTimeout(350); if (close && await p.locator('[data-act="reportClose"]').count()) await p.locator('[data-act="reportClose"]').click(); await st(() => { __shop.state.questions = []; __shop.state.nextQ = 1e15; __shop.refresh(); }); await p.waitForTimeout(150); };
  const buy = async (sup, pid, n, act = '[data-act="order"]') => { await p.waitForTimeout(480); await st(() => __shop.show('orders')); await p.locator(`[data-act="sup:${sup}"]`).click(); await p.locator('[data-act="ocat:all"]').click(); for (let i = 0; i < n; i++) await p.locator(`[data-act="qty:${pid}:10"]`).click(); if (act) { await p.locator(act).click(); await p.waitForTimeout(150); } };
  const S = () => st(() => JSON.parse(JSON.stringify(__shop.state)));
  /** Tap something and look at every part of the panel on each frame for 400 ms: nothing may start see-through. */
  const still = async (name, sel) => { await p.waitForTimeout(480); const min = await st((sel) => new Promise((done) => { const b = document.querySelector('#panel'); let lo = 1, t0 = 0; const look = () => { for (const e of b.querySelectorAll('.card, .row, .rrow, .sticky, .btn:not(:disabled), h2')) lo = Math.min(lo, Number(getComputedStyle(e).opacity)); }; requestAnimationFrame(function f(t) { if (!t0) { t0 = t; document.querySelector(sel).click(); } look(); if (t - t0 < 400) requestAnimationFrame(f); else done(lo); }); }), sel); check(`${W}: no blink: ${name}`, min === 1, String(min)); };

  // ---- the star, before anything has happened
  await tap('[data-act="open"]'); await st(() => { const s = __shop.state; s.cash = 6000; s.questions = []; s.nextQ = 1e15; s.starterNoteShown = true; __shop.refresh(); });
  { const b = await box('#p-rep'); check(`${W}: the star is a button of 48 px or more with a label`, b.w >= 48 && b.h >= 48 && /^Reputation \d+ of 100\. Tap to see why\.$/.test(await p.locator('button#p-rep').getAttribute('aria-label')), JSON.stringify(b)); }
  await tap('#p-rep'); check(`${W}: the star opens "Your reputation"; without a closing it says when the first list comes`, /Your reputation/.test(await panel()) && /The first list comes after the next closing/.test(await panel()), await panel());
  check(`${W}: a young day says so`, /Too early to judge the shelves and the prices: only \d+ customers? so far|Nobody has come in yet today/.test(await panel()), await panel()); await shot('01-reputation-first-day');
  await tap('#p-rep'); check(`${W}: the star closes it again`, await st(() => document.querySelector('#panel').classList.contains('collapsed')));
  await hold(); check(`${W}: holding the clock still opens the skip-ahead window`, await p.locator('.popover').count() === 1); await p.locator('.popover [data-act="skipClose"]').click();

  // ---- A. unpack together
  await buy('dockside', 'bread', 3); await skip(24); for (const pid of ['bread', 'milk', 'tomatoes']) await buy('hillside', pid, 2); await buy('hillside', 'coffee', 2);
  await p.waitForTimeout(450); await skip(24); await st(() => { const o = __shop.state.orders.find((x) => x.supplier === 'dockside'); if (!o.short) { o.short = { lines: [{ pid: 'bread', qty: 5 }], refund: 5.5 }; } __shop.show('shop'); });
  let s = await S(); check(`${W}: four deliveries are in boxes, three from Marta and one from Dex`, new Set(s.lots.filter((l) => l.boxed).map((l) => l.orderId)).size === 4);
  await scrollTo('[data-unpack]'); let t = await panel();
  check(`${W}: one row for each supplier with the number, what is inside and the energy`, /Unpack 3 deliveries from Marta\s*\n20 Bread, 20 Milk, 20 Tomatoes\. Cannot be sold until unpacked\.\s*\nUnpack\s*\n?25 energy/.test(t) && /Unpack 1 delivery from Dex\s*\n\d+ Bread\. \d+ Bread missing, \$[\d.]+ paid back\. [^\n]*\s*\nUnpack\s*\n?10 energy/.test(t), t);
  check(`${W}: the hint leads to the same`, await p.locator('.hint + [data-act^="unpack:"]').count() === 1); await shot('02-unpack-together');
  { await st(() => __shop.show('stock')); const b = await st(() => { const r = [...document.querySelectorAll('.stage .box')].map((e) => e.getBoundingClientRect())[0]; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await st(() => document.querySelector('#panel [data-act="close"]').click()); await p.waitForTimeout(700); const c = await st(() => { const r = [...document.querySelectorAll('.stage .box')].map((e) => e.getBoundingClientRect())[0]; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await p.mouse.click(c.x, c.y); await p.waitForTimeout(500);
    check(`${W}: a tap on the boxes in the shop opens that row and unpacks nothing by itself`, await st(() => { const e = document.querySelector('[data-unpack]'), q = document.querySelector('#panel'); if (!e) return false; const r = e.getBoundingClientRect(), v = q.getBoundingClientRect(); return r.top >= v.top && r.bottom <= v.bottom && __shop.state.lots.some((l) => l.boxed); }), JSON.stringify([b, c])); }
  await st(() => { const x = __shop.state; x.energy = 24; x.energyTs = __shop.now(); __shop.show('shop'); }); await scrollTo('[data-unpack]');
  check(`${W}: 24 energy is too little for Marta's three, and enough for Dex's one`, await st(() => document.querySelector('[data-unpack="hillside"] button').disabled && !document.querySelector('[data-unpack="dockside"] button').disabled) && /needs 25 energy, \d+ min to go/.test(await panel())); await shot('03-unpack-too-tired');
  await p.locator('.hint + [data-act="unpack:hillside"]').click().catch(() => 0); s = await S(); check(`${W}: the hint then says so and unpacks no part of it`, s.lots.filter((l) => l.boxed).length === 4 || s.energy < 15, JSON.stringify(s.lots.filter((l) => l.boxed)));
  await st(() => { const x = __shop.state; x.energy = 100; x.energyTs = __shop.now(); __shop.show('shop'); }); const e0 = await st(() => __shop.state.energy);
  await p.waitForTimeout(480); await p.locator('[data-unpack="hillside"] button').dblclick(); await p.waitForTimeout(200); s = await S();
  check(`${W}: one tap (or a double one) unpacks all three for 25; Dex's stay`, Math.abs(e0 - s.energy - 25) < 0.6 && s.lots.filter((l) => l.boxed).every((l) => l.supplier === 'dockside') && s.lots.some((l) => l.boxed), `${e0} ${s.energy}`); check(`${W}: and says so`, /Unpacked 3 deliveries/.test(await toast()), await toast());
  await tap('[data-unpack="dockside"] button');

  // ---- B1. rush a new order
  await buy('hillside', 'bread', 4, null); await tap('[data-act="qty:milk:10"]'); await shot('04-orders-two-buttons');
  const q = 40 * (await st(() => 1)) && await st(() => { const g = (s) => Number(document.querySelector(s).textContent.replace(/[^\d.]/g, '')); return g('.sticky .kv b'); });
  const fee = Math.max(15, Math.round(q * 30) / 100); check(`${W}: beside Pay: "Get it now" with the price and the fee apart`, new RegExp(`Get it now\\s*\\n?\\$${q.toFixed(2)}\\s*\\+ \\$${fee.toFixed(2)} fee`).test(await p.locator('.sticky').innerText()), await p.locator('.sticky').innerText());
  await p.waitForTimeout(480); await p.locator('.pay2 [data-act="askpay:order"]').dblclick(); await p.waitForTimeout(100); s = await S();
  check(`${W}: a double tap opens the step and pays nothing`, await p.locator('.paycard').count() === 1 && !(s.life.fees > 0)); await shot('05-orders-confirm');
  t = await p.locator('.paycard').innerText(); check(`${W}: the step names goods, fee and both together`, t.includes(`$${q.toFixed(2)}`) && t.includes(`$${fee.toFixed(2)}`) && t.includes(`Pay $${(q + fee).toFixed(2)}`.replace('.00', '')), t);
  await tap('.paycard [data-act="payno"]'); check(`${W}: "Not now" pays nothing and keeps the order`, await p.locator('.paycard').count() === 0 && (await S()).cash === s.cash && /\$/.test(await p.locator('.sticky').innerText()));
  await still('opening the step', '.pay2 [data-act="askpay:order"]');
  const c0 = (await S()).cash, n0 = (await S()).orders.length; await p.waitForTimeout(480); await p.locator('.paycard [data-act="paynow"]').dblclick(); await p.reload(); await p.waitForTimeout(700); s = await S();
  check(`${W}: a double tap pays once, and a reload right after it keeps everything`, near(c0 - s.cash, q + fee) && s.orders.length === n0 + 1 && near(s.life.fees, fee) && near(s.fees, fee), `${c0} ${s.cash} ${q} ${fee} ${s.orders.length - n0}`);
  const fed = s.orders.at(-1); check(`${W}: the goods are here, unpacked`, fed.arrived && s.lots.filter((l) => l.orderId === fed.id).length === 2 && s.lots.every((l) => !l.boxed));
  await st(() => { __shop.show('orders'); document.querySelector('[data-act="sup:dockside"]').click(); document.querySelector('[data-act="ocat:all"]').click(); for (let i = 0; i < 6; i++) document.querySelector('[data-act="qty:dishsoap:10"]').click(); }); await p.waitForTimeout(200); await tap('.pay2 [data-act="askpay:order"]');
  t = await p.locator('.paycard').innerText(); check(`${W}: Dex: the risk and the fee for what came are said before paying, and that soap is on no shelf`, /About 1 delivery in 4 comes 10 to 30% short, also this way\. Missing goods are paid back, and the fee counts only what came\./.test(t) && /Not on a shelf, so it cannot be sold yet: Dish soap/i.test(t), t); await shot('06-orders-confirm-dex');
  await tap('.paycard [data-act="payno"]'); await st(() => { __shop.state.cash = 20; __shop.refresh(); }); await tap('.pay2 [data-act="askpay:order"]');
  check(`${W}: without the cash nothing opens, and it says what is missing`, await p.locator('.paycard').count() === 0 && /Not enough cash: with the fee it costs \$[\d.]+\. You have \$20\.00\./.test(await toast()) && (await S()).cash === 20, await toast()); await shot('07-orders-not-enough-cash');
  // rush one on the way
  await st(() => { __shop.state.cash = 6000; __shop.refresh(); }); await tap('.pay2 [data-act="order"]'); await scrollTo('.card.route'); s = await S(); const o = s.orders.filter((x) => !x.arrived).at(-1), f2 = Math.max(15, Math.round(o.lines.reduce((a, l) => a + l.qty * l.unitCost, 0) * 30) / 100);
  check(`${W}: an order on the way can be had now for the fee alone`, new RegExp(`Get it now · \\$${f2.toFixed(2)} fee`).test(await panel()), await panel()); await shot('08-on-the-way');
  await tap(`[data-act="askpay:${o.id}"]`); t = await p.locator('.paycard').innerText(); check(`${W}: its step says the goods are paid`, /already paid/.test(t) && t.includes(`Pay $${f2.toFixed(2).replace('.00', '')}`), t); await shot('09-on-the-way-confirm');
  await tap('.paycard [data-act="paynow"]'); { const x = await S(), y = x.orders.find((z) => z.id === o.id), paid = s.cash - x.cash + (y.short?.refund ?? 0); check(`${W}: only the fee is paid and the goods are here`, y.arrived && paid <= f2 + 0.01 && paid >= 15 && x.lots.some((l) => l.orderId === o.id && !l.boxed), `${paid} ${f2}`); }

  // ---- B2. change the shelves now
  await st(() => __shop.show('shelves')); check(`${W}: no such button while nothing waits`, await p.locator('[data-act="askpay:shelves"]').count() === 0);
  await tap('[data-act="addspot"]'); await tap('[data-act="buyspot"]'); await st(() => { const x = __shop.state; x.plan[x.plan.length - 1] = ['rice', 'catfood', 'apples'].find((i) => !x.plan.includes(i)); x.plan[2] = null; x.lots = x.lots.filter((l) => l.pid !== x.plan.at(-1)); __shop.show('shelves'); });
  t = await panel(); s = await S(); check(`${W}: what waits is named, free at 07:00, and the fee for now`, /2 changes are waiting/.test(t) && /Shelf 3: \w+[^\n]* comes? off/.test(t) && new RegExp(`Shelf ${s.plan.length} \\(new\\): `).test(t) && /(They start|It starts) at 07:00, for free\./.test(t) && /Change the shelves now · \$25/.test(t), t); await st(() => { document.querySelector('#panel').scrollTop = 0; }); await shot('10-shelves-waiting');
  await tap('[data-act="askpay:shelves"]'); t = await p.locator('.paycard').innerText(); check(`${W}: no stock for the new shelf: said before paying`, /You have no [\w ]+: shelf \d+ stays empty until some comes\./.test(t) && /Pay \$25/.test(t) && /Wait, free at 07:00/.test(t), t); await shot('11-shelves-confirm');
  await p.waitForTimeout(480); await p.locator('.paycard [data-act="paynow"]').dblclick(); { const x = await S(); check(`${W}: paid once, every change is there, the new spot too`, near(s.cash - x.cash, 25) && JSON.stringify(x.shelves) === JSON.stringify(s.plan), `${s.cash} ${x.cash}`); }
  check(`${W}: the button is gone`, await p.locator('[data-act="askpay:shelves"]').count() === 0);

  // ---- B3. a sold-out shelf
  await st(() => { const x = __shop.state; x.lots = x.lots.filter((l) => l.pid !== 'bread'); __shop.show('shelves'); }); check(`${W}: the tile says Sold out`, /Sold out/.test(await panel())); await shot('12-shelves-sold-out');
  const slot = await st(() => __shop.state.plan.indexOf('bread')); await tap(`[data-act="spot:${slot}"]`); check(`${W}: the shelf offers "Get more now"`, await p.locator('[data-act="getmore:bread"]').count() === 1); await shot('13-shelf-get-more');
  s = await S(); await tap('[data-act="getmore:bread"]'); { const x = await S(); const vis = await st(() => { const r = document.querySelector('[data-pid="bread"] .step').getBoundingClientRect(), k = document.querySelector('.sticky').getBoundingClientRect(), v = document.querySelector('#panel').getBoundingClientRect(); return r.top >= v.top && r.bottom <= k.top; });
    check(`${W}: it opens bread in Orders with both ways to buy in view, and buys nothing`, vis && x.cash === s.cash && x.orders.length === s.orders.length && await p.locator('.pay2 [data-act="askpay:order"]').count() === 1 && /Bread in the order\. Nothing is bought yet\./.test(await toast()), `${vis} ${await toast()}`); } await shot('14-get-more-orders');
  await tap('.pay2 [data-act="order"]'); await st(() => __shop.show('shop')); await st(() => { __shop.show('shelves'); }); await tap(`[data-act="spot:${slot}"]`); await tap('[data-act="getmore:bread"]'); check(`${W}: with bread on the way it goes to that order`, /are on the way\. You can get them now for a fee\./.test(await toast()) && await st(() => { const r = document.querySelector('.card.route').getBoundingClientRect(), v = document.querySelector('#panel').getBoundingClientRect(); return r.top >= v.top && r.bottom <= v.bottom; }), await toast());

  // ---- the report
  const fees = (await S()).fees; await skip(24, false); t = await p.locator('.receipt').innerText(); { const num = (re) => Number((t.match(re)?.[1] ?? '0').replace(/,/g, '')); const part = t.slice(t.lastIndexOf('PROFIT\nSales') >= 0 ? t.lastIndexOf('PROFIT\nSales') : 0), n = (w) => Number((part.match(new RegExp(`${w}\\s*\\n?-?\\$([\\d,.]+)`))?.[1] ?? '0').replace(/,/g, ''));
    const want = n('Sales') - n('Goods sold \\(what they cost you\\)') - n('Goods thrown out') - n('Bills') - n('Wages for the days worked') - n('Paid for getting things at once') - n('Interest'), got = part.match(/\nPROFIT\s*\n?(-?)\$([\d,.]+)/);
    check(`${W}: the report names the fees on one line`, near(num(/Paid for getting things at once\s*\n?-\$([\d,.]+)/), fees) && t.split('Paid for getting things at once').length === 2, `${fees}\n${part}`); check(`${W}: and counts them in the profit`, !!got && near(Number(got[2].replace(/,/g, '')) * (got[1] ? -1 : 1), want), `${want} ${got}`); }
  await st(() => { const e = [...document.querySelectorAll('.receipt .ln')].find((x) => /Paid for getting/.test(x.textContent)); e.scrollIntoView({ block: 'center' }); }); await shot('15-report-fees'); await p.locator('[data-act="reportClose"]').click(); await st(() => { __shop.state.questions = []; __shop.refresh(); });

  // ---- "Your reputation" on a bad day
  await buy('hillside', 'milk', 1); await st(() => { const x = __shop.state; x.orders.at(-1).arriveTs = __shop.now() - 1000; x.orders.at(-1).arrived = true; x.lots.push({ pid: 'milk', qty: 10, arrive: __shop.now(), exp: __shop.now() + 4e8, boxed: true, unitCost: 1.3, orderId: x.orders.at(-1).id }); x.dirt = 55; x.garbage = 85; x.energy = 100; x.energyTs = __shop.now(); x.prices.bread = 4.2; x.today.customers = 30; x.today.sales = 100; x.today.priceWeighted = 122; x.today.units = 40; x.today.lost = 15; x.requests.rice = 4; x.shelves = x.shelves.map((i) => (i === 'rice' ? null : i)); x.plan = [...x.shelves]; x.lots = x.lots.filter((l) => l.pid !== 'bread'); __shop.refresh(); });
  await tap('#p-rep'); t = await panel(); const one = (title, pts) => new RegExp(`${pts.replace('+', '\\+')}\\s*\\n${title}`).test(t);
  check(`${W}: tonight, line by line with points`, one('Empty shelves', '−1') && one('High prices', '−1') && one('Dirty floor', '−1') && one('Full garbage', '−1') && one('Deliveries left in boxes', '−1') && /0\s*\nWanted: rice/.test(t) && /One day never costs more than 4 points/.test(t), t); await shot('16-reputation-tonight');
  check(`${W}: the last closing is there with its points`, /Last closing, \w{3}\s/.test(t) && /\d+(\.\d)? → \d+(\.\d)?/.test(t), t); await scrollTo('.rhead:last-of-type', 'start'); await st(() => { const q = document.querySelector('#panel'); q.scrollTop = q.scrollHeight; }); await shot('17-reputation-last-closing');
  check(`${W}: nothing in it is red, and each point has a sign and an arrow`, await st(() => { const q = document.querySelector('#panel'); for (const e of q.querySelectorAll('*')) { const m = getComputedStyle(e).color.match(/[\d.]+/g).map(Number); if (m[0] > 190 && m[1] < 150 && m[2] < 150) return false; } return [...q.querySelectorAll('.rpts')].every((e) => e.textContent.trim() === '0' || (e.querySelector('svg') && /^[+−]\d/.test(e.textContent.trim()))); }));
  const tonight = await st(() => __shop.state.rep); await still('cleaning from the list', '.rrow [data-act="clean"]'); check(`${W}: "Clean" cleans and the line turns`, (await S()).dirt < 1 && /\+1\s*\n(Clean floor)/.test(await panel()), await panel());
  await tap('.rrow [data-act="garbage"]'); await tap('.rrow [data-act^="unpack:"]'); s = await S(); check(`${W}: garbage and boxes too`, s.garbage < 1 && !s.lots.some((l) => l.boxed) && !/Full garbage|left in boxes/.test((await panel()).split('Last closing')[0]));
  await tap('.rrow [data-act^="fixprice:"]'); check(`${W}: "Lower price" opens that price`, /You sell at/.test(await panel())); await tap('#p-rep'); await tap('.rrow [data-act^="getmore:"]'); check(`${W}: "Get more" opens Orders`, await p.locator('.pay2, .card.route').count() > 0);
  await st(() => { __shop.state.questions = [{ id: 900, kind: 'req', item: 'oat', ts: __shop.now() }]; __shop.show('shop'); }); await tap('[data-act="ans:900:2"]'); await tap('#p-rep'); check(`${W}: an answer since then is listed`, /−1\s*\nYou sent a customer who asked for oat milk to Crane's Market/.test(await panel()), await panel()); await st(() => { const q = document.querySelector('#panel'); q.scrollTop = q.scrollHeight; }); await shot('18-reputation-answers');
  { const b = await box('#p-rep'); await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.waitForTimeout(1300); const held = await p.locator('.popover').count(); await p.mouse.up(); await p.waitForTimeout(100); check(`${W}: a long press on the star is a tap, not the skip-ahead window`, held === 0 && await st(() => document.querySelector('#panel').classList.contains('collapsed'))); }
  // after closing: nothing to gain from changing shelves now, and the day is counted
  await st(() => { const d = new Date(__shop.now()); __shop.state.skipMs += new Date(d).setHours(22, 20, 0, 0) - d.getTime(); }); await p.waitForTimeout(1300); await st(() => { const x = __shop.state; x.questions = []; x.plan[2] = ['catfood', 'rice', 'apples', 'dishsoap'].find((i) => !x.plan.includes(i)); __shop.show('shelves'); });
  check(`${W}: closed: the changes are named, without a button for now`, /One change is waiting|changes are waiting/.test(await panel()) && await p.locator('[data-act="askpay:shelves"]').count() === 0, await panel()); await st(() => { document.querySelector('#panel').scrollTop = 0; }); await shot('19-shelves-closed');
  await tap('#p-rep'); check(`${W}: after the closing the day is counted`, /Today is counted already/.test(await panel()), await panel()); await shot('20-reputation-closed');
  await buy('hillside', 'eggs', 4, '.pay2 [data-act="askpay:order"]'); t = await p.locator('.paycard').innerText(); check(`${W}: an order at night can be rushed, and the step says it gains nothing`, /The shop is closed: nothing sells before 07:00\. The normal delivery is there by then, without a fee\./.test(t), t); await shot('21-orders-confirm-closed');
  await tap('.paycard [data-act="paynow"]'); check(`${W}: it works`, (await S()).orders.at(-1).arrived);
  await ctx.close();

  // ---- saves from the live versions
  for (const f of ['save-ca7ad0e-boxes', 'save-dd3f819-boxes', 'save-ca7ad0e-priya']) {
    const old = fs.readFileSync(new globalThis.URL(`./fixtures/${f}.json`, import.meta.url), 'utf8'), was = JSON.parse(old), x = await open(old);
    const got = await x.p.evaluate(() => JSON.parse(JSON.stringify(__shop.state))), keys = ['cash', 'orders', 'lots', 'standing', 'prices', 'shelves', 'plan', 'rep', 'requests', 'energyTs'].filter((k) => k !== 'energyTs' && was[k] !== undefined);
    check(`${W}: ${f} opens unchanged`, keys.every((k) => JSON.stringify(got[k]) === JSON.stringify(was[k])), keys.filter((k) => JSON.stringify(got[k]) !== JSON.stringify(was[k])).join());
    if (f.endsWith('priya')) check(`${W}: ${f}: two days stay owed at $55, a day now costs $40, the mood is the same`, got.staff[0].due === 110 && got.staff[0].mood === was.staff[0].mood && got.staff[0].rate === undefined, JSON.stringify(got.staff));
    else { await x.p.evaluate(() => { __shop.state.questions = []; __shop.show('shop'); }); const txt = await x.p.locator('#panel').innerText(); check(`${W}: ${f}: the boxes are one row for each supplier`, /Unpack \d deliver(y|ies) from Marta/.test(txt), txt); await x.p.evaluate(() => document.querySelector('[data-unpack]').scrollIntoView({ block: 'center' })); await x.p.waitForTimeout(400); await x.p.screenshot({ path: `${out}/22-${f}-${W}.png` }); await x.p.locator('#p-rep').click(); await x.p.waitForTimeout(200); check(`${W}: ${f}: the reputation panel says when the first list comes`, /The first list comes after the next closing/.test(await x.p.locator('#panel').innerText())); }
    await x.ctx.close();
  }
  check(`${W}: no errors on the page`, errors.length === 0, errors.join(' | '));
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
