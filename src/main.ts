import './style.css';
import { ShopScene } from './scene/shop';
import {
  CLOSE_HOUR, ENERGY_MAX, HOUR_MS, DAY_MS, OPEN_HOUR, PRODUCTS, PRODUCT_BY_ID, REQUEST_ITEMS, SHELF_SLOTS, SUPPLIER,
} from './sim/data';
import {
  advance, boxedStock, canServe, cleanShop, dayTotals, expectedCustomers, incomingStock, isOpenHour, localHour, newGame,
  nextBills, okStock, openingCrowd, orderQuote, overdraftDaysLeft, placeOrder, regenEnergy, rushSize, serveRush,
  setPlanSlot, setPrice, stockValue, takeOutGarbage, unpackOrder,
} from './sim/engine';
import { answer, describe } from './sim/questions';
import type { GameState, Presence, Report } from './sim/types';
import okaforImg from './assets/okafor.jpg';
import ownerImg from './assets/owner.jpg';
import { dayLong, dayName, hhmm, money, stamp } from './ui/format';

const SAVE_KEY = 'supermarket-game:save:v1';
type Tab = 'shop' | 'shelves' | 'orders' | 'money';

let state: GameState = load();
let tab: Tab = 'shop';
let collapsed = false;
let draft: Record<string, number> = {};
let toastTimer = 0;
let toastUntil = 0;
let lastTick = Date.now();
let pendingReport: Report | null = null;
let overlay: 'none' | 'report' | 'skip' | 'bankrupt' = 'none';

const $ = (id: string) => document.getElementById(id)!;
const now = () => Date.now() + state.skipMs;

function load(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as GameState;
      if (s && s.v === 1) { for (const p of PRODUCTS) s.prices[p.id] ??= p.usual; return s; }
    }
  } catch { /* fall through */ }
  return fresh();
}
function fresh(): GameState { return newGame((Math.random() * 2 ** 31) | 0, Date.now()); }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ } }

// ---------- scene ----------
const scene = new ShopScene($('scene'));
(window as any).__shop = {
  get state() { return state; }, scene, now,
  // test hook: put a customer request at the till
  ask(item: string) { state.questions = [{ id: state.nextQId++, kind: 'req', item, ts: now() }]; refresh(); },
};

function updateScene() {
  const t = now();
  const fill = state.shelves.map((pid) => (pid ? Math.min(1, okStock(state, pid) / PRODUCT_BY_ID[pid].goodDay) : 0));
  const boxes = state.lots.filter((l) => l.boxed).length;
  scene.update({
    shelves: state.shelves, fill, dirt: state.dirt, garbage: state.garbage, boxes, shopName: state.shopName ?? 'Corner Shop', hour: new Date(t).getHours() + new Date(t).getMinutes() / 60, open: isOpenHour(t),
    perHour: isOpenHour(t) ? expectedCustomers(state, t, 'present', false) : 0,
  });
}

// ---------- HUD ----------
const COIN = `<svg class="ico coin" viewBox="0 0 32 32"><ellipse cx="16" cy="22" rx="11" ry="5" fill="#b9791a"/><ellipse cx="16" cy="19" rx="11" ry="5" fill="#e8a92e"/><ellipse cx="16" cy="14" rx="11" ry="5" fill="#f6c453"/><ellipse cx="16" cy="12.5" rx="7.5" ry="3" fill="#ffe08a"/></svg>`;
const BOLT = `<svg class="ico" viewBox="0 0 24 24" fill="#f6c453"><path d="M13.5 2 5 13.5h6L10 22l9-12h-6z"/></svg>`;
const PERSON = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/></svg>`;
const ANS_ICONS = [
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>`,
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/></svg>`,
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>`,
];
const CHEV = `<svg class="ico chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>`;
const SILHOUETTE = `<div class="portrait sil"><svg viewBox="0 0 64 64"><circle cx="32" cy="24" r="11" fill="#7b88a8"/><path d="M10 62c0-14 10-20 22-20s22 6 22 20z" fill="#7b88a8"/></svg></div>`;
const portrait = (who: string) => who === 'Ms. Okafor' ? `<img class="portrait" alt="Ms. Okafor" src="${okaforImg}">` : SILHOUETTE;
const ownerPortrait = `<img class="portrait small" alt="You, the owner" src="${ownerImg}">`;
function renderHud() {
  const t = now();
  regenEnergy(state, t);
  const open = isOpenHour(t);
  const e = Math.floor(state.energy + 1e-9);
  const od = overdraftDaysLeft(state, t);
  const hud = $('hud');
  hud.innerHTML = `
    <div class="pill" id="p-cash">${COIN}<span class="big ${state.cash < 0 ? 'neg' : ''}">${money(state.cash, 0)}</span></div>
    <div class="pill" id="p-energy" aria-label="Energy">${BOLT}<div class="bar"><i style="width:${(state.energy / ENERGY_MAX) * 100}%"></i></div><b>${e}/${ENERGY_MAX}</b></div>
    <div class="chips"><div class="chip" id="p-clock" aria-label="Shop clock. Press and hold for skip ahead."><span class="dot ${open ? 'on' : ''}"></span>${dayName(t)} ${hhmm(t)} · ${open ? 'Open' : 'Closed'}</div><div class="chip">Reputation ${Math.round(state.rep)}</div></div>
    ${od !== null ? `<div class="banner red">Overdraft: ${od} day${od === 1 ? '' : 's'} left to get back above $0.</div>` : ''}`;
}

