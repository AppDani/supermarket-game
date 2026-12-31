// The panel does not blink: its entrance plays when a panel, a tab or another view opens, and never on a tap that only changes something in it.
// Also: nothing can be read through the bar at the bottom, the chips on the order cards take one line, one name for repeat orders, and the grammar.
// Shots of the changed screens at 390x844 and 360x800.
//   node e2e/v22.mjs [outdir] [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] ?? '../playable-test-shots-v22'; fs.mkdirSync(out, { recursive: true });
const URL = process.argv[3] ?? 'http://localhost:5199/supermarket-game/';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const browser = await chromium.launch();
for (const [W, H] of [[390, 844], [360, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jerusalem' });
  const p = await ctx.newPage(); const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', (e) => errors.push(e.message));
  // Only the date is set; time and frames run for real (the animation would too, whatever a mocked clock says).
  await p.addInitScript(() => {
    const off = new Date('2027-01-04T10:00:00+02:00').getTime() - Date.now(), D = Date;
    window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + off); } static now() { return D.now() + off; } };
    let k = 7; Math.random = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
  });
  const set = (fn, arg) => p.evaluate(fn, arg);
  const tap = async (sel) => { await p.waitForTimeout(480); await p.locator(sel).first().click(); await p.waitForTimeout(480); }; // (after 450 ms a second tap counts again)
  const text = () => p.locator('#panel').innerText();
  const shot = async (name) => { await p.waitForTimeout(450); await p.screenshot({ path: `${out}/${name}-${W}.png` }); };
  const scroll = (sel, block = 'start') => set(([s, b]) => document.querySelector(s)?.scrollIntoView({ block: b }), [sel, block]);
  /** Tap (or run) something and look at the content of the panel on every frame for 400 ms from the redraw on. */
  const frames = (sel, on = '#panel') => set(([sel, on]) => new Promise((done) => {
    const box = document.querySelector(on), top0 = box.scrollTop, seen = []; let t0 = 0;
    const look = () => { for (const el of on === '#panel' ? box.children : [box.querySelector('.popover')]) seen.at(-1).o = Math.min(seen.at(-1).o, Number(getComputedStyle(el).opacity)); };
    const frame = (t) => { seen.push({ t: t - t0, o: 1 }); look(); if (t - t0 < 400) requestAnimationFrame(frame); else done({ n: seen.length, min: Math.min(...seen.map((x) => x.o)), top0, top: box.scrollTop }); };
    requestAnimationFrame((t) => { t0 = t; if (sel) document.querySelector(sel).click(); else __shop.refresh(); seen.push({ t: 0, o: 1 }); look(); requestAnimationFrame(frame); });
  }), [sel, on]);
  const still = async (name, sel) => { await p.waitForTimeout(480); const r = await frames(sel); check(`${W}: no blink: ${name}`, r.min === 1 && r.n > 10, JSON.stringify(r)); return r; };
  const plays = async (name, sel) => { await p.waitForTimeout(480); const r = await frames(sel); check(`${W}: the entrance plays: ${name}`, r.min < 0.9, JSON.stringify(r)); return r; };

  await p.goto(URL); await tap('[data-act="open"]');
  await set(() => { const s = __shop.state; s.cash = 5000; s.questions = []; s.nextQ = 1e15; __shop.refresh(); });
  // ---- 1. the entrance
  await plays('opening the Orders tab', '#tabs [data-act="tab:orders"]');
  await scroll('.ogrid'); const one = await still('+10 in Orders', '[data-act="qty:bread:10"]');
  check(`${W}: +10 keeps the scroll position`, one.top0 > 50 && one.top === one.top0, JSON.stringify(one));
  await still('a second +10', '[data-act="qty:bread:10"]'); await still('−10', '[data-act="qty:bread:-10"]');
  await still('a filter', '[data-act="ocat:dairy"]'); await tap('[data-act="ocat:all"]');
  await still('the regular refresh', null);
  await scroll('.ogrid'); const sup = await plays('another supplier', '[data-act="sup:dockside"]');
  check(`${W}: another supplier keeps the scroll position`, sup.top0 > 50 && sup.top === sup.top0, JSON.stringify(sup));
  await shot('02-products-dex');
  for (let i = 0; i < 8; i++) await p.locator('[data-act="qty:coffee:10"]').click();
  await plays('talk to Dex', '[data-act="haggle"]'); await still('an answer in the talk', '[data-act="ask:12"]');
  await set(() => { __shop.state.ties.dockside.deal = { ...__shop.state.ties.dockside.deal, ask: 12, pct: 11, answer: 'counter', open: true, line: '12%? I have a boat to feed. 11%.' }; __shop.refresh(); });
  await shot('05-dex-counter'); const counter = await text();
  await still('taking the offer', '[data-act="deal:take"]'); await shot('06-dex-deal'); const settled = await text();
  await plays('back to the order', '[data-act="hagback"]');
  // a tap in the middle of the entrance ends it, it does not start it again
  await tap('#tabs [data-act="tab:shop"]'); await p.waitForTimeout(480); await set(() => document.querySelector('#tabs [data-act="tab:orders"]').click()); await p.waitForTimeout(80);
  const mid = await frames('[data-act="qty:bread:10"]'); check(`${W}: no blink: +10 while the panel is still coming in`, mid.min === 1, JSON.stringify(mid)); await tap('[data-act="qty:bread:-10"]');
  await plays('the repeat order editor', '[data-act="soedit:milk"]'); await still('its amount', '[data-act="soq:5"]'); await still('its days', '[data-act="sod:6"]'); await still('its supplier', '[data-act^="sosup:greenway"]');
  await tap('[data-act="sosup:dockside"]'); const editor = await text(); await tap('[data-act="sosave"]');
  await plays('Shelves', '#tabs [data-act="tab:shelves"]'); await plays('a shelf', '[data-act="spot:0"]');
  const pid = await set(() => __shop.state.plan[0]);
  await still('a price step', `[data-act="price:${pid}:0.1"]`); await still('a price step down', `[data-act="price:${pid}:-0.1"]`); await still('a filter on the shelf', '[data-act="scat:dairy"]');
  await plays('back to the shelves', '[data-act="spotback"]');
  // the skip-ahead window had the same fault
  { await p.waitForTimeout(480); const b = await set(() => { const r = document.querySelector('#p-clock').getBoundingClientRect(); return { x: r.x, y: r.y }; }); /* (in one step: the pill is redrawn all the time) */ await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(480);
    const r = await frames('[data-act="jd:1"]', '#pop'); check(`${W}: no blink: a step in the skip-ahead window`, r.min === 1 && r.n > 10, JSON.stringify(r)); await set(() => document.querySelector('.popover [data-act="skipClose"]').click()); }

  // ---- 2. the bar at the bottom: solid, so what is under it changes no pixel of it, down to the tabs (at the very sides only down to the round corners)
  const solid = async (name) => {
    const tabs = await p.locator('#tabs').boundingBox();
    await p.waitForTimeout(500);
    const at = async (y) => { await set((y) => { document.querySelector('#panel').scrollTop = y; }, y); await p.waitForTimeout(80); const r = await set(() => { const b = document.querySelector('#panel .sticky').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }); return { r, png: Buffer.concat([await p.screenshot({ clip: { x: r.x + 2, y: r.y + 1, width: r.width - 4, height: r.height - 30 } }), await p.screenshot({ clip: { x: r.x + 26, y: r.y + 1, width: r.width - 52, height: tabs.y - r.y - 2 } })]) }; };
    const max = await set(() => { const e = document.querySelector('#panel'); return e.scrollHeight - e.clientHeight; });
    const base = await at(0), bad = []; for (const y of [37, 61, 90, 123, 171, 220]) if (y < max - 14) { const s = await at(y); if (s.r.y !== base.r.y || !s.png.equals(base.png)) bad.push(y); }
    const css = await set(() => { const c = getComputedStyle(document.querySelector('#panel .sticky')); return `${c.backgroundColor} ${c.backgroundImage} ${c.opacity}`; });
    check(`${W}: nothing shows through the bar: ${name}`, max > 60 && !bad.length && /^rgb\(\d+, \d+, \d+\) none 1$/.test(css), `${css}, differs at ${bad}, room ${max}`);
  };
  await solid('Shelves, Done'); await set(() => { document.querySelector('#panel').scrollTop = 40; }); await shot('08-shelves-done');
  await tap('#tabs [data-act="tab:orders"]'); await tap('[data-act="sup:dockside"]'); await solid('Orders, after a deal'); const bar = await p.locator('.sticky').innerText();
  await set(() => { document.querySelector('#panel').scrollTop = 60; }); await shot('03-orders-bar-after-deal');

  // ---- 3. the cards
  for (const id of ['hillside', 'dockside', 'greenway']) {
    await tap(`[data-act="sup:${id}"]`);
    const c = await set(() => { const cards = [...document.querySelectorAll('.ocard')], wide = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect().width; }, lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().height / 16); };
      const chips = cards.flatMap((x) => [...x.querySelectorAll('.chip2, .rep')].map((e) => ({ t: e.textContent.trim(), lines: lines(e), px: parseFloat(getComputedStyle(e).fontSize), out: wide(e) > e.clientWidth - 8 || e.getBoundingClientRect().right > x.getBoundingClientRect().right - 8 })));
      return { bad: chips.filter((x) => x.lines > 1 || x.out || x.px < 13), n: chips.length, when: cards.every((x) => /^(Today|Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d:\d\d$/.test(x.querySelector('.when').textContent.trim()) && /^Arrives /.test(x.querySelector('.when').getAttribute('aria-label')) && x.querySelector('.when svg')), tall: Math.max(...cards.map((x) => Math.round(x.getBoundingClientRect().height))) }; });
    check(`${W}: ${id}: every chip on the cards takes one line, 13 px or more; the arrival is short, with the clock and a full label`, c.n > 20 && !c.bad.length && c.when, JSON.stringify(c)); console.log(`      ${W} ${id}: tallest card ${c.tall} px`);
  }
  await tap('[data-act="sup:greenway"]'); await scroll('.ogrid'); await shot('02-products-noor'); await tap('[data-act="sup:hillside"]'); await scroll('.ogrid'); await shot('02-products-marta');
  await tap('[data-act="sup:dockside"]'); await set(() => { document.querySelector('#panel').scrollTop = 0; }); await shot('01-orders-dex');

  // ---- 4 and 5. words
  const orders = await text(); await scroll('.card.srow', 'center'); await shot('07-repeat-orders');
  check(`${W}: "Repeat orders" is the only name`, /Repeat orders\n/.test(orders) && /Repeat orders cost about/.test(orders) && !/standing/i.test(orders + editor + counter), orders.slice(0, 600));
  check(`${W}: "2 deliveries in 5 come short" in the talk and in the bar, "1 delivery in 4 comes" on the card and in the editor`,
    /2 deliveries in 5 come short instead of 1 in 4/.test(counter) && /2 deliveries in 5 come short/.test(settled) && /2 deliveries in 5 come short/.test(bar) && /1 delivery in 4 comes 10 to 30% short/.test(orders) && /1 delivery in 4 comes 10 to 30% short/.test(editor) && !/deliveries in 5 comes|delivery in \d come /.test(orders + editor + counter + settled + bar), `${bar} | ${counter}`);
  check(`${W}: no console errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
