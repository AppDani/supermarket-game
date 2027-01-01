// "Where are my goods": the players' story (three products without a shelf and one with, three days away, unpack from the Stock tab, put one on a shelf,
// sell it the next day), every new text and button, and saves from the live versions. 390x844 and 360x800. Needs the preview server.   node e2e/v24.mjs [outdir] [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] ?? '../playable-test-shots-v24'; fs.mkdirSync(out, { recursive: true });
const URL = process.argv[3] ?? 'http://localhost:5199/supermarket-game/';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const browser = await chromium.launch();
for (const [W, H] of [[390, 844], [360, 800]]) {
  const errors = [];
  const open = async (save, zone = 'Asia/Jerusalem', later = 0) => {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: zone }), p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(([save, later]) => {
      const was = save ? JSON.parse(save) : null, off = (was ? was.nextHour - was.skipMs + 10 * 60_000 + later : new Date('2027-01-04T10:00:00+02:00').getTime()) - Date.now(), D = Date;
      if (!sessionStorage.off) { sessionStorage.off = off; if (save) { localStorage.setItem('supermarket-game:save:v1', save); localStorage.setItem('supermarket-game:save:v1:rev', '1'); } }
      const o = Number(sessionStorage.off);
      window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + o); } static now() { return D.now() + o; } };
      let k = 7; Math.random = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
    }, [save ?? null, later]);
    await p.goto(URL); await p.waitForTimeout(700); return { ctx, p };
  };
  const { ctx, p } = await open();
  const st = (fn, arg) => p.evaluate(fn, arg), S = () => st(() => JSON.parse(JSON.stringify(__shop.state)));
  const tap = async (sel) => { await p.waitForTimeout(480); await p.locator(sel).first().click(); await p.waitForTimeout(200); };
  const panel = () => p.locator('#panel').innerText(), toast = () => p.locator('#toast').innerText(), card = (pid) => p.locator(`[data-stock="${pid}"]`);
  const layout = (where) => st(() => {
    const bad = [], seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    for (const root of document.querySelectorAll('#panel, #hud, #tabs, .receipt, #toast.show')) {
      if (root.scrollWidth > root.clientWidth + 1 && root.id !== 'hud') bad.push(`${root.id || 'receipt'} is ${root.scrollWidth - root.clientWidth} px too wide`);
      for (const e of [root, ...root.querySelectorAll('*')]) {
        if (!seen(e)) continue; const r = e.getBoundingClientRect(), text = e.textContent.trim().slice(0, 30);
        if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13) bad.push(`small text: ${text}`);
        if (e.tagName === 'BUTTON' && (r.height < 47.5 || r.width < 47.5)) bad.push(`small button ${Math.round(r.width)}x${Math.round(r.height)}: ${text}`);
        if ((e.tagName === 'BUTTON' || /chip/.test(e.className)) && !e.classList.contains('cc') && !e.closest('.pcard') && e.scrollWidth > e.clientWidth + 1) bad.push(`cut off: ${text}`);
        if (/\bchip2\b/.test(e.className) && !e.closest('.pcard') && r.height > parseFloat(getComputedStyle(e).fontSize) * 1.3 + 14) bad.push(`two lines: ${text}`);
        if (r.right > innerWidth + 1 || r.left < -1) bad.push(`off the screen: ${text}`);
      }
    }
    const t = document.querySelector('#toast.show'); if (t) { const r = t.getBoundingClientRect(); if (r.top < document.querySelector('#hud').getBoundingClientRect().bottom) bad.push(`the message covers the top bar (${Math.round(r.top)})`); if (r.bottom > document.querySelector('#panel').getBoundingClientRect().top) bad.push('the message covers the panel'); }
    return [...new Set(bad)];
  }).then((bad) => check(`${W}: layout ${where}`, !bad.length, bad.join(' | ')));
  const shot = async (n) => { await p.waitForTimeout(420); await layout(n); await p.screenshot({ path: `${out}/${n}-${W}.png` }); };
  const skip = async (h, close = true) => { const c = await p.locator('#p-clock').boundingBox(); await p.mouse.move(c.x + 20, c.y + 20); await p.mouse.down(); await p.waitForTimeout(750); await p.mouse.up(); await tap(`[data-act="skip:${h}"]`); await p.waitForTimeout(250); if (close && await p.locator('[data-act="reportClose"]').count()) await p.locator('[data-act="reportClose"]').click(); };
  const inView = (sel) => st((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(), v = document.querySelector('#panel').getBoundingClientRect(); return r.top >= v.top - 1 && r.bottom <= v.bottom + 1; }, sel);
  const badge = () => st(() => Number(document.querySelector('#tabs [data-act="tab:stock"] .dot')?.textContent ?? 0));

  // ---- day 1: three products without a shelf and one with
  await tap('[data-act="open"]'); await tap('#tabs [data-act="tab:orders"]'); await tap('[data-act="ocat:all"]');
  { const t = await st(() => Object.fromEntries([...document.querySelectorAll('.ocard')].map((e) => [e.dataset.pid, /No shelf yet/.test(e.innerText)]))); check(`${W}: orders: exactly the products without a shelf say "No shelf yet"`, t.cheese && t.rice && t.snacks && !t.coffee && !t.bread && Object.values(t).filter(Boolean).length === 10, JSON.stringify(t)); }
  for (const x of ['cheese', 'rice', 'snacks', 'coffee']) for (let i = 0; i < 2; i++) await p.locator(`[data-act="qty:${x}:10"]`).click();
  await st(() => document.querySelector('[data-pid="cheese"]').scrollIntoView({ block: 'center' })); await shot('01-order-no-shelf');
  let s0 = await S(); await tap('.pay2 [data-act="order"]'); let s = await S();
  check(`${W}: the order is not stopped`, s.orders.length === s0.orders.length + 2 && s.cash < s0.cash);
  check(`${W}: after paying it names the three and offers a shelf`, /^Ordered from Hillside Wholesale for \$[\d.]+\. Rice, Cheese and Snacks have no shelf yet\.\s*Put on a shelf$/.test(await toast()), await toast()); await shot('02-ordered-no-shelf');

  // ---- three days later, without reading it
  await skip(24); await skip(24); await skip(24, false);
  let t = await p.locator('.receipt').innerText();
  check(`${W}: the report says it near the top, before the sales`, /2 deliveries are still in boxes\./.test(t) && /Rice, Cheese and Snacks have no shelf\. They are in stock, but nobody can buy them\./.test(t) && t.indexOf('still in boxes') < t.indexOf('Customers'), t.slice(0, 500));
  check(`${W}: its button is in view without scrolling`, await st(() => { const r = document.querySelector('[data-act="reportStock"]').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })); await shot('03-report');
  await tap('[data-act="reportStock"]'); await st(() => { __shop.state.questions = []; __shop.refresh(); });
  s = await S(); t = await panel(); const order = await st(() => [...document.querySelectorAll('[data-stock]')].map((e) => e.dataset.stock));
  check(`${W}: it goes to Stock, where the four stand at the top`, ['cheese', 'rice', 'snacks', 'coffee'].every((x) => order.indexOf(x) < 4), order.join());
  const needs = await st(() => { const all = [...document.querySelectorAll('#panel > *')], i = all.findIndex((e) => e.matches('h2.sec')); return all.slice(0, i < 0 ? undefined : i).filter((e) => e.matches('.stk')).length; });
  check(`${W}: the number on the tab is the number of products that need something`, await badge() === needs && needs >= 4, `${await badge()} ${needs}`);
  check(`${W}: plain words and both steps`, /In boxes, and no shelf yet/.test(await card('cheese').innerText()) && /Unpack\s*\n?20 energy/.test(await card('cheese').innerText()) && /Put on a shelf/.test(await card('cheese').innerText()) && /in boxes/i.test(await card('coffee').innerText()) && !/Put on a shelf/.test(await card('coffee').innerText()), await card('cheese').innerText()); await shot('04-stock-boxes');

  // ---- unpack from the Stock tab
  const e0 = await st(() => { __shop.state.energy = 100; __shop.state.energyTs = __shop.now(); __shop.refresh(); return 100; });
  await p.waitForTimeout(480); await card('cheese').locator('[data-act^="unpack:"]').dblclick(); await p.waitForTimeout(200); s = await S();
  check(`${W}: it is the same unpacking: the whole supplier, 20 energy for two, and a double tap does nothing more`, !s.lots.some((l) => l.boxed) && Math.abs(e0 - s.energy - 20) < 0.5 && s.plan.filter((x) => !x).length === 2, `${s.energy} ${s.plan}`);
  check(`${W}: the message tells the truth`, /^Unpacked 2 deliveries\. Coffee is on sale\. Cheese, Rice and Snacks have no shelf yet\.\s*Put on a shelf$/.test((await toast()).replace('Rice, Cheese and Snacks', 'Cheese, Rice and Snacks')), await toast()); await shot('05-unpacked');

  // ---- one tap on an empty spot
  await p.waitForTimeout(480); await card('cheese').locator('[data-act="shelf:cheese"]').dblclick(); await p.waitForTimeout(200); s = await S();
  check(`${W}: one tap (or a double one) puts cheese on the first empty spot and nothing else`, s.plan[8] === 'cheese' && s.plan[9] === null && s.shelves[8] === null, `${s.plan}`);
  check(`${W}: it says when it starts`, /^Cheese goes on shelf 9 tomorrow at 07:00\.$/.test(await toast()), await toast());
  check(`${W}: cheese says so too, with the fee as an option`, /Starts tomorrow 07:00/.test(await card('cheese').innerText()) && /Change the shelves now · \$25/.test(await card('cheese').innerText()), await card('cheese').innerText());
  await card('cheese').scrollIntoViewIfNeeded(); await shot('06-starts-tomorrow');
  await tap('[data-stock="cheese"] [data-act="askpay:shelves"]'); check(`${W}: the step before the fee opens here, in view`, await inView('.paycard') && /Shelf 9: Cheese/.test(await p.locator('.paycard').innerText()) && /Pay \$25/.test(await p.locator('.paycard').innerText())); await shot('07-fee-step');
  const cash = (await S()).cash; await tap('.paycard [data-act="payno"]'); check(`${W}: waiting costs nothing`, (await S()).cash === cash && await p.locator('.paycard').count() === 0);
  // the hint for the rest
  await st(() => { __shop.state.questions = []; __shop.show('shop'); }); check(`${W}: "Do this now" points at goods without a shelf while a spot is empty`, /Do this now\s*\n(Rice and Snacks|Snacks and Rice) have no shelf yet, so nobody can buy them\. One shelf spot is empty\.\s*\nPut on a shelf/i.test(await panel()), await panel()); await shot('08-do-this-now');
  await tap('.hint + [data-act^="shelf:"]'); s = await S(); check(`${W}: its button fills the spot and says what is left`, ['rice', 'snacks'].includes(s.plan[9]) && /No empty spot for (Rice|Snacks)\.\s*Choose a spot$/.test(await toast()), await toast()); await shot('09-one-left');
  // no empty spot: nothing comes off by itself
  const plan = s.plan.join(), rest = s.plan[9] === 'rice' ? 'snacks' : 'rice', Rest = rest === 'rice' ? 'Rice' : 'Snacks'; await tap('#toast [data-act^="shelf:"]');
  check(`${W}: without an empty spot the shelves open to choose`, new RegExp(`A shelf for ${Rest}`).test(await panel()) && /All spots are full\. Tap the one (it|they) should take\./.test(await panel()) && (await S()).plan.join() === plan, await panel()); await shot('10-choose-a-spot');
  await tap('.sticky [data-act="placeno"]'); check(`${W}: "Not now" changes nothing`, (await S()).plan.join() === plan && /Your shelves/.test(await panel()));
  await st(() => __shop.show('stock')); await tap(`[data-stock="${rest}"] [data-act="shelf:${rest}"]`); await tap('[data-act="swap:4"]'); s = await S();
  check(`${W}: the tapped spot changes, and only that one`, s.plan[4] === rest && s.plan.filter((x, i) => x !== plan.split(',')[i]).length === 1 && new RegExp(`^${Rest} go(es)? on shelf 5 tomorrow at 07:00, instead of Water\\.$`).test(await toast()), await toast()); await shot('11-swapped');

  // ---- the next day it sells
  const had = s.lots.filter((l) => l.pid === 'cheese').reduce((a, l) => a + l.qty, 0); await skip(24); await st(() => { __shop.state.questions = []; __shop.show('stock'); }); s = await S(); const left = s.lots.filter((l) => l.pid === 'cheese').reduce((a, l) => a + l.qty, 0);
  check(`${W}: the next day cheese has sold`, had === 20 && left < 20 && s.shelves[8] === 'cheese', `${had} ${left}`); if (left) { check(`${W}: and says "On sale now"`, /On sale now/.test(await card('cheese').innerText()), await card('cheese').innerText()); await card('cheese').scrollIntoViewIfNeeded(); } await shot('12-on-sale');
  // too tired, and boxes from two suppliers
  await st(() => { const x = __shop.state; x.energy = 5; x.energyTs = __shop.now(); x.lots.push({ pid: 'tomatoes', qty: 10, arrive: __shop.now(), exp: __shop.now() + 4e8, boxed: true, unitCost: 1, orderId: 901 }, { pid: 'tomatoes', qty: 10, arrive: __shop.now(), exp: __shop.now() + 4e8, boxed: true, unitCost: 1, orderId: 902, supplier: 'dockside' }); __shop.show('stock'); });
  t = await card('tomatoes').innerText(); check(`${W}: two suppliers have a button each; without energy it says how long`, /Unpack Marta's/.test(t) && /Unpack Dex's/.test(t) && /Unpacking needs 10 energy, \d+ min to go\./.test(t) && /Nobody can buy them without a shelf\./.test(t), t); await shot('13-too-tired');
  // small wording
  await st(() => { const x = __shop.state; x.plan = [...x.shelves]; x.plan[0] = 'tomatoes'; __shop.show('shelves'); }); check(`${W}: one change: "It starts"`, /One change is waiting/.test(await panel()) && /It starts at 07:00, for free\./.test(await panel()), await panel());
  await tap('[data-act="spot:1"]'); await tap('[data-act="scat:all"]'); await tap('[data-act="place:1:apples"]'); check(`${W}: "Apples go on shelf 2"`, /^Apples go on shelf 2 from 07:00\.$/.test(await toast()), await toast());
  await st(() => { __shop.state.today.customers = 30; }); await tap('#p-rep'); check(`${W}: the reputation panel explains 22:00`, /The day is counted at 22:00, an hour after closing/.test(await panel()), await panel()); await shot('14-reputation');
  await ctx.close();

  // ---- saves from the live versions open unchanged
  for (const f of ['save-dd3f819-boxes', 'save-ab78d05-boxes', 'save-ab78d05-priya']) {
    const old = fs.readFileSync(new globalThis.URL(`./fixtures/${f}.json`, import.meta.url), 'utf8'), was = JSON.parse(old), x = await open(old);
    const got = await x.p.evaluate(() => JSON.parse(JSON.stringify(__shop.state))), keys = Object.keys(was).filter((k) => k !== 'energy' && k !== 'energyTs');
    check(`${W}: ${f} opens unchanged, every field`, keys.every((k) => JSON.stringify(got[k]) === JSON.stringify(was[k])), keys.filter((k) => JSON.stringify(got[k]) !== JSON.stringify(was[k])).join());
    await x.p.evaluate(() => { __shop.state.questions = []; __shop.show('stock'); }); await x.p.waitForTimeout(400); const txt = await x.p.locator('#panel').innerText();
    check(`${W}: ${f}: Stock names the state and the step`, f.endsWith('boxes') ? /In boxes|still in boxes/.test(txt) && /Unpack/.test(txt) : /No shelf yet/.test(txt) && /Put on a shelf/.test(txt), txt); await x.p.screenshot({ path: `${out}/20-${f}-${W}.png` }); await x.ctx.close();
  }

  // ---- a player who travels: the save was played in Israel until Thursday 10:00 and is opened again 4 days and 10 hours later
  { const old = fs.readFileSync(new globalThis.URL('./fixtures/save-ab78d05-priya.json', import.meta.url), 'utf8'), was = JSON.parse(old), later = (4 * 24 + 10) * 3600e3;
    for (const zone of ['Asia/Jerusalem', 'America/New_York', 'Asia/Tokyo']) {
      const x = await open(old, zone, later), got = await x.p.evaluate(() => JSON.parse(JSON.stringify(__shop.state))), days = zone === 'Asia/Tokyo' ? 5 : 4; // (there it is Tuesday already, 03:10)
      check(`${W}: opened in ${zone}: ${days} dates more, one rent, no wage day twice or lost`, got.dayNo === was.dayNo + days && got.life.bills - was.life.bills === 875 && got.staff[0].days - was.staff[0].days === 4, `${got.dayNo - was.dayNo} ${got.life.bills - was.life.bills} ${got.staff[0]?.days - was.staff[0].days}`);
      await x.p.evaluate(() => { __shop.state.questions = []; __shop.show('stock'); }); await x.p.waitForTimeout(300); if (zone !== 'Asia/Jerusalem') await x.p.screenshot({ path: `${out}/21-travel-${zone.split('/')[1]}-${W}.png` });
      // the same save goes on in another zone, in the same hour
      const y = await open(JSON.stringify(got), zone === 'America/New_York' ? 'Asia/Tokyo' : 'America/New_York', 26 * 3600e3), then = await y.p.evaluate(() => JSON.parse(JSON.stringify(__shop.state)));
      check(`${W}: and on from ${zone} to the next one: the rent does not come again`, then.life.bills === got.life.bills && then.dayNo - got.dayNo <= 2 && then.staff[0].days - got.staff[0].days <= 2, `${then.life.bills - got.life.bills} ${then.dayNo - got.dayNo} ${then.staff[0].days - got.staff[0].days}`); await y.ctx.close(); await x.ctx.close();
    } }
  check(`${W}: no errors on the page`, errors.length === 0, errors.join(' | '));
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
