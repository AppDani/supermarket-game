// Suppliers, bargaining and Crane's Market, played for real: an order from each supplier, talking to each of them, a reload in the middle, a short
// delivery with its refund, a repeat order with another supplier, Crane's prices, a price change and what the report says about it, and a save made on
// the live version before all this (e2e/fixtures/save-ca7ad0e.json, played there).
// Usage: node e2e/market.mjs [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';
let fails = 0;
const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + x}`); if (!ok) fails++; };
const URL = process.argv[2] ?? 'http://localhost:5199/supermarket-game/';
const browser = await chromium.launch();
const SEED = Number(process.env.SEED ?? 0.77); // the shop's luck; with this one Dex's first delivery comes short
for (const [W, H] of [[390, 844], [360, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jerusalem' });
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2027-01-04T10:00:00+02:00') });
  await page.addInitScript((v) => { Math.random = () => v; }, SEED);
  const st = (f, a) => page.evaluate(f, a);
  const act = async (a) => { await page.clock.runFor(700); await page.locator(`[data-act="${a}"]`).first().click(); await page.clock.runFor(200); };
  const panel = () => page.locator('#panel').innerText();
  const cash = () => st(() => __shop.state.cash);
  const tab = async (t) => { if (!(await page.locator(`#tabs [data-act="tab:${t}"]`).getAttribute('class'))?.includes('on')) await act(`tab:${t}`); else { await act(`tab:${t}`); await act(`tab:${t}`); } };
  const add = async (pid, n) => { await act('ocat:all'); for (let i = 0; i < n; i++) await page.locator(`[data-act="qty:${pid}:10"]`).click(); };
  const skip = async (h) => { const b = await page.locator('#p-clock').boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.clock.runFor(750); await page.mouse.up(); await act(`skip:${h}`); await page.clock.runFor(200); return page.locator('.receipt').innerText(); };
  const near = (a, b) => Math.abs(a - b) < 0.011;
  const order = (sup) => st((x) => __shop.state.orders.filter((o) => (o.supplier ?? 'hillside') === x).at(-1), sup);

  await page.goto(URL); await act('open');
  await st(() => { const s = __shop.state; s.questions = []; s.cash = 6000; for (const l of s.lots) { l.qty = 9999; l.exp = null; } __shop.refresh(); });
  await tab('orders');
  check(`${W}: three suppliers on top of Orders, each with a face and a name; five tabs`, await page.locator('.sup').count() === 3 && /Marta[\s\S]*Dex[\s\S]*Noor/.test(await panel()) && await page.locator('#tabs button').count() === 5);
  check(`${W}: every face is a picture that loads`, await st(() => [...document.querySelectorAll('.sup img')].every((i) => i.complete && i.naturalWidth === 256)) && await page.locator('.sup img').count() === 3);
  check(`${W}: only the pictures on the screen are loaded (no Crane yet)`, await st(() => !performance.getEntriesByType('resource').some((r) => /\/crane/.test(r.name))));
  // Marta: as before
  await act('sup:hillside'); await add('coffee', 6); await add('milk', 3);
  let c0 = await cash(); await act('order'); let o = await order('hillside');
  check(`${W}: Marta: normal price, milk tomorrow, coffee in two days`, near(c0 - await cash(), 60 * 4.8 + 30 * 1.3) && await st(() => { const d = __shop.state.orders.map((x) => (x.arriveTs - __shop.now()) / 36e5); return d[0] < 24 && d[1] > 24 && d[1] < 48; }), `${c0} ${await cash()}`);
  // Dex: the risk is on the screen, ask for 12%, reload while the answer is there, take it
  await act('sup:dockside'); const dx = await panel();
  check(`${W}: Dex: arrival, prices and the risk are on the screen before ordering`, /in 4 days/.test(dx) && /18% less than normal/.test(dx) && /1 delivery in 4 comes 10 to 30% short/.test(dx) && /\$0\.86 cheaper/.test(dx) && await page.locator('.ocard .when[aria-label="Arrives in 4 days (Fri 07:00)"]').first().innerText().then((x) => x.trim() === 'Fri 07:00'));
  await add('coffee', 3); check(`${W}: under $150 there is no asking`, await page.locator('[data-act="haggle"]').count() === 0 && /From \$150 you can ask Dex/.test(await panel()));
  await add('coffee', 5); const full = 80 * 3.94, e0 = await st(() => __shop.state.energy); await act('haggle');
  check(`${W}: the talk uses the question card with the supplier's face`, /Supplier\s*· Dex/.test(await page.locator('.qcard .qwho').innerText()) && await page.locator('.qcard .ans').count() === 3 && await page.locator('.qcard .portrait').getAttribute('alt') === 'Dex');
  await page.clock.runFor(700); await page.locator('[data-act="ask:12"]').dblclick(); await page.clock.runFor(200);
  const deal = await st(() => __shop.state.ties.dockside.deal), said = await page.locator('.bubble').innerText();
  check(`${W}: asking for 12% got an answer, for no energy; a double tap does not take or leave it`, deal.ask === 12 && said === deal.line && (deal.answer === 'counter') === !!deal.open && await st(() => __shop.state.energy) >= e0, JSON.stringify(deal));
  await page.reload(); await page.clock.runFor(1200); await tab('orders'); await act('ocat:all');
  const again = await st(() => __shop.state.ties.dockside.deal);
  check(`${W}: after a reload: the same answer, the try is spent, and the order is still there`, JSON.stringify(again) === JSON.stringify(deal) && await page.locator('.sup.on').getAttribute('data-act') === 'sup:dockside' && /Order total/.test(await panel()) && await page.locator('[data-act^="ask:"]').count() === 0 && (await page.locator('.ocard.has .v').innerText()) === '80', await panel());
  if (deal.open) { await act('haggle'); check(`${W}: the counter-offer still waits`, (await page.locator('.bubble').innerText()) === deal.line); await act('deal:take'); await act('hagback'); }
  const pct = deal.pct; c0 = await cash(); await act('order'); o = await order('dockside');
  check(`${W}: Dex's order costs ${pct}% less, once`, pct > 0 && near(c0 - await cash(), Math.round(full * (100 - pct)) / 100) && o.bargained === true && await st(() => __shop.state.ties.dockside.deal.used === true), `${c0 - await cash()} ${pct}`);
  await add('coffee', 8); check(`${W}: a second order the same day is at the list price, and Dex does not talk again`, /Pay \$315\.20/.test(await panel()) && await page.locator('[data-act="haggle"]').count() === 0);
  for (let i = 0; i < 8; i++) await page.locator('[data-act="qty:coffee:-10"]').click();
  // Noor: fresh and dairy only, a bold ask annoys her, the order is still possible
  await act('sup:greenway'); await act('ocat:all'); const nr = await panel();
  check(`${W}: Noor sells ten products, dearer, tomorrow`, await page.locator('.ocard').count() === 10 && !/Dish soap/.test(nr) && /\$\d\.\d\d dearer/.test(nr) && /Arrives tomorrow 07:00/.test(nr) && await page.locator('.ocard .when[aria-label="Arrives tomorrow 07:00"]').count() === 10);
  await add('cheese', 5); await act('haggle'); await act('ask:12'); check(`${W}: Noor turns a bold ask down`, /No discount from talking today/.test(await panel())); await act('hagback');
  check(`${W}: she is annoyed, with the reason in words`, /Annoyed/.test(await panel()) && /You asked for a big discount on good food/.test(await panel()));
  c0 = await cash(); await act('order'); check(`${W}: the order goes through at her list price`, near(c0 - await cash(), 50 * 4.08), String(c0 - await cash()));
  // Marta, bargaining: the better of the two discounts counts
  await act('sup:hillside'); await add('toilet', 14); await act('haggle'); check(`${W}: Marta: 4% is already there for the size, so asking for it is off`, await page.locator('[data-act="ask:4"]').isDisabled() && /better one counts/.test(await panel())); await act('ask:8');
  const md = await st(() => __shop.state.ties.hillside.deal); if (md.open) await act('deal:take'); await act('hagback');
  const use = Math.max(4, md.pct); c0 = await cash(); await act('order'); check(`${W}: Marta: ${md.answer}, the order gets ${use}%, not both`, near(c0 - await cash(), Math.round(504 * (100 - use)) / 100), String(c0 - await cash()));
  const saved = await st(() => __shop.state.bargained); check(`${W}: what bargaining saved is counted on top of the volume discount`, near(saved, Math.round(full * pct) / 100 + (use > 4 ? 504 * (use - 4) / 100 : 0)), String(saved));
  // A repeat order with Noor
  await act('sup:greenway'); await act('soedit:milk'); check(`${W}: a new repeat order starts with the supplier you look at, and all three are offered`, await page.locator('.sup.on').getAttribute('data-act') === 'sosup:greenway' && await page.locator('.sup').count() === 3);
  await act('sosup:hillside'); await act('sosup:greenway'); await act('sosave'); check(`${W}: the repeat order is listed with its supplier and full price`, /Milk ×10\s*\n[^\n]*Greenway Farms[\s\S]*\$15\.60 a run/.test(await panel()), await panel());
  await act('sup:hillside'); await act('soedit:water'); check(`${W}: water: Noor is not offered`, await page.locator('.sup').count() === 2); await act('soclose');
  // Crane
  await tab('shelves'); check(`${W}: Crane's Market is on top of the shelves`, /You are dearer on \d, cheaper on \d of 8/.test(await page.locator('.cranerow').innerText())); await act('crane');
  const cr = await panel(); check(`${W}: the list: his face, a remark, every product with both prices and the difference in words`, /Vic Crane/.test(cr) && await page.locator('.crow').count() === 8 && await page.locator('.crest .kv').count() === 10 && (cr.match(/dearer|cheaper|About the same/g) ?? []).length >= 8);
  await act('crprice:bread'); for (let i = 0; i < 8; i++) await page.locator('[data-act="price:bread:0.1"]').click();
  const line = await page.locator('.cline').innerText(), crane = Number(line.match(/Market: \$([\d.]+)/)[1]); check(`${W}: raising bread to $3.30: his price stands beside it, with what it does`, new RegExp(`\\$${(3.3 - crane).toFixed(2)} dearer`).test(line) && /About \d+% of these sales go to him/.test(line), line);
  await act('spotback'); check(`${W}: back leads to the list again`, await page.locator('.crow').count() === 8 && /Bread/.test(await page.locator('.crow').first().innerText()));
  const r1 = await skip(24);
  const gone = Number(r1.match(/Went to Crane's Market\s*about \$(\d+)/)?.[1] ?? 0);
  check(`${W}: the report: about how much went to Crane, and that it was the bread`, gone > 5 && /Most of it: Bread, about \$\d+\. You ask \$3\.30, he asks \$/.test(r1), r1.slice(0, 900));
  check(`${W}: the report: what bargaining saved`, new RegExp(`Saved by bargaining on your last orders\\s*\\$${saved.toFixed(2).replace('.', '\\.')}`).test(r1), r1);
  check(`${W}: nothing red about Crane or the suppliers`, await st(() => ![...document.querySelectorAll('.receipt .loss')].some((x) => /Crane|Dockside|bargain|missing/.test(x.textContent))));
  await act('reportClose'); await st(() => { for (const l of __shop.state.lots) if (l.orderId === 0) l.qty = 9999; });
  await tab('shelves'); await page.clock.runFor(700); await page.locator('[data-act="spot:0"]').click(); await page.clock.runFor(200); const his = Number((await page.locator('.cline').innerText()).match(/Market: \$([\d.]+)/)[1]);
  for (let i = 0; i < Math.round((3.3 - his) * 10); i++) await page.locator('[data-act="price:bread:-0.1"]').click();
  const r2 = await skip(24), gone2 = Number(r2.match(/Went to Crane's Market\s*about \$(\d+)/)?.[1] ?? 0);
  check(`${W}: with bread at his price much less goes to him, and bread is no longer the reason`, gone2 < gone * 0.7 && !/Most of it: Bread/.test(r2), `${gone} ${gone2}`);
  check(`${W}: the saving is in one report only`, !/Saved by bargaining/.test(r2)); await act('reportClose');
  // Dex's delivery, on the fourth morning, comes short
  const before = await st(() => __shop.state.orders.find((x) => x.bargained && x.supplier === 'dockside').lines[0]);
  await skip(24); await act('reportClose'); const r3 = await skip(24), so = await st(() => __shop.state.orders.find((x) => x.supplier === 'dockside' && x.short)?.short);
  check(`${W}: the short delivery is in the report with what is missing and the money back`, !!so && so.lines[0].qty >= 8 && so.lines[0].qty <= 24 && near(so.refund, so.lines[0].qty * before.unitCost) && new RegExp(`Dockside Discount came short \\(\\w+\\): ${so.lines[0].qty} Coffee missing`).test(r3) && r3.includes(`+$${so.refund.toFixed(2)}`), JSON.stringify(so) + r3);
  check(`${W}: the rest arrived`, await st((n) => __shop.state.lots.find((l) => l.supplier === 'dockside').qty === n, 80 - (so?.lines[0].qty ?? 0)));
  check(`${W}: repeat orders in the report name Noor`, /Milk ×10, Noor \(\w+\)\s*-\$15\.60/.test(r3)); await act('reportClose');
  await tab('orders'); check(`${W}: Orders and the box in the shop say it too`, /came short/.test(await panel())); await tab('shop'); check(`${W}: unpacking says what is missing`, /Coffee missing, \$[\d.]+ paid back/.test(await panel()));
  const s1 = await st(() => { __shop.refresh(); return JSON.stringify([__shop.state.ties, __shop.state.lots, __shop.state.cash]); }); await page.reload(); await page.clock.runFor(1200);
  check(`${W}: a reload changes nothing`, await st(() => JSON.stringify([__shop.state.ties, __shop.state.lots, __shop.state.cash])) === s1);
  // The old save
  const old = fs.readFileSync(new globalThis.URL('./fixtures/save-ca7ad0e.json', import.meta.url), 'utf8').trim(), was = JSON.parse(old);
  const c2 = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, timezoneId: 'Asia/Jerusalem' }), p2 = await c2.newPage(); p2.on('pageerror', (e) => errors.push(e.message));
  await p2.clock.install({ time: new Date(was.nextHour - was.skipMs + 5 * 60_000) }); await p2.addInitScript((x) => { if (!localStorage.getItem('supermarket-game:save:v1')) localStorage.setItem('supermarket-game:save:v1', x); }, old);
  await p2.goto(URL); await p2.clock.runFor(1000);
  const got = await p2.evaluate(() => ({ cash: __shop.state.cash, orders: __shop.state.orders, lots: __shop.state.lots, standing: __shop.state.standing, prices: __shop.state.prices }));
  check(`${W}: a save from the live version loads unchanged: cash, stock, open orders, repeat orders, prices`, ['cash', 'orders', 'lots', 'standing', 'prices'].every((k) => JSON.stringify(got[k]) === JSON.stringify(was[k])), JSON.stringify(got).slice(0, 300));
  await p2.locator('#tabs [data-act="tab:orders"]').click(); await p2.clock.runFor(300); const op = await p2.locator('#panel').innerText();
  check(`${W}: its open orders and repeat orders are Hillside's`, /Hillside Wholesale\s*\n#\d+/.test(op) && /Bread ×\d+\s*\n[^\n]*Hillside Wholesale/.test(op) && !/Dockside Discount\s*\n#|Greenway Farms\s*\n#/.test(op), op.slice(0, 1500));
  await p2.evaluate(() => { __shop.state.skipMs += 3 * 864e5; }); await p2.clock.runFor(1500);
  const later = await p2.evaluate(() => ({ all: __shop.state.standingLog.every((r) => r.ok && (r.supplier ?? 'hillside') === 'hillside'), n: __shop.state.standingLog.length, sup: __shop.state.lots.some((l) => l.supplier), left: __shop.state.orders.filter((o) => !o.arrived && o.id < 6).length }));
  check(`${W}: three days later they have run, at Hillside, and everything arrived`, later.all && later.n >= 6 && !later.sup, JSON.stringify(later)); await c2.close();
  check(`${W}: no errors on the page`, errors.length === 0, errors.join(' | ')); await ctx.close();
}
await browser.close(); console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
