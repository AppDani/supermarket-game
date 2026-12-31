// Shots of every screen with the suppliers, bargaining and Crane's Market, at 390x844 and 360x800, and the layout rules on each of them:
// nothing wider than the screen, no text under 13 px, no button lower than 48 px, no text cut off (the names on the shelf tiles were short before).
//   node e2e/v21.mjs [outdir]   (needs `vite preview --port 5199`)
import { chromium } from 'playwright';
import fs from 'node:fs';
const out = process.argv[2] ?? '../playable-test-shots-v21'; fs.mkdirSync(out, { recursive: true });
const URL = 'http://localhost:5199/supermarket-game/';
const b = await chromium.launch(); const bad = [];
for (const [w, h] of [[390, 844], [360, 800]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jerusalem' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => bad.push('page error: ' + e.message));
  await p.clock.install({ time: new Date('2027-01-04T10:00:00+02:00') });
  await p.addInitScript(() => { let k = 7; Math.random = () => { k = (k * 16807) % 2147483647; return k / 2147483647; }; });
  await p.goto(URL); await p.waitForSelector('[data-act="open"]');
  const tap = async (sel) => { await p.clock.runFor(600); await p.locator(sel).first().click(); await p.clock.runFor(120); };
  const check = (name) => p.evaluate((name) => {
    const res = [], panel = document.querySelector('.receipt') ?? document.querySelector('#panel'), W = innerWidth;
    if (panel.scrollWidth > panel.clientWidth + 1) res.push(`${name}: wider than the panel`);
    for (const el of panel.querySelectorAll('*')) {
      const r = el.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > W + 1 || r.left < -1) res.push(`${name}: sticks out: ${el.className} ${el.textContent.slice(0, 30)}`);
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && parseFloat(getComputedStyle(el).fontSize) < 13) res.push(`${name}: small text: ${el.textContent.slice(0, 30)}`);
      if (own && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'hidden' && !el.closest('.spot')) res.push(`${name}: cut off: ${el.textContent.slice(0, 40)}`);
      if (el.tagName === 'BUTTON' && r.height < 47.5 && !el.classList.contains('cc')) res.push(`${name}: low button ${Math.round(r.height)}: ${el.textContent.slice(0, 30)}`);
    }
    return res;
  }, name);
  const shot = async (name) => { await p.clock.runFor(700); await p.waitForTimeout(450); bad.push(...(await check(`${w} ${name}`))); await p.screenshot({ path: `${out}/${name}-${w}.png` }); };
  const scroll = async (sel, block = 'start') => { await p.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ block: b }), [sel, block]); };
  const set = (fn, arg) => p.evaluate(fn, arg);
  const back = () => tap('[data-act="hagback"]');
  await tap('[data-act="open"]');
  await set(() => { const s = __shop.state; s.cash = 4200; s.questions = []; __shop.refresh(); });
  await tap('[data-act="tab:orders"]');
  await shot('01-orders-marta');
  for (const [id, n] of [['dockside', 'dex'], ['greenway', 'noor']]) { await tap(`[data-act="sup:${id}"]`); await shot(`02-orders-${n}`); await scroll('.ogrid'); await shot(`03-products-${n}`); }
  await tap('[data-act="sup:hillside"]'); await scroll('.ogrid'); await shot('03-products-marta');
  // Bargaining, one card for each answer
  const fill = async (sup, pid, times) => { await tap(`[data-act="sup:${sup}"]`); await tap('[data-act="ocat:all"]'); for (let i = 0; i < times; i++) await p.locator(`[data-act="qty:${pid}:10"]`).click(); };
  await fill('dockside', 'coffee', 1); await shot('04-too-small-to-ask');
  await fill('dockside', 'coffee', 7); await shot('05-can-ask-dex');
  await tap('[data-act="haggle"]'); await shot('06-talk-to-dex');
  const forced = async (sup, deal) => { await set(([sup, d]) => { const s = __shop.state; (s.ties ??= {})[sup] ??= { rel: 50, why: [], orders: 0 }; s.ties[sup].deal = { day: s.dayNo, min: 250, basket: {}, ...d }; __shop.refresh(); }, [sup, deal]); };
  await forced('dockside', { ask: 12, pct: 9, answer: 'counter', open: true, line: '12%? I have a boat to feed. 9%.' }); await shot('07-dex-counter');
  await back(); await shot('08-offer-waiting');
  await forced('dockside', { ask: 12, pct: 12, answer: 'yes', line: '12%! You are robbing me. Shake on it.' }); await tap('[data-act="haggle"]').catch(() => {}); await shot('09-dex-deal-in-the-order');
  await fill('greenway', 'cheese', 6); await tap('[data-act="haggle"]'); await shot('10-talk-to-noor');
  await tap('[data-act="ask:12"]'); await shot('11-noor-says-no'); await back(); await scroll('.supc'); await shot('12-noor-annoyed');
  await fill('hillside', 'toilet', 14); await tap('[data-act="haggle"]'); await shot('13-talk-to-marta'); await tap('[data-act="ask:8"]'); await shot('14-marta-answers');
  if (await p.locator('[data-act="deal:take"]').count()) await tap('[data-act="deal:take"]');
  await shot('15-marta-settled'); await back(); await shot('16-better-one-counts'); await tap('[data-act="order"]'); await p.clock.runFor(4000);
  await tap('[data-act="sup:dockside"]'); await tap('[data-act="order"]'); await p.clock.runFor(4000);
  await scroll('.card.route'); await shot('17-on-the-way');
  // A repeat order with another supplier
  await tap('[data-act="sup:greenway"]'); await tap('[data-act="ocat:all"]'); await tap('[data-act="soedit:milk"]'); await shot('18-repeat-order'); await tap('[data-act="sosup:dockside"]'); await shot('19-repeat-order-dex'); await tap('[data-act="sosup:greenway"]'); await tap('[data-act="sosave"]'); await p.clock.runFor(4000);
  await scroll('.card.srow', 'center'); await shot('20-repeat-orders');
  // Crane
  await tap('[data-act="tab:shelves"]'); await shot('21-shelves'); await tap('[data-act="crane"]'); await shot('22-crane-today'); await scroll('.crest', 'end'); await shot('23-crane-rest');
  await tap('[data-act^="crprice:"]'); await shot('24-price-editor');
  // Away until the deliveries are in; one of them short
  await set(() => { for (const o of __shop.state.orders) if (o.shortRisk) o.shortRisk = 1; for (const id of ['milk', 'bread']) __shop.state.prices[id] = Math.round(__shop.state.prices[id] * 12) / 10; });
  await p.clock.runFor(700); await p.locator('#p-clock').hover(); await p.mouse.down(); await p.clock.runFor(700); await p.mouse.up(); await tap('[data-act="skip:24"]'); await p.clock.runFor(300); await tap('[data-act="reportClose"]');
  await p.locator('#p-clock').hover(); await p.mouse.down(); await p.clock.runFor(700); await p.mouse.up(); await tap('[data-act="skip:168"]'); await p.clock.runFor(300); await shot('25-report');
  await p.evaluate(() => { const r = document.querySelector('.receipt'), x = [...r.querySelectorAll('div')].find((d) => d.textContent === 'SUPPLIERS'); x?.scrollIntoView({ block: 'center' }); }); await shot('26-report-suppliers');
  await tap('[data-act="reportClose"]'); await tap('[data-act="tab:shop"]'); await p.evaluate(() => { [...document.querySelectorAll('#panel .row')].find((r) => /missing/.test(r.textContent))?.scrollIntoView({ block: 'center' }); }); await shot('27-shop-short-delivery');
  await ctx.close();
}
await b.close();
console.log(bad.length ? 'PROBLEMS\n' + [...new Set(bad)].join('\n') : 'layout ok on every shot'); process.exit(bad.length ? 1 : 0);