function bindClockPress() {
  const hud = $('hud');
  let timer = 0;
  const stop = () => clearTimeout(timer);
  hud.addEventListener('pointerdown', (ev) => {
    if (!(ev.target as HTMLElement).closest('#p-clock')) return;
    timer = window.setTimeout(() => { overlay = 'skip'; renderOverlay(); }, 600);
  });
  hud.addEventListener('pointerup', stop);
  hud.addEventListener('pointercancel', stop);
  hud.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

// ---------- tabs ----------
const ICONS: Record<Tab, string> = {
  shop: '<path d="M4 10h16l-1.5-5h-13zM5 10v9h14v-9M10 19v-5h4v5"/>',
  shelves: '<path d="M4 5v14M20 5v14M4 9h16M4 14h16M4 19h16"/>',
  orders: '<path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/>',
  money: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
};
const TAB_NAMES: Record<Tab, string> = { shop: 'Shop', shelves: 'Shelves', orders: 'Orders', money: 'Money' };

function renderTabs() {
  const badge: Partial<Record<Tab, number>> = {
    shop: (isOpenHour(now()) ? state.questions.length : 0) + state.lots.filter((l) => l.boxed).map((l) => l.orderId).filter((v, i, a) => a.indexOf(v) === i).length,
  };
  $('tabs').innerHTML = (['shop', 'shelves', 'orders', 'money'] as Tab[]).map((k) =>
    `<button data-act="tab:${k}" class="${tab === k && !collapsed ? 'on' : ''}" aria-label="${TAB_NAMES[k]}"><svg viewBox="0 0 24 24">${ICONS[k]}</svg>${TAB_NAMES[k]}${badge[k] ? `<span class="dot">${badge[k]}</span>` : ''}</button>`).join('');
}

// ---------- panels ----------
function renderPanel() {
  const p = $('panel');
  p.classList.toggle('collapsed', collapsed);
  if (collapsed) { scene.setInset(70); return; }
  const keepScroll = p.scrollTop;
  p.innerHTML = tab === 'shop' ? shopPanel() : tab === 'shelves' ? shelvesPanel() : tab === 'orders' ? ordersPanel() : moneyPanel();
  p.scrollTop = keepScroll;
  requestAnimationFrame(() => scene.setInset(p.offsetHeight + 70));
}

function shopPanel(): string {
  const t = now();
  const open = isOpenHour(t);
  const tot = dayTotals(state);
  let h = '';
  if (!state.opened) {
    h += `<div class="qtop">${ownerPortrait}<div class="qbody"><div class="qwho">${PERSON} You, the owner and cashier</div><div class="bubble">About 10 customers are waiting outside for the opening. Serve them yourself: it costs 2 energy.</div></div></div>
      <label class="muted" for="shopname">Name your shop (shown on the sign)</label>
      <input id="shopname" maxlength="18" value="${(state.shopName ?? '').replace(/"/g, '')}" placeholder="Corner Shop" autocomplete="off">
      <button class="btn primary" data-act="open">Open the doors</button>`;
    return h;
  }
  if (open && state.questions.length) {
    const q = state.questions[0];
    const v = describe(state, q);
    h += `<div class="qcard"><div class="qtop">${portrait(v.who)}<div class="qbody"><div class="qwho">${PERSON} ${v.who}${state.questions.length > 1 ? ` · ${state.questions.length - 1} more waiting` : ''}</div><div class="bubble">${v.text}</div></div></div>
      ${v.answers.map((a, i) => `<button class="ans a${i}" data-act="ans:${q.id}:${i}">${ANS_ICONS[i]}<span>${a}</span>${CHEV}</button>`).join('')}</div>`;
  }
  h += `<div class="kv"><span>${open ? `Open until ${CLOSE_HOUR}:00` : `Closed. Opens ${String(OPEN_HOUR).padStart(2, '0')}:00`}</span><b>${tot.sales > 0 ? 'Today ' + money(tot.sales) : 'No sales yet today'}</b></div>`;
  if (open) {
    const n = rushSize(state, t);
    h += canServe(state, t)
      ? `<div class="card"><div class="qtop">${ownerPortrait}<div class="qbody"><div class="bubble">A queue is forming at the till: about ${n} customers.</div></div></div>
        <button class="btn primary" data-act="serve" ${state.energy < 2 ? 'disabled' : ''}>Serve the queue yourself · 2 energy</button>
        <div class="muted" style="margin-top:6px">Serving sells more this hour and you hear more from customers.</div></div>`
      : `<p>You already served this hour.</p>`;
  } else {
    h += `<p>The shop is closed. Good time to set tomorrow's shelves and place orders.</p>`;
  }
  h += `<h2 style="margin-top:6px">Chores</h2>`;
  h += choreRow('Clean the floors', `Dirt ${Math.round(state.dirt)}%`, state.dirt >= 5, 'clean');
  h += choreRow('Take out the garbage', `Garbage ${Math.round(state.garbage)}%`, state.garbage >= 5, 'garbage');
  const boxed = [...new Set(state.lots.filter((l) => l.boxed).map((l) => l.orderId))];
  if (boxed.length) {
    for (const id of boxed) {
      const names = state.lots.filter((l) => l.orderId === id && l.boxed).map((l) => PRODUCT_BY_ID[l.pid].name).join(', ');
      h += choreRow(`Unpack delivery #${id}`, `${names}. Cannot be sold until unpacked.`, true, `unpack:${id}`);
    }
  } else h += `<div class="row"><div class="grow"><b>Deliveries</b><div class="sub">Nothing waiting in boxes.</div></div></div>`;
  const req = Object.entries(state.requests).sort((a, b) => b[1] - a[1]);
  if (req.length) {
    h += `<h2 style="margin-top:10px">Customers asked for</h2><div class="muted" style="font-size:14px">${req.map(([id, n]) => `${REQUEST_ITEMS.find((r) => r.id === id)!.name} ×${n}`).join(' · ')}</div>`;
  }
  return h;
}
function choreRow(title: string, sub: string, enabled: boolean, act: string): string {
  return `<div class="row"><div class="grow"><b>${title}</b><div class="sub">${sub}</div></div>
    <button class="btn small" data-act="${act}" ${enabled && state.energy >= 1 ? '' : 'disabled'}>1 energy</button></div>`;
}

function shelvesPanel(): string {
  const changed = state.plan.some((p, i) => p !== state.shelves[i]);
  let h = `<h2>Shelves</h2><p>${changed ? '<span class="tag warn">New plan starts at 07:00</span> ' : ''}Pick what goes on each of your ${SHELF_SLOTS} shelves for tomorrow. If you skip a night, the last plan stays. Prices change at once.</p>`;
  for (let i = 0; i < SHELF_SLOTS; i++) {
    const pid = state.plan[i];
    const p = pid ? PRODUCT_BY_ID[pid] : null;
    h += `<div class="row"><div class="grow"><select data-slot="${i}" aria-label="Shelf ${i + 1}">
        <option value="">Shelf ${i + 1}: empty</option>
        ${PRODUCTS.map((x) => `<option value="${x.id}" ${x.id === pid ? 'selected' : ''}>${i + 1}. ${x.name}</option>`).join('')}
      </select>
      ${p ? `<div class="sub">Cost ${money(p.cost)} · usual ${money(p.usual)} · in stock ${okStock(state, p.id)}</div>` : '<div class="sub">Nothing sells from an empty shelf.</div>'}</div>
      ${p ? `<div class="step"><button class="btn small" data-act="price:${p.id}:-0.1" aria-label="Lower price">−</button><span class="v">${money(state.prices[p.id])}</span><button class="btn small" data-act="price:${p.id}:0.1" aria-label="Raise price">+</button></div>` : ''}</div>`;
  }
  return h;
}

function arrivalLabel(ts: number) { return `${dayName(ts)} ${hhmm(ts)}`; }

function ordersPanel(): string {
  const lines = PRODUCTS.map((p) => ({ pid: p.id, qty: draft[p.id] ?? 0 }));
  const q = orderQuote(lines);
  let h = `<h2>${SUPPLIER.name}</h2><p>You pay when you order. Fresh goods arrive next morning at 07:00, the rest in 2 days. ${money(400, 0)}+ saves 4%, ${money(800, 0)}+ saves 7%. Deliveries arrive in boxes: unpack them in the Shop tab.</p>`;
  for (const p of PRODUCTS) {
    const inc = incomingStock(state, p.id), box = boxedStock(state, p.id);
    h += `<div class="row"><div class="grow"><b>${p.name}</b> <span class="muted">${money(p.cost)} each</span>
      <div class="sub">Have ${okStock(state, p.id)}${box ? ` · ${box} in boxes` : ''}${inc ? ` · ${inc} coming` : ''} · sells ~${p.goodDay}/day · ${p.fresh ? 'next morning' : '2 days'}</div></div>
      <div class="step"><button class="btn small" data-act="qty:${p.id}:-10" aria-label="Order 10 fewer ${p.name}">−10</button><span class="v">${draft[p.id] ?? 0}</span><button class="btn small" data-act="qty:${p.id}:10" aria-label="Order 10 more ${p.name}">+10</button></div></div>`;
  }
  const open = state.orders.filter((o) => !o.arrived);
  if (open.length) {
    h += `<h2 style="margin-top:14px">On the way</h2>`;
    for (const o of open) h += `<div class="row"><div class="grow"><b>Order #${o.id}</b><div class="sub">${o.lines.map((l) => `${l.qty} ${PRODUCT_BY_ID[l.pid].name}`).join(', ')}</div></div><div><b>${arrivalLabel(o.arriveTs)}</b><div class="sub">paid ${money(o.total)}</div></div></div>`;
  }
  h += `<div class="sticky"><div class="kv"><span>Order total${q.pct ? ` (−${q.pct}%)` : ''}</span><b>${money(q.total)}</b></div>
    <button class="btn primary" data-act="order" ${q.total <= 0 ? 'disabled' : ''}>Pay and place order</button></div>`;
  return h;
}

function moneyPanel(): string {
  const t = now();
  const tot = dayTotals(state);
  const bills = nextBills(state, t);
  const od = overdraftDaysLeft(state, t);
  const days = [...state.days.slice(-6), { ...state.today, dayNo: state.dayNo, ts: t }];
  const max = Math.max(100, ...days.map((d) => d.sales));
  let h = `<h2>Money</h2>
    <div class="kv"><span>Cash</span><b class="${state.cash < 0 ? 'neg' : ''}">${money(state.cash)}</b></div>
    <div class="kv"><span>Today so far: sales</span><b>${money(tot.sales)}</b></div>
    <div class="kv"><span>Today so far: profit</span><b class="${tot.profit < 0 ? 'neg' : 'pos'}">${money(tot.profit)}</b></div>
    <div class="kv"><span>Money tied up in stock</span><b>${money(stockValue(state))}</b></div>
    <div class="kv"><span>Next bills (rent + electricity)</span><b>${money(bills.total)} in ${bills.inDays} day${bills.inDays === 1 ? '' : 's'}</b></div>
    ${od !== null ? `<div class="kv"><span class="neg">Overdraft: days left</span><b class="neg">${od}</b></div><p>The bank charges 0.5% a day. Get above $0 within 7 days or the shop goes bankrupt.</p>` : ''}
    <div class="kv"><span>Reputation</span><b>${Math.round(state.rep)} / 100</b></div>
    <h2 style="margin-top:10px">Sales, last days</h2>
    <div class="chart">${days.map((d) => `<div class="c"><div class="b ${d.soldOut.length ? 'out' : ''}" style="height:${Math.max(3, (d.sales / max) * 78)}px" title="${money(d.sales, 0)}"></div>${dayName(d.ts).slice(0, 2)}</div>`).join('')}</div>
    <div class="muted">Striped bar: something sold out that day.</div>`;
  return h;
}

// ---------- overlays ----------
function renderOverlay() {
  const o = $('overlay');
  if (state.bankrupt && overlay !== 'skip') overlay = 'bankrupt';
  if (overlay === 'none') { o.innerHTML = ''; return; }
  if (overlay === 'report' && pendingReport) o.innerHTML = reportHtml(pendingReport);
  else if (overlay === 'bankrupt') o.innerHTML = bankruptHtml();
  else if (overlay === 'skip') {
    o.innerHTML = `<div class="sheet"><h2>Skip ahead</h2><p class="muted">Test control. Jumps the shop clock forward and works out everything that happened, hour by hour. You are "away" while it runs.</p>
      <button class="btn" data-act="skip:1">+1 hour</button><button class="btn" data-act="skip:24">+1 day</button><button class="btn" data-act="skip:168">+1 week</button>
      <button class="btn" data-act="skipClose" style="background:none">Cancel</button></div>`;
  } else o.innerHTML = '';
}

function ln(a: string, b = '', cls = '') { return `<div class="ln ${cls}"><span>${a}</span><span>${b}</span></div>`; }

function reportHtml(r: Report): string {
  const lost = r.lost;
  let h = `<div class="receipt"><h1>WHILE YOU WERE AWAY</h1><div class="c">${stamp(r.fromTs)} → ${stamp(r.toTs)}</div><div class="c">${r.hours} hours · ${(r.hours / 24).toFixed(1)} days</div><hr>`;
  h += ln('Customers', String(r.customers)) + ln('Items sold', String(r.units)) + ln('SALES', money(r.sales), 'big');
  h += '<hr>';
  const soldPids = new Set(r.soldOut.map((x) => x.pid));
  const emptyAll = Object.keys(r.lostByPid).filter((pid) => !soldPids.has(pid)).map((pid) => PRODUCT_BY_ID[pid].name);
  if (r.soldOut.length) {
    h += `<div class="warn">SOLD OUT</div>`;
    const seen = new Set<string>();
    for (const s of r.soldOut) {
      const key = s.pid + new Date(s.at).toDateString();
      if (seen.has(key)) continue; seen.add(key);
      h += ln(`${PRODUCT_BY_ID[s.pid].name} ran out ${dayName(s.at)} ~${hhmm(s.at + HOUR_MS)}`, '', 'warn');
    }
  }
  if (emptyAll.length) h += `<div class="warn">Empty all day: ${emptyAll.join(', ')}</div>`;
  if (!r.soldOut.length && !emptyAll.length) h += `<div>Nothing sold out.</div>`;
  if (lost > 0) {
    h += ln('LOST SALES', '-' + money(lost), 'loss big');
    const top = Object.entries(r.lostByPid).sort((a, b) => b[1] - a[1]).slice(0, 3);
    for (const [pid, v] of top) h += ln(`  ${PRODUCT_BY_ID[pid].name}`, money(v), 'loss');
    if (r.lostBoxed > 0) h += `<div class="note">${money(r.lostBoxed, 0)} was lost because goods sat in boxes. Unpack deliveries.</div>`;
  }
  h += '<hr>';
  if (r.expired.length) {
    h += `<div class="loss">EXPIRED AND THROWN OUT</div>`;
    const agg: Record<string, { q: number; c: number }> = {};
    for (const e of r.expired) { const a = (agg[e.pid] ??= { q: 0, c: 0 }); a.q += e.qty; a.c += e.cost; }
    for (const [pid, a] of Object.entries(agg)) h += ln(`${PRODUCT_BY_ID[pid].name} ×${a.q}`, '-' + money(a.c), 'loss');
  } else h += `<div>Nothing expired.</div>`;
  h += '<hr>';
  if (r.bills.length) {
    h += `<div>BILLS PAID</div>`;
    for (const b of r.bills) h += ln(`${b.name} (${dayName(b.ts)})`, '-' + money(b.amount));
  } else h += `<div>No bills fell due.</div>`;
  if (r.interest > 0) h += ln('Overdraft interest', '-' + money(r.interest), 'loss');
  h += '<hr>';
  const reqs = Object.entries(r.requests);
  h += `<div>CUSTOMERS SAID</div>`;
  if (!reqs.length && !r.questionsLeft) h += `<div class="note">Nobody said much.</div>`;
  for (const [id, n] of reqs) h += ln(`Asked for ${REQUEST_ITEMS.find((x) => x.id === id)!.name}`, `×${n}`);
  if (r.questionsLeft) h += ln('Questions left at the till', String(r.questionsLeft));
  if (r.deliveries.length) h += `<div class="warn" style="margin-top:6px">${r.deliveries.length} deliver${r.deliveries.length === 1 ? 'y' : 'ies'} arrived in boxes.</div>`;
  h += '<hr>';
  const d = r.cashEnd - r.cashStart;
  const wasteCost = r.expired.reduce((a, e) => a + e.cost, 0);
  const billsTotal = r.bills.reduce((a, b) => a + b.amount, 0);
  const profit = r.sales - r.cogs - wasteCost - billsTotal - r.interest;
  h += `<div>PROFIT</div>` + ln('Sales', money(r.sales)) + ln('Goods sold (what they cost you)', '-' + money(r.cogs), 'loss');
  if (wasteCost > 0) h += ln('Goods thrown out', '-' + money(wasteCost), 'loss');
  if (billsTotal > 0) h += ln('Bills', '-' + money(billsTotal));
  if (r.interest > 0) h += ln('Interest', '-' + money(r.interest), 'loss');
  h += ln('PROFIT', money(profit), 'big' + (profit < 0 ? ' loss' : ''));
  if (r.starterNote) h += `<div class="note">Your starter stock was a gift; it still counts as cost.</div>`;
  h += '<hr>';
  h += `<div>CASH</div>` + ln('Cash before', money(r.cashStart)) + ln('Cash now', money(r.cashEnd), 'big') + ln('Cash change', (d >= 0 ? '+' : '') + money(d), d < 0 ? 'loss' : '');
  h += `<div class="note">Cash and profit differ: stock is paid for when you order, but counts as cost only when sold.</div>`;
  if (Math.round(r.repEnd) !== Math.round(r.repStart)) h += ln('Reputation', `${Math.round(r.repStart)} → ${Math.round(r.repEnd)}`);
  for (const n of r.notes.slice(-3)) h += `<div class="note">${n}</div>`;
  h += `<button class="btn primary" data-act="reportClose">Back to the shop</button></div>`;
  return h;
}

function bankruptHtml(): string {
  const b = state.bankrupt!;
  const L = state.life;
  return `<div class="receipt"><h1>THE SHOP HAS CLOSED</h1><div class="c">Bankrupt · ${stamp(b.ts)}</div><hr>
    <div class="big">WHAT WENT WRONG</div>
    ${b.reasons.map((r, i) => `<div style="margin:6px 0">${i + 1}. ${r}</div>`).join('')}<hr>
    ${ln('Days trading', String(L.days))}${ln('Sales', money(L.sales))}${ln('Goods thrown away', '-' + money(L.waste), 'loss')}
    ${ln('Lost to empty shelves', '-' + money(L.lost), 'loss')}${ln('Bills', '-' + money(L.bills))}${ln('Interest', '-' + money(L.interest), 'loss')}
    <hr><div class="note">You were below $0 for 7 days and could not get back above it.</div>
    <button class="btn primary" data-act="restart">Start again with $3,000</button></div>`;
}

// ---------- events ----------
function hideToast() { const t = $('toast'); t.classList.remove('show'); t.textContent = ''; toastUntil = 0; }
function flash(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.style.bottom = `${$('panel').offsetHeight + 84}px`;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastUntil = Date.now() + 3500;
  toastTimer = window.setTimeout(hideToast, 3500);
}

function refresh() { renderHud(); renderTabs(); renderPanel(); renderOverlay(); updateScene(); save(); }

function afterAdvance(presence: Presence, steps: number) {
  if (!steps) return;
  if (state.bankrupt) { overlay = 'bankrupt'; }
  else if (presence === 'away' && state.report) {
    const r = state.report;
    const worth = r.sales > 0 || r.lost > 0 || r.expired.length || r.bills.length || r.deliveries.length || r.questionsLeft || Object.keys(r.requests).length || r.hours >= 3;
    if (worth) { r.starterNote = !state.starterNoteShown; state.starterNoteShown = true; pendingReport = r; overlay = 'report'; }
    state.report = null;
  } else state.report = null;
}

function runClock(forceAway = false) {
  const t = Date.now();
  const gap = t - lastTick;
  lastTick = t;
  const presence: Presence = forceAway || gap > 90_000 ? 'away' : 'present';
  const steps = advance(state, now(), presence);
  afterAdvance(presence, steps);
  return steps;
}

document.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el) return;
  const [act, a, b] = el.dataset.act!.split(':');
  const t = now();
  let msg = '';
  switch (act) {
    case 'tab':
      if (tab === a && !collapsed) collapsed = true; else { tab = a as Tab; collapsed = false; }
      break;
    case 'open': {
      { const inp = document.getElementById('shopname') as HTMLInputElement | null; state.shopName = (inp?.value || '').trim().slice(0, 18) || 'Corner Shop'; } const r = openingCrowd(state, t); if (r.ok) { scene.rush(Math.min(6, r.customers ?? 6)); } msg = r.msg; break; }
    case 'serve': { const r = serveRush(state, t); if (r.ok) scene.rush(Math.min(6, r.customers ?? 4)); msg = r.msg; break; }
    case 'clean': msg = cleanShop(state, t).msg; break;
    case 'garbage': msg = takeOutGarbage(state, t).msg; break;
    case 'unpack': msg = unpackOrder(state, t, Number(a)).msg; break;
    case 'ans': msg = answer(state, Number(a), Number(b), t); break;
    case 'price': { const pid = a; setPrice(state, pid, state.prices[pid] + Number(b)); break; }
    case 'qty': draft[a] = Math.max(0, (draft[a] ?? 0) + Number(b)); break;
    case 'order': {
      const r = placeOrder(state, t, PRODUCTS.map((p) => ({ pid: p.id, qty: draft[p.id] ?? 0 })));
      if (r.ok) draft = {};
      msg = r.msg; break;
    }
    case 'reportClose': overlay = 'none'; pendingReport = null; break;
    case 'skipClose': overlay = 'none'; break;
    case 'skip': {
      state.skipMs += Number(a) * HOUR_MS;
      overlay = 'none';
      lastTick = Date.now();
      hideToast();
      runClock(true);
      break;
    }
    case 'restart': state = fresh(); draft = {}; overlay = 'none'; pendingReport = null; tab = 'shop'; collapsed = false; break;
  }
  refresh();
  if (msg) flash(msg);
});

document.addEventListener('change', (ev) => {
  const el = ev.target as HTMLSelectElement;
  if (el.dataset.slot !== undefined) {
    setPlanSlot(state, Number(el.dataset.slot), el.value || null);
    refresh();
    flash('Shelf plan saved. It applies at 07:00.');
  }
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) { runClock(); refresh(); } else save(); });
window.addEventListener('pagehide', save);

// ---------- boot ----------
bindClockPress();
(function boot() {
  hideToast();
  const steps = runClock(true); // everything since the last visit
  if (!steps && state.report) state.report = null;
  refresh();
  if (isOpenHour(now())) scene.seedCustomers(3);
  setInterval(() => {
    const steps = runClock();
    if (toastUntil && Date.now() > toastUntil) hideToast();
    renderHud();
    if (steps) { renderTabs(); renderPanel(); renderOverlay(); updateScene(); save(); }
  }, 1000);
  setInterval(save, 5000);
  new ResizeObserver(() => { if (!collapsed) scene.setInset($('panel').offsetHeight + 70); }).observe($('panel'));
})();
