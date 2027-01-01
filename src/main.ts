import './style.css';
import { adoptPlan, nextRev, saveAction } from './sim/savesync';
import { ShopView } from './scene/view';
import {
  CATEGORIES, CHORE_COST, CLOSE_HOUR, HOUR_WEIGHT, SHELVES_NOW, COFFEE_ENERGY, COFFEE_PRICE, ENERGY_EXTRA_MAX, ENERGY_MAX, RUSH_COST, HOUR_MS, DAY_MS, MAX_SLOTS, OPEN_HOUR, PRODUCTS, PRODUCT_BY_ID, REQUEST_ITEMS, STAFF, STAFF_BY_ID, SUPPLIERS, SUPPLIER_BY_ID, ASKS, BARGAIN_MIN, HOME_SUPPLIER, dayWage,
} from './sim/data';
import {
  advance, buySpot, cancelStanding, dismissRequest, EVERY_DAY, findStanding, liveStanding, standingDraft, migrateSave, morningAfter, nextRunAfter, nextSpotCost, nextStandingRun, repLine, setStanding, standingAt, standingCostPerRun, boxedStock, canServe, cleanShop, dayTotals, expectedCustomers, incomingStock, isOpenHour, localHour, newGame, demand, onOffer,
  nextBills, okStock, openingCrowd, orderQuote, overdraftDaysLeft, placeOrder, regenEnergy, rushSize, serveRush, buyCoffee, coffeesLeft, minutesUntilEnergy,
  setPlanSlot, setPrice, stockValue, takeOutGarbage, unpackFrom, boxGroups, changeShelvesNow, getOrderNow, orderNowFee, shelfChanges, traffic,
} from './sim/engine';
import { answer, describe } from './sim/questions';
import { answerAsk, describeAsk, doneLine, hire, hireBlock, lastDay, letGo, member, moodWhy, moodWord, newWages, onShift, owedTo, paceWord, salesToCover, wagesPerDay } from './sim/staff';
import { arrivesAt, askBlock, ASK_WORDS, bargain, dealToday, grossOf, listPrice, nowFee, opener, sells, settle, shortRisk, sizePct, supplierOf, tie, tieWhy, tieWord } from './sim/suppliers';
import { compare, craneRemark, type Stand } from './sim/rival';
import { answerLine, closingView, points, repEffect, tonightView, type RepRow } from './sim/repview';
import type { GameState, Order, Presence, Report, StaffId, StaffMember, SupplierId } from './sim/types';
import ownerImg from './assets/owner.jpg';
import { dayLong, dayName, hhmm, money, stamp } from './ui/format';
import { productIcon } from './ui/icons';
import { nextHint } from './sim/hints';
import { round2 } from './sim/engine';
import { fit, named } from './sim/words';
import { boxesWaiting, goodsList, goodsNeeding, noShelfLine, placeOf, putOnShelves, startWord, unshelved, whereNow, type GoodsRow } from './sim/goods';
import { batchesOf, expiryBadge, lastsUntil, lifeLabel } from './sim/expiry';
import { requestList, requestState, REQUEST_RULE, type ReqRow } from './sim/requests';
import { arrivalPhrase, arrivalShort, clampChoice, dayLabel, defaultChoice, describeJump, hourRange, jumpDelta, MAX_JUMP_DAYS, type JumpChoice } from './sim/timejump';

const SAVE_KEY = 'supermarket-game:save:v1';
type Tab = 'shop' | 'shelves' | 'orders' | 'stock' | 'money';

const REV_KEY = SAVE_KEY + ':rev';
let myRev = 0; // the save number this tab last loaded or wrote
const storedRev = () => { try { return Number(localStorage.getItem(REV_KEY)) || 0; } catch { return 0; } };
let state: GameState = load();
let tab: Tab = 'shop';
let collapsed = false;
let supplier: SupplierId = HOME_SUPPLIER; // whose price list the Orders tab shows
let baskets: Partial<Record<SupplierId, Record<string, number>>> = {}; // an order goes to one supplier, so each has a basket
const basket = (id: SupplierId = supplier) => (baskets[id] ??= {});
const basketLines = (id: SupplierId = supplier) => PRODUCTS.filter((p) => sells(id, p.id)).map((p) => ({ pid: p.id, qty: basket(id)[p.id] ?? 0 }));
let haggle = false; // the bargaining card is open
let craneOpen = false; // the "Crane's Market today" list inside the Shelves tab
let fromCrane = false; // a price editor opened from that list goes back to it
let toastTimer = 0;
let toastUntil = 0;
let lastTick = Date.now();
let pendingReport: Report | null = null;
let overlay: 'none' | 'report' | 'bankrupt' = 'none';
let skipOpen = false;
let jump: JumpChoice = { dayOffset: 1, hour: 7 };
let selSlot: number | null = null;
let shelfCat = 'fresh';
let orderCat = 'fresh';
let buyConfirm = false;
let soEdit: string | null = null;
let soDraft: { pid: string; qty: number; days: number[]; paused: boolean; supplier: SupplierId } | null = null;
let popSlot: number | null = null;
let popOrder: number | null = null;
let shownTab: string | null = null;
let shownSupplier: SupplierId | null = null;
let staffOpen = false; // the Staff view inside the Shop tab
let repOpen = false; // "Your reputation", behind the star at the top
let paying: null | { what: 'order' } | { what: 'coming'; id: number } | { what: 'shelves' } = null; // the "get it now, for a fee" step is open
let payAt = 0; // when it opened: a double tap must not pay
let goConfirm: StaffId | null = null; // the "let go?" step for this person is open
let goAt = 0; // when it opened: a double tap must not confirm it
let shopDraft: string | null = null; // what is typed in the shop name box, kept across re-renders
let placing: string | null = null; // no empty spot for this product: the next tap on a spot gives it that one
let pickedAt = 0; // when a shelf picker opened: a product tapped within a blink of that is a stray tap
let boughtAt = 0; // when a shelf spot was bought: repeated taps right after are ignored
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const $ = (id: string) => document.getElementById(id)!;
const now = () => Date.now() + state.skipMs;

function load(): GameState {
  myRev = storedRev();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const s = migrateSave(JSON.parse(raw));
      if (s) return s;
    }
  } catch { /* fall through */ }
  return fresh();
}
/** A deal struck today and not used yet brings its order back after a reload, so the try is not lost with the basket. */
function restoreBaskets() {
  for (const x of SUPPLIERS) {
    const d = dealToday(state, x.id);
    if (d && (d.open || d.pct > 0) && !basketLines(x.id).some((l) => l.qty > 0)) { baskets[x.id] = { ...d.basket }; supplier = x.id; }
  }
}
function fresh(): GameState { myRev = storedRev(); return newGame((Math.random() * 2 ** 31) | 0, Date.now()); }
// A tab that is not the newest must never overwrite a newer save: it loads that one instead.
let savedJson = ''; // what this tab last wrote or loaded: an unchanged state is never written again
function save() {
  try {
    const stored = storedRev();
    if (saveAction(myRev, stored) === 'adopt') { adoptNewerSave(); return; }
    const json = JSON.stringify(state);
    if (json === savedJson) return; // nothing changed: do not bump the revision, other tabs have nothing to adopt
    savedJson = json;
    myRev = nextRev(myRev, stored);
    localStorage.setItem(SAVE_KEY, json);
    localStorage.setItem(REV_KEY, String(myRev));
  } catch { /* storage full or blocked */ }
}
// Take the newer data but keep what the player is in the middle of (basket, editors, overlays, typed text, scroll).
function adoptNewerSave() {
  const wasOpen = state.opened;
  const existed = soEdit !== null && (state.standing ?? []).some((o) => o.pid === soEdit);
  state = load();
  newWages(state);
  try { savedJson = JSON.stringify(state); } catch { /* ignore */ }
  restoreBaskets();
  const plan = adoptPlan({ soEdit, soExisted: existed, hasShopDraft: shopDraft !== null, shopWasOpen: wasOpen }, state);
  if (plan.resetEditor) { soEdit = null; soDraft = null; }
  if (plan.resetShopDraft) shopDraft = null;
  render();
  if (plan.message) flash(plan.message);
}

// ---------- scene ----------
const scene = new ShopView($('scene'), spotTap, () => { toUnpack(); refresh(); scrollToEl('[data-unpack]'); });
(window as any).__shop = {
  get state() { return state; }, scene, now,
  // test hook: put a customer request at the till
  ask(item: string) { state.questions = [{ id: state.nextQId++, kind: 'req', item, ts: now() }]; refresh(); },
  refresh() { refresh(); },
  show(t: Tab) { tab = t; collapsed = false; resetViews(); refresh(); },
};

function updateScene() {
  const t = now();
  const fill = state.shelves.map((pid) => (pid ? Math.min(1, okStock(state, pid) / PRODUCT_BY_ID[pid].goodDay) : 0));
  const boxes = state.lots.filter((l) => l.boxed).length;
  scene.setShowAll(tab === 'shelves' && !collapsed);
  scene.setSelected(tab === 'shelves' && !collapsed && selSlot !== null ? selSlot : -1);
  scene.update({
    shelves: state.shelves, plan: state.plan, fill, dirt: state.dirt, garbage: state.garbage, boxes, shopName: state.shopName ?? 'Corner Shop', hour: new Date(t).getHours() + new Date(t).getMinutes() / 60, open: isOpenHour(t),
    perHour: isOpenHour(t) ? expectedCustomers(state, t, 'present', false) : 0,
    asking: state.questions.length ? askerLook() : null,
    staff: STAFF.filter((r) => onShift(state, r.id, t)).map((r) => r.id), unpacked: member(state, 'priya')?.done.unpacked ?? 0,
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
// Painted faces for the question card. Known customers keep their own face; anyone else gets the next unused one.
const FACES = import.meta.glob('./art/faces/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const faceUrl = (n: string) => FACES[`./art/faces/${n}.webp`];
const FACE_OF: Record<string, string> = {
  'Ms. Okafor': 'okafor', 'An older gentleman': 'haddad', 'A student': 'jules', 'A regular': 'petrov', 'A woman with a pram': 'lena', 'Someone in a hurry': 'commuter',
};
const FACE_ORDER = ['okafor', 'haddad', 'jules', 'petrov', 'lena', 'commuter'];
const portrait = (who: string) => {
  let f = FACE_OF[who];
  if (!f) { f = FACE_ORDER.find((x) => !Object.values(FACE_OF).includes(x)) ?? FACE_ORDER[Object.keys(FACE_OF).length % FACE_ORDER.length]; FACE_OF[who] = f; }
  return `<img class="portrait" alt="${who}" src="${faceUrl(f)}">`;
};
/** The look (sprite name) of the customer whose question is on the card: the same face as the portrait. */
const askerLook = () => { const v = describe(state, state.questions[0]); portrait(v.who); return FACE_OF[v.who] ?? null; };
/** The face of somebody you work with. Until a painted portrait exists: a neutral stand-in with the first letter of the name, never somebody else's face. */
const staffFace = (id: StaffId, cls = '') => face(id, STAFF_BY_ID[id].name, cls);
const supplierFace = (id: SupplierId, cls = '') => face(SUPPLIER_BY_ID[id].person.toLowerCase(), SUPPLIER_BY_ID[id].person, cls);
const face = (file: string, name: string, cls = '') => {
  const url = faceUrl(file);
  return url ? `<img class="portrait ${cls}" alt="${name}" src="${url}">` : `<div class="portrait sil ${cls}" role="img" aria-label="${name}"><b>${name[0]}</b><svg viewBox="0 0 64 64" fill="#8fa4bd"><circle cx="32" cy="24" r="12"/><path d="M8 64c0-16 10-24 24-24s24 8 24 24z"/></svg></div>`;
};
const ownerPortrait = `<img class="portrait small" alt="You, the owner" src="${ownerImg}">`;
function renderHud() {
  const t = now();
  regenEnergy(state, t);
  const open = isOpenHour(t);
  const e = Math.floor(state.energy + 1e-9);
  const over = e > ENERGY_MAX;
  const od = overdraftDaysLeft(state, t);
  if (hudHeld) return; // a finger is on it: what is under the finger stays in place
  const html = `
    <div class="pill" id="p-cash">${COIN}<span class="big ${state.cash < 0 ? 'neg' : ''}">${money(state.cash, 0)}</span></div>
    <div class="pill ${over ? 'over' : ''}" id="p-energy" aria-label="Energy ${e} of ${over ? ENERGY_EXTRA_MAX : ENERGY_MAX}${over ? ', extra from coffee' : ''}"><div class="eg"><div class="er">${BOLT}<b>${e}/${over ? ENERGY_EXTRA_MAX : ENERGY_MAX}</b></div><div class="bar ${over ? 'extra' : ''}"><i style="width:${Math.round(Math.min(100, (state.energy / ENERGY_MAX) * 100))}%"></i></div></div></div>
    <div class="chip" id="p-clock" aria-label="Shop clock, ${open ? 'open' : 'closed'}. Press and hold for skip ahead."><span class="dot ${open ? 'on' : ''}"></span><span class="ct"><b>${dayName(t).slice(0, 3)} ${hhmm(t)}</b><small>${open ? 'Open' : 'Closed'}</small></span></div>
    <button class="chip rep" id="p-rep" data-act="rep" aria-label="Reputation ${Math.round(state.rep)} of 100. Tap to see why.">${STAR}<b>${Math.round(state.rep)}</b></button>
    ${od !== null ? `<div class="banner red">Overdraft: ${od} day${od === 1 ? '' : 's'} left to get back above $0.</div>` : ''}`;
  if (html !== hudHtml) { hudHtml = html; $('hud').innerHTML = html; } // (looked at every second: untouched as long as it says the same)
}
let hudHtml = '', hudHeld = false;

function bindClockPress() {
  const hud = $('hud');
  let timer = 0;
  const stop = () => clearTimeout(timer);
  hud.addEventListener('pointerdown', (ev) => {
    hudHeld = true;
    if (!(ev.target as HTMLElement).closest('#p-clock')) return;
    timer = window.setTimeout(() => { skipOpen = true; jump = clampChoice(now(), defaultChoice(now())); renderPop(); }, 600);
  });
  for (const e of ['pointerup', 'pointercancel']) { hud.addEventListener(e, stop); window.addEventListener(e, () => setTimeout(() => { hudHeld = false; })); } // (the click comes right after the finger is up)
  hud.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

// ---------- tabs ----------
const ICONS: Record<Tab, string> = {
  shop: '<path d="M4 10h16l-1.5-5h-13zM5 10v9h14v-9M10 19v-5h4v5"/>',
  shelves: '<path d="M4 5v14M20 5v14M4 9h16M4 14h16M4 19h16"/>',
  orders: '<path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/>',
  stock: '<path d="M3 9l9-5 9 5v11H3zM8 20v-6h8v6M3 9h18"/>',
  money: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
};
const TAB_NAMES: Record<Tab, string> = { shop: 'Shop', shelves: 'Shelves', orders: 'Orders', stock: 'Stock', money: 'Money' };

function renderTabs() {
  const badge: Partial<Record<Tab, number>> = {
    shop: (isOpenHour(now()) ? state.questions.length : 0) + (state.staffAsk ? 1 : 0) + boxGroups(state).length,
    stock: goodsNeeding(state, now()),
  };
  $('tabs').innerHTML = (['shop', 'shelves', 'orders', 'stock', 'money'] as Tab[]).map((k) =>
    `<button data-act="tab:${k}" class="${tab === k && !collapsed ? 'on' : ''}" aria-label="${TAB_NAMES[k]}"><svg viewBox="0 0 24 24">${ICONS[k]}</svg>${TAB_NAMES[k]}${badge[k] ? `<span class="dot">${badge[k]}</span>` : ''}</button>`).join('');
}

// ---------- panels ----------
const X_ICON = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const BACK_ICON = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg>`;
const BULB = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>`;
const TREND = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 6-6 4 4 8-9M15 6h6v6"/></svg>`;
const BAG = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0"/></svg>`;
const BOX = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/></svg>`;
const COINS = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M14.500 9c-.5-.9-1.400-1.300-2.500-1.300-1.400 0-2.500.7-2.500 2s1.100 1.800 2.500 2.200 2.600.9 2.600 2.200-1.200 2.100-2.600 2.100c-1.200 0-2.200-.5-2.700-1.500M12 6v1.700M12 16.300V18"/></svg>`;
const STAR = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.400l6.100-.8z"/></svg>`;
const CHECK = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>`;
const PLUS = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`;
const CLOCK = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
const LEAF = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l7-7"/></svg>`;
const HOURGLASS = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/></svg>`;
const REPEAT = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/></svg>`;
const WARN = `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20zM12 10v5M12 18h.01"/></svg>`;

function renderPanel() {
  const p = $('panel');
  p.classList.toggle('collapsed', collapsed);
  p.classList.toggle('tall', tab === 'shelves' || tab === 'orders' || tab === 'stock' || (tab === 'shop' && (staffOpen || repOpen)));
  if (collapsed) { scene.setInset(70); shownTab = null; return; }
  const html = tab === 'shop' ? (staffOpen ? staffPanel() : repOpen ? repPanel() : shopPanel()) : tab === 'shelves' ? shelvesPanel() : tab === 'orders' ? ordersPanel() : tab === 'stock' ? stockPanel() : moneyPanel();
  const view = tab + (tab === 'shelves' && selSlot !== null ? `:pick${selSlot}` : tab === 'shelves' && placing ? ':place' : tab === 'shop' && staffOpen ? ':staff' : tab === 'shop' && repOpen ? ':rep' : tab === 'shelves' && craneOpen ? ':crane' : tab === 'orders' && soEdit ? ':repeat' : tab === 'orders' && haggle ? ':haggle' : '');
  const fresh = shownTab !== view;
  // The entrance plays when a panel, a tab or another view in it opens (another supplier is one, but the list stays where it was scrolled to).
  // Every other redraw (an amount, a price, a day, a filter, an answer, the clock) is without it: new elements under "enter" would start at opacity 0.
  const enters = fresh || shownSupplier !== supplier;
  const keepScroll = fresh ? 0 : p.scrollTop;
  const typing = document.activeElement?.id === 'shopname' ? (document.activeElement as HTMLInputElement) : null;
  const caret = typing ? [typing.selectionStart, typing.selectionEnd] as const : null;
  p.classList.remove('enter');
  p.innerHTML = html;
  p.scrollTop = keepScroll;
  if (caret) { const inp = document.getElementById('shopname') as HTMLInputElement | null; if (inp) { inp.focus({ preventScroll: true }); inp.setSelectionRange(caret[0], caret[1]); } }
  shownTab = view; shownSupplier = supplier;
  if (enters) p.classList.add('enter');
  requestAnimationFrame(() => scene.setInset(p.offsetHeight + 70));
}

const head = (title: string, sub = '', back = '') => `<div class="phead">${back ? `<button class="btn x" data-act="${back}" aria-label="Back">${BACK_ICON}</button>` : ''}<div class="grow"><h2>${title}</h2>${sub ? `<div class="muted">${sub}</div>` : ''}</div><button class="btn x" data-act="close" aria-label="Close ${title} and go back to the shop">${X_ICON}</button></div>`;
/** What you earn on one, at the list price of the supplier it comes from (without a choice: whose goods are sold next). */
const profitEach = (pid: string, cost = listPrice(onOffer(state, pid), pid), short = false) => {
  const v = round2(state.prices[pid] - cost);
  const say = `${v < 0 ? '−' : '+'}${money(Math.abs(v))} profit`;
  return `<span class="chip2 ${v < 0 ? 'lossc' : 'gain'}" ${short ? `role="img" aria-label="${say} each"` : ''}>${say}${short ? '' : ' each'}</span>`;
};
function stockBar(pid: string): string {
  const have = okStock(state, pid), goal = PRODUCT_BY_ID[pid].goodDay;
  const pct = Math.min(100, Math.round((have / goal) * 100));
  const word = have === 0 ? 'Out of stock' : have < goal * 0.3 ? `Low: ${have}` : `${have} in stock`;
  return `<div class="stock"><div class="sbar ${have === 0 ? 'out' : have < goal * 0.3 ? 'low' : ''}" role="img" aria-label="${word}"><i style="width:${pct}%"></i></div><span>${word}</span></div>`;
}
const lifeChip = (pid: string) => `<span class="life">${PRODUCT_BY_ID[pid].lasts === null ? LEAF : CLOCK} ${lifeLabel(pid)}</span>`;
function expBadge(pid: string): string {
  const b = expiryBadge(state, pid, now());
  return b ? `<span class="exp ${b.days === 0 ? 'now' : ''}">${HOURGLASS} ${b.text}</span>` : '';
}
const repeatChip = (pid: string) => {
  const so = liveStanding(state, pid, now());
  return so ? `<span class="chip2 rep">${REPEAT} Repeats · ${standingAt(so, nextRunAfter(now())).qty}</span>` : '';
};

function hintCard(): string {
  const h = nextHint(state, now());
  const btn = h.cta ? `<button class="btn primary slim" data-act="${h.cta.act}">${h.cta.label}</button>` : '';
  return `<div class="hint" role="note"><div class="hico">${BULB}</div><div class="hbody"><div class="hlab">Do this now</div><div class="htext">${h.text}</div></div></div>${btn}`;
}

// ----- customer requests -----
function requestsBlock(): string {
  const t = now();
  const l = requestList(state, t);
  if (!l.open.length && !l.waiting.length && !l.handled.length) return '';
  const when = (ts?: number) => (ts ? `last asked ${dayName(ts)} ${hhmm(ts)}` : '');
  const row = (r: ReqRow, quiet: boolean) => `<div class="req ${quiet ? 'quiet' : ''}"><span class="rico" aria-hidden="true">${r.open ? WARN : CHECK}</span>
    <div class="grow"><b>${r.name}</b> <span class="muted">· ${r.asked} customer${r.asked === 1 ? '' : 's'} asked${r.lastTs ? ' · ' + when(r.lastTs) : ''}</span>
    <div class="rstate">${r.open ? 'Still to do' : r.state === 'onshelf' ? 'Handled' : 'On the way'}: ${r.label}</div></div>
    ${r.action ? `<button class="btn small" data-act="${r.action.act}">${r.action.label}</button>` : ''}</div>`;
  let h = `<h2 class="sec">Customers asked for</h2>`;
  h += l.open.map((r) => row(r, false)).join('');
  if (l.waiting.length || l.handled.length) {
    h += `<div class="grp">Handled or on the way</div>`;
    h += l.waiting.map((r) => row(r, true)).join('');
    h += l.handled.slice(0, 3).map((x) => `<div class="req quiet"><span class="rico" aria-hidden="true">${CHECK}</span><div class="grow"><b>${x.label}</b><div class="rstate muted">${x.asked} asked · ${dayName(x.ts)} ${hhmm(x.ts)}</div></div></div>`).join('');
  }
  h += `<div class="muted rule">${REQUEST_RULE}</div>`;
  return h;
}

function questionCard(): string {
  const q = state.questions[0];
  const v = describe(state, q);
  let status = '';
  if (q.kind === 'req' && q.item) {
    const st = requestState(state, q.item, now());
    const asked = (state.requests[q.item] ?? 0) - (state.reqBase?.[q.item] ?? 0);
    status = `<div class="qstat">${st.state === 'onshelf' ? CHECK : WARN} ${st.label}${asked ? ` · ${asked} asked so far` : ''}</div>`;
  }
  return `<div class="qcard"><div class="qtop">${portrait(v.who)}<div class="qbody"><div class="qwho"><span class="qic">${PERSON}</span> Customer<span class="qname"> · ${v.who}${state.questions.length > 1 ? ` · ${state.questions.length - 1} more waiting` : ''}</span></div><div class="bubble tail">${v.text}</div></div></div>${status}
    ${v.answers.map((a, i) => `<button class="ans a${i}" data-act="ans:${q.id}:${i}"><i class="aico">${ANS_ICONS[i]}</i><span>${a}</span>${CHEV}</button>`).join('')}</div>`;
}

// ----- employees -----
const FACE_ICON = (mood: number) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9.500v.01M15 9.500v.01M8.500 ${mood >= 50 ? '14c1 1.600 2.200 2.300 3.500 2.300s2.500-.7 3.500-2.300' : mood >= 35 ? '15.500h7' : '16.500c1-1.600 2.200-2.300 3.500-2.300s2.500.7 3.500 2.300'}"/></svg>`;
/** Same card as a customer's question, with the employee's face and job. */
function askCard(open: boolean): string {
  const a = state.staffAsk!, d = describeAsk(a);
  if (!d) return '';
  const two = d.answers.length === 2;
  return `<div class="qcard"><div class="qtop">${staffFace(a.who)}<div class="qbody"><div class="qwho"><span class="qic">${PERSON}</span> ${d.job}<span class="qname"> · ${d.who}${open ? '' : ' left a note'}</span></div><div class="bubble tail">${d.text}</div></div></div>
    ${d.answers.map((x, i) => `<button class="ans a${i}" data-act="sans:${a.id}:${i}"><i class="aico">${ANS_ICONS[two && i === 1 ? 2 : i]}</i><span>${x}</span>${CHEV}</button>`).join('')}</div>`;
}
/** The way in, on the Shop tab above the chores: who works here and what it costs, or that nobody does. */
function staffRow(): string {
  const t = now(), team = state.staff ?? [];
  const leaving = team.find((m) => m.notice !== undefined), sad = team.find((m) => m.mood < 35);
  const per = team.reduce((a, m) => a + dayWage(m.id), 0);
  const names = team.map((m) => STAFF_BY_ID[m.id].name).join(', ');
  const sub = !team.length ? 'You do everything yourself. See who you could hire.'
    : `Wages ${money(per, 0)} a day` + (leaving ? ` · ${STAFF_BY_ID[leaving.id].name} leaves after ${lastDay(leaving)}` : sad ? ` · ${STAFF_BY_ID[sad.id].name} is ${moodWord(sad.mood).toLowerCase()}` : team.every((m) => m.from > t) ? ' · start at 07:00' : '');
  return `<h2 class="sec">Staff</h2><div class="row staffrow">${team.length ? `<div class="faces">${team.map((m) => staffFace(m.id, 'mini')).join('')}</div>` : ''}<div class="grow"><b>${team.length ? names : 'Nobody works here yet'}</b><div class="sub">${sub}</div></div>
    <button class="btn small act" data-act="staff">${team.length ? 'Staff' : 'See staff'}</button></div>`;
}
function hiredCard(m: StaffMember): string {
  const t = now(), r = STAFF_BY_ID[m.id], started = m.days > 0;
  const top = `<div class="dtop">${staffFace(m.id, 'mid')}<div class="grow"><b class="nm2">${r.name}</b><div class="sub">${r.job} · costs ${money(dayWage(m.id), 0)} a day</div>
    ${started ? `<div class="moodl ${m.mood < 50 ? 'low' : ''}">${FACE_ICON(m.mood)}<b>${moodWord(m.mood)}</b><span>mood ${Math.round(m.mood)} of 100</span></div>` : `<div class="moodl"><b>${CLOCK} Starts ${m.from - t < 24 * HOUR_MS && new Date(m.from).getDate() === new Date(t).getDate() ? 'today' : 'tomorrow'} at 07:00</b></div>`}</div></div>`;
  if (!started) return `<div class="card stf">${top}<div class="muted" style="margin-top:6px">Paid by days worked, with the weekly bills.</div><button class="btn ghost" data-act="letgo:${m.id}">Call it off</button></div>`;
  const bills = nextBills(state, t), owed = owedTo(m);
  let h = `<div class="card stf ${m.notice !== undefined ? 'leaving' : ''}">${top}
    <div class="sbar ${m.mood < 50 ? 'low' : ''}" role="img" aria-label="Mood ${Math.round(m.mood)} of 100"><i style="width:${Math.max(3, m.mood)}%"></i></div>
    <div class="why">${moodWhy(m, t)} ${paceWord(m.mood)}.</div>`;
  if (m.notice !== undefined) h += `<div class="pausedbox"><div class="grow"><b>${WARN} Gave notice.</b> Last day: ${lastDay(m)}. The mood was very low for three days in a row.</div></div>`;
  h += `<div class="facts"><div>${CHECK}<span>Since the last payday: ${lower(doneLine(m.id, m.done))}</span></div>
    <div>${CLOCK}<span>${owed > 0 ? `Owed for ${m.owed} day${m.owed === 1 ? '' : 's'}: ${money(owed, 0)}. ` : ''}Payday ${bills.inDays === 1 ? 'is tomorrow' : `is ${new Date(t + bills.inDays * DAY_MS).toLocaleDateString('en-US', { weekday: 'long' })}`}, with the bills.</span></div></div>`;
  if (goConfirm === m.id) {
    const others = (state.staff ?? []).filter((o) => o.id !== m.id && o.days > 0).map((o) => STAFF_BY_ID[o.id].name);
    h += `<div class="card confirm"><b>Let ${r.name} go today?</b><div class="sub">${owed > 0 ? `You pay the ${money(owed, 0)} owed now. ` : ''}Your reputation stays the same.${others.length ? ` ${others.join(' and ')} will not like it.` : ''} You can hire ${r.name} again after 7 days.</div>
      <div class="two"><button class="btn" data-act="keep">Keep ${r.name}</button><button class="btn amberline" data-act="letgo:${m.id}">Let go${owed > 0 ? `<span class="en">pay ${money(owed, 0)}</span>` : ''}</button></div></div>`;
  } else h += `<button class="btn ghost" data-act="askgo:${m.id}">Let ${r.name} go</button>`;
  return h + '</div>';
}
const lower = (t: string) => t[0].toLowerCase() + t.slice(1);
function hireCard(id: StaffId): string {
  const t = now(), r = STAFF_BY_ID[id], block = hireBlock(state, t, id), bills = nextBills(state, t);
  const tight = !block && state.cash < r.week + bills.total;
  const today = new Date(t).getHours() < OPEN_HOUR;
  return `<div class="card stf"><div class="dtop">${staffFace(id, 'mid')}<div class="grow"><b class="nm2">${r.name}</b><div class="sub">${r.job}</div><div class="cost"><b>${money(r.week, 0)} a week</b><span>costs ${money(dayWage(id), 0)} a day</span></div></div></div>
    <ul class="does">${r.does.map((d) => `<li>${CHECK}<span>${d}</span></li>`).join('')}</ul>
    <div class="why">${r.nature}</div>
    <div class="why pay">${TREND}<span>Earns the wage back if the shop sells about <b>${money(salesToCover(state, id), 0)} more a day</b>, or if you use the time for something better.</span></div>
    ${tight ? `<div class="why warnl">${WARN}<span>Careful: the next bills are ${money(bills.total, 0)} and you have ${money(state.cash, 0)}.</span></div>` : ''}
    ${block ? `<div class="why warnl">${WARN}<span>${block}</span></div>` : ''}
    <button class="btn primary slim" data-act="hire:${id}" ${block ? 'disabled' : ''}>Hire ${r.name}, from ${today ? 'today' : 'tomorrow'} 07:00</button></div>`;
}
function staffPanel(): string {
  const t = now(), team = state.staff ?? [], per = wagesPerDay(state, t);
  let h = head('Staff', team.length ? (per ? `Wages today: ${money(per, 0)}` : 'Nobody has started yet.') : 'You do everything yourself for now.', 'staffback');
  h += `<div class="helpline">Hiring is free and takes no energy. The wage is paid with the weekly bills, by days worked. <b>Orders, prices and shelves stay your job.</b></div>`;
  if (team.length) h += `<h2 class="sec">Working here</h2>` + team.map(hiredCard).join('');
  const rest = STAFF.filter((r) => !member(state, r.id));
  if (rest.length) h += `<h2 class="sec">${team.length ? 'You could also hire' : 'You could hire'}</h2>` + rest.map((r) => hireCard(r.id)).join('');
  return h;
}

function shopPanel(): string {
  const t = now();
  const open = isOpenHour(t);
  const tot = dayTotals(state);
  let h = '';
  if (!state.opened) {
    h += `<div class="qtop">${ownerPortrait}<div class="qbody"><div class="qwho">${PERSON} You, the owner and cashier</div><div class="bubble">About 10 customers are waiting outside for the opening. Serve them yourself: it costs ${RUSH_COST} energy.</div></div></div>
      <label class="muted" for="shopname">Name your shop (shown on the sign)</label>
      <input id="shopname" maxlength="18" value="${escAttr(shopDraft ?? state.shopName ?? '')}" placeholder="Corner Shop" autocomplete="off">
      <button class="btn primary" data-act="open">Open the doors</button>`;
    return h;
  }
  const hint = nextHint(state, t);
  const customerAsks = open && state.questions.length > 0, staffAsks = !customerAsks && !!state.staffAsk; // one card at a time: a customer goes first
  if (customerAsks) h += questionCard();
  else if (staffAsks) h += askCard(open);
  else h += hintCard();
  if (!customerAsks) h += `<div class="kv"><span>${open ? `Open until ${CLOSE_HOUR}:00` : `Closed. Opens ${String(OPEN_HOUR).padStart(2, '0')}:00`}</span><b>${tot.sales > 0 ? 'Today ' + money(tot.sales) : 'No sales yet today'}</b></div>`;
  if (open && (hint.id !== 'serve' || staffAsks)) {
    const n = rushSize(state, t);
    h += canServe(state, t)
      ? `<div class="card"><div class="bubble sm">${onShift(state, 'tomas', t) ? `Tomás is at the till. Help out and about ${n} more customers get served; it needs` : `About ${n} customers are at the till. You can serve them yourself; it needs`} ${RUSH_COST} energy${state.energy < RUSH_COST ? ` (${energyWait(RUSH_COST)})` : ''}.</div>
        <button class="btn primary" data-act="serve" ${state.energy < RUSH_COST ? 'disabled' : ''}>Serve the queue · ${RUSH_COST} energy</button></div>`
      : `<div class="muted" style="margin:2px 0 8px">You already served the queue this hour.</div>`;
  }
  h += coffeeRow();
  h += staffRow();
  h += `<h2 class="sec">Chores</h2>`;
  const works = (id: StaffId) => { const m = member(state, id); return !!m && m.from <= t; }, gus = works('gus') ? ' · Gus does this' : '';
  h += choreRow('Clean the floors', (state.dirt >= 5 ? `Dirt ${Math.round(state.dirt)}%` : 'Spotless') + gus, state.dirt >= 5, 'clean', 'Clean');
  h += choreRow('Take out the garbage', (state.garbage >= 5 ? `Garbage ${Math.round(state.garbage)}%` : 'Nothing to take out') + gus, state.garbage >= 5, 'garbage', 'Take out');
  const boxes = boxGroups(state);
  for (const g of boxes) { // one row and one tap for everything from one supplier
    const n = g.orders.length, lost = g.orders.map((id) => missing(state.orders.find((o) => o.id === id) ?? {})).filter(Boolean);
    h += `<div data-unpack="${g.supplier}">${choreRow(`Unpack ${n} deliver${n === 1 ? 'y' : 'ies'} from ${SUPPLIER_BY_ID[g.supplier].person}`, `${someOf(g.goods.map((l) => `${l.qty} ${PRODUCT_BY_ID[l.pid].name}`), 8)}. ${lost.map((x) => x + '. ').join('')}${works('priya') ? (open ? 'Priya is on it.' : 'Priya unpacks in the morning.') : 'Cannot be sold until unpacked.'}`, true, `unpack:${g.supplier}`, 'Unpack', g.cost)}</div>`;
  }
  if (!boxes.length) h += `<div class="row"><div class="grow"><b>Deliveries</b><div class="sub">Nothing waiting in boxes.${works('priya') ? ' Priya unpacks what arrives.' : ''}</div></div></div>`;
  h += requestsBlock();
  return h;
}
// ----- "Your reputation", behind the star at the top -----
const ARROW = (d: number) => `<svg class="ico sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d > 0 ? 'M12 20V5M5 12l7-7 7 7' : 'M12 4v15M5 12l7 7 7-7'}"/></svg>`;
const ptsChip = (d: number) => `<span class="rpts ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d ? ARROW(d) : ''}${points(d)}</span>`;
const fromTo = (a: number, b: number) => { const f = (v: number) => String(Math.round(v * 10) / 10); return `<span class="ft">${f(a)} → ${f(b)}</span>${ptsChip(b - a)}`; };
function repRow(r: RepRow): string {
  const a = r.action, tired = a?.energy !== undefined && state.energy + 1e-9 < a.energy;
  return `<div class="rrow">${ptsChip(r.pts)}<div class="grow"><b>${r.title}</b>${r.text ? `<div class="sub">${r.text}${tired ? ` Needs ${a!.energy} energy, ${energyWait(a!.energy!)}.` : ''}</div>` : ''}</div>${a
    ? `<button class="btn small act" data-act="${a.act}" ${tired ? 'disabled' : ''}>${a.label}${a.energy !== undefined ? `<span class="en">${a.energy} energy</span>` : ''}</button>` : ''}</div>`;
}
function repPanel(): string {
  const t = now(), e = repEffect(state), v = tonightView(state, t), v0 = Math.round(state.rep), since = state.repSince ?? [];
  let h = head('Your reputation', 'What people say about your shop', 'repback');
  h += `<div class="card repv"><div class="rv">${STAR}<b>${v0}</b><span>of 100</span></div><div class="sbar teal" role="img" aria-label="${v0} of 100"><i style="width:${v0}%"></i></div><div class="sub">${e.text}</div></div>`;
  const today = `<h2 class="sec">If you closed now</h2>`;
  if (v.state === 'open') {
    h += `<div class="rhead">${today}${fromTo(v.from, v.to)}</div>`;
    h += `<div class="sub rnote">${v.early ? `Too early to judge the shelves and the prices: only ${v.customers} customer${v.customers === 1 ? '' : 's'} so far. These points can still change a lot.` : `The day is counted at 22:00, an hour after closing: all ${v.customers} customers so far and everyone still to come.`}</div>`;
    h += v.rows.map(repRow).join('') + (v.note ? `<div class="sub rnote">${v.note}</div>` : '');
  } else h += today + `<div class="sub rnote">${v.state === 'done' ? 'Today is counted already: see below. The next list starts when the first customers come in tomorrow.' : 'Nobody has come in yet today, so there is nothing to count. The list fills up with the first customers.'}</div>`;
  if (state.repLast) {
    const c = closingView(state.repLast);
    h += `<div class="rhead"><h2 class="sec">Last closing, ${dayName(c.ts)}</h2>${fromTo(c.from, c.to)}</div>`;
    h += c.rows.length ? c.rows.map(repRow).join('') : `<div class="sub rnote">Nothing raised or lowered it.</div>`;
    if (c.note) h += `<div class="sub rnote">${c.note}</div>`;
  } else h += `<h2 class="sec">Last closing</h2><div class="sub rnote">The first list comes after the next closing: at 22:00, an hour after the shop closes.</div>`;
  if (since.length) h += `<h2 class="sec">${state.repLast ? 'Since then' : 'Your answers'}</h2>` + since.map((a) => repRow({ id: a.k, pts: a.d, title: answerLine(a), text: `${dayName(a.ts)} ${hhmm(a.ts)}` })).join('');
  return h;
}

function energyWait(cost: number): string {
  const m = minutesUntilEnergy(state, now(), cost);
  return m >= 120 ? `about ${Math.round(m / 60)} hours to go` : `${m} min to go`;
}
/** "Bread, Milk, Eggs and 2 more" */
const someOf = (l: string[], max: number) => (l.length > max + 1 ? `${l.slice(0, max).join(', ')} and ${l.length - max} more` : l.join(', '));
function choreRow(title: string, sub: string, enabled: boolean, act: string, verb: string, cost = CHORE_COST): string {
  const need = state.energy + 1e-9 < cost;
  return `<div class="row"><div class="grow"><b>${title}</b><div class="sub">${sub}${enabled && need ? ` · needs ${cost} energy, ${energyWait(cost)}` : ''}</div></div>
    <button class="btn small act" data-act="${act}" ${enabled && !need ? '' : 'disabled'}>${enabled ? verb : 'Done'}${enabled ? `<span class="en">${cost} energy</span>` : ''}</button></div>`;
}
function coffeeRow(): string {
  const left = coffeesLeft(state);
  const full = state.energy >= ENERGY_EXTRA_MAX - 1e-9;
  const poor = state.cash < COFFEE_PRICE;
  const why = left <= 0 ? 'No more coffee today' : full ? 'You are fully awake' : poor ? `Not enough cash (${money(COFFEE_PRICE, 0)})` : '';
  return `<div class="row coffee"><div class="grow"><b>Coffee corner</b><div class="sub">${why ? why + ' · ' : ''}+${COFFEE_ENERGY} energy, can go up to ${ENERGY_EXTRA_MAX} · ${left} left today</div></div>
    <button class="btn small act teal" data-act="coffee" ${why ? 'disabled' : ''}>Coffee<span class="en">${money(COFFEE_PRICE, 0)} · +${COFFEE_ENERGY}</span></button></div>`;
}

// ----- chips -----
function catChips(active: string, act: string, counts: Record<string, number> = {}, cats = CATEGORIES): string {
  const all = [{ id: 'all', name: 'All' }, ...cats];
  return `<div class="chips2" role="tablist">${all.map((c) => `<button role="tab" aria-selected="${active === c.id}" class="cc ${active === c.id ? 'on' : ''}" data-act="${act}:${c.id}">${c.name}${counts[c.id] ? `<span class="n">${counts[c.id]}</span>` : ''}</button>`).join('')}</div>`;
}

// ----- shelves: view A = the spots, view B = pick a product for one spot -----
function spotTile(i: number): string {
  const pid = state.plan[i];
  const changed = state.plan[i] !== state.shelves[i];
  const rep = pid && liveStanding(state, pid, now()) ? `<span class="rbadge" aria-label="Repeat order set">${REPEAT}</span>` : '';
  const inner = pid
    ? `${productIcon(pid)}<span class="nm">${PRODUCT_BY_ID[pid].name}</span>`
    : `<span class="plus">${PLUS}</span><span class="nm">Empty</span>`;
  const isNew = i >= state.shelves.length, none = !!pid && !changed && okStock(state, pid) === 0, word = none ? (boxedStock(state, pid) ? 'In boxes' : 'Sold out') : '';
  return `<button class="spot ${pid ? '' : 'empty'} ${popSlot === i ? 'pop' : ''}" data-act="${placing ? 'swap' : 'spot'}:${i}" aria-label="Shelf ${i + 1}: ${pid ? PRODUCT_BY_ID[pid].name : 'empty'}. ${placing ? `Tap to put ${PRODUCT_BY_ID[placing].name} here.` : word ? `${word}. Tap to get more.` : 'Tap to choose a product.'}">
    <span class="no">${i + 1}</span>${rep}${inner}${word ? `<span class="so">${word}</span>` : ''}${isNew ? '<span class="new">07:00</span>' : changed && pid ? '<span class="new">New</span>' : ''}</button>`;
}

function addSpotTile(): string {
  const cost = nextSpotCost(state);
  if (cost === null) return `<div class="spot full" aria-label="All ${MAX_SLOTS} spots bought"><span class="nm">Max ${MAX_SLOTS} spots</span></div>`;
  const can = state.cash >= cost;
  return `<button class="spot add ${can ? '' : 'cant'}" data-act="addspot" aria-label="Add shelf spot for ${money(cost, 0)}${can ? '' : ', not enough cash yet'}">
    <span class="plus">${PLUS}</span><span class="nm">Shelf spot</span><span class="price">${money(cost, 0)}</span><span class="why">${can ? 'Tap to buy' : 'Not enough cash'}</span></button>`;
}

function shelvesPanel(): string {
  return selSlot !== null ? pickPanel(selSlot) : craneOpen ? cranePanel() : spotsPanel();
}

function spotsPanel(): string {
  const n = state.plan.length;
  const empties = state.plan.filter((x) => !x).length;
  const changed = state.plan.some((x, i) => x !== state.shelves[i]);
  if (placing) {
    const name = PRODUCT_BY_ID[placing].name;
    return head(`A shelf for ${name}`, empties ? `Tap the spot ${fit(placing, 'it', 'they')} should have.` : `All spots are full. Tap the one ${fit(placing, 'it', 'they')} should take.`, 'placeno')
      + `<div class="helpline">${fit(placing, 'It starts', 'They start')} ${startWord(state, now())}. What stands there now goes to the back room.</div>`
      + `<div class="spots">${Array.from({ length: n }, (_, i) => spotTile(i)).join('')}</div><div class="sticky"><button class="btn ghost" data-act="placeno">Not now</button></div>`;
  }
  let h = head('Your shelves', changed ? 'Changes start at 07:00. Prices change at once.' : 'This is what sells from 07:00 tomorrow.');
  h += waitingCard() || `<div class="helpline" aria-live="polite">${empties ? `${empties} empty spot${empties === 1 ? '' : 's'}. Tap a spot to choose what goes there.` : 'All spots are full. Tap a spot to change it.'}</div>`;
  h += craneRow();
  h += `<div class="spots">${Array.from({ length: n }, (_, i) => spotTile(i)).join('')}${addSpotTile()}</div>`;
  // The confirm floats over the bottom bar (no layout change), so the tiles never move under a finger.
  const cost = nextSpotCost(state);
  const confirm = buyConfirm && cost !== null ? `<div class="card confirm ovl"><b>Add shelf spot ${n + 1} for ${money(cost, 0)}?</b><div class="sub">It starts working tomorrow at 07:00. You have ${money(state.cash, 0)}.</div>
      <div class="two"><button class="btn primary" data-act="buyspot">Buy for ${money(cost, 0)}</button><button class="btn ghost" data-act="buycancel">Not now</button></div></div>` : payCard();
  h += `<div class="sticky"><button class="btn primary" data-act="close" ${confirm ? 'tabindex="-1" aria-hidden="true"' : ''}>Done${empties ? `: ${empties} spot${empties === 1 ? '' : 's'} still empty` : ': shelves are set'}</button>${confirm}</div>`;
  return h;
}

/** "Shelf 3: Rice instead of Bread" */
const changeLine = (c: { slot: number; from: string | null; to: string | null; isNew: boolean }) => {
  const nm = (p: string) => PRODUCT_BY_ID[p].name;
  return `Shelf ${c.slot + 1}${c.isNew ? ' (new)' : ''}: ${c.to ? nm(c.to) + (c.from ? ` instead of ${nm(c.from)}` : '') : c.from ? `${nm(c.from)} ${fit(c.from, 'comes', 'come')} off` : 'still empty'}`;
};
/** What waits for 07:00, and the quiet way to have it now, for a fee. Waiting stays free and stays the normal way. */
function waitingCard(): string {
  const t = now(), c = shelfChanges(state, t);
  if (!c.list.length) return '';
  const offer = isOpenHour(t) && !c.soon && c.sells;
  const say = c.soon ? 'It is 07:00: they are going up now.' : `${c.list.length === 1 ? 'It starts' : 'They start'} at 07:00, for free.${offer || !isOpenHour(t) ? '' : ` Nothing new goes on sale with ${c.list.length === 1 ? 'it' : 'them'}, so there is no need to hurry.`}`;
  return `<div class="card waiting" aria-live="polite"><b>${c.list.length === 1 ? 'One change is' : `${c.list.length} changes are`} waiting</b>
    <ul>${someLines(c.list.map(changeLine), 3)}</ul><div class="sub">${say}</div>
    ${offer ? `<button class="btn ghost" data-act="askpay:shelves">Change the shelves now · ${money(SHELVES_NOW, 0)}</button>` : ''}</div>`;
}
const someLines = (l: string[], max: number) => (l.length > max + 1 ? [...l.slice(0, max), `and ${l.length - max} more`] : l).map((x) => `<li>${x}</li>`).join('');

// ----- get it now, for a fee: one step to confirm, for a new order, one on the way, or the shelves -----
function payCard(): string {
  if (!paying) return '';
  const t = now(), notes: string[] = [], lines: string[] = [], closed = !isOpenHour(t);
  const row = (a: string, b: string) => `<div class="kv"><span>${a}</span><b>${b}</b></div>`;
  const say = (x: string) => `<div class="warnl">${WARN}<span>${x}</span></div>`;
  const nm = (p: string) => PRODUCT_BY_ID[p].name;
  let title = '', pay = 0, no = 'Not now';
  if (paying.what === 'shelves') {
    const c = shelfChanges(state, t);
    if (!c.list.length || closed || c.soon || !c.sells) { paying = null; return ''; }
    title = 'Change the shelves now?'; pay = SHELVES_NOW; no = 'Wait, free at 07:00';
    lines.push(`<ul>${someLines(c.list.map(changeLine), 4)}</ul>`, row('Fee for changing them now', money(pay, 0)));
    for (const x of c.list) if (x.to && !state.shelves.includes(x.to) && okStock(state, x.to) === 0) {
      const g = boxGroups(state).find((y) => y.goods.some((l) => l.pid === x.to));
      notes.push(g ? `${nm(x.to)} ${fit(x.to, 'is', 'are')} still in boxes. Unpack ${fit(x.to, 'it', 'them')} first (${g.cost} energy), or shelf ${x.slot + 1} stays empty.` : `You have no ${nm(x.to)}: shelf ${x.slot + 1} stays empty until some comes.`);
    }
  } else {
    const coming = paying.what === 'coming' ? state.orders.find((o) => o.id === (paying as { id: number }).id && !o.arrived && o.arriveTs > t) : undefined;
    const goods = coming ? coming.lines : basketLines().filter((l) => l.qty > 0), sup = coming ? supplierOf(coming) : supplier;
    if (!goods.length) { paying = null; return ''; }
    const q = orderQuote(goods, sup, state), fee = coming ? orderNowFee(coming) : nowFee(sup, goods), risk = coming ? coming.shortRisk ?? 0 : shortRisk(sup, q.deal > q.size ? q.pct : 0);
    title = coming ? `Get delivery #${coming.id} now?` : 'Get this order now?';
    pay = round2(fee + (coming ? 0 : q.total));
    lines.push(coming ? row('Goods', 'already paid') : row(`Goods${q.pct ? ` (−${q.pct}%)` : ''}`, money(q.total)), row('Fee for getting it now', money(fee)));
    if (!coming) lines.push(row('Together', money(pay)));
    if (risk) notes.push(`About ${oneIn(risk)} ${comes(risk)} 10 to 30% short, also this way. Missing goods are paid back, and the fee counts only what came.`);
    const off = goods.map((l) => l.pid).filter((p) => !state.shelves.includes(p)), later = off.filter((p) => state.plan.includes(p)), never = off.filter((p) => !state.plan.includes(p));
    if (never.length) notes.push(`Not on a shelf, so it cannot be sold yet: ${someOf(never.map(nm), 3)}.`);
    if (later.length) notes.push(`On a shelf from 07:00: ${someOf(later.map(nm), 3)}.`);
    if (closed) {
      const opens = nextOpening(t), by = coming ? coming.arriveTs : Math.max(...goods.map((l) => arrivesAt(t, sup, l.pid)));
      notes.push(`The shop is closed: nothing sells before 07:00.${by <= opens ? ' The normal delivery is there by then, without a fee.' : ''}`);
    }
  }
  return `<div class="card confirm ovl paycard" role="dialog" aria-label="${title}"><b>${title}</b>${lines.join('')}${notes.map(say).join('')}<div class="sub">You have ${money(state.cash)}.</div>
    <div class="two"><button class="btn primary" data-act="paynow">Pay ${money(pay, pay % 1 ? 2 : 0)}</button><button class="btn ghost" data-act="payno">${no}</button></div></div>`;
}
const nextOpening = (t: number) => { const d = new Date(t); if (d.getHours() >= OPEN_HOUR) d.setDate(d.getDate() + 1); return d.setHours(OPEN_HOUR, 0, 0, 0); };

function pickCard(p: (typeof PRODUCTS)[number], slot: number): string {
  const at = state.plan.indexOf(p.id);
  const here = at === slot;
  return `<button class="pcard ${here ? 'sel' : ''}" data-act="place:${slot}:${p.id}" aria-label="${p.name}${at >= 0 ? ', now on shelf ' + (at + 1) : ''}. Put on shelf ${slot + 1}">
    ${productIcon(p.id)}<b>${p.name}</b>${lifeChip(p.id)}${profitEach(p.id)}${stockBar(p.id)}${expBadge(p.id)}
    ${at >= 0 ? `<span class="onshelf">${CHECK} ${here ? 'Here now' : 'Shelf ' + (at + 1)}</span>` : ''}${repeatChip(p.id)}</button>`;
}

/** A product that is sold out: the short way to more of it. It only opens the order, it never buys. */
function moreRow(pid: string): string {
  if (okStock(state, pid) > 0) return '';
  const t = now(), box = boxGroups(state).find((g) => g.goods.some((l) => l.pid === pid)), coming = comingWith(pid);
  const word = box ? 'Still in boxes' : state.shelves.includes(pid) ? 'Sold out' : 'None in stock';
  return `<div class="morerow"><div class="grow"><b>${word}</b><div class="sub">${box ? 'Unpack it to sell it.' : coming ? `More arrives ${arrivalShort(t, coming.arriveTs)}.` : 'Nothing is on the way.'}</div></div>${box
    ? `<button class="btn small act" data-act="unpack:${box.supplier}" ${state.energy + 1e-9 < box.cost ? 'disabled' : ''}>Unpack<span class="en">${box.cost} energy</span></button>` : `<button class="btn small" data-act="getmore:${pid}">Get more now</button>`}</div>`;
}
const comingWith = (pid: string) => state.orders.filter((o) => !o.arrived && o.lines.some((l) => l.pid === pid)).sort((a, b) => a.arriveTs - b.arriveTs)[0];

function pickPanel(slot: number): string {
  const cur = state.plan[slot];
  const counts: Record<string, number> = {};
  let h = head(`Shelf ${slot + 1}`, cur ? `${PRODUCT_BY_ID[cur].name} ${fit(cur, 'goes', 'go')} here. Pick another to swap.` : 'Empty. Pick a product to put here.', 'spotback');
  if (cur) {
    const p = PRODUCT_BY_ID[cur];
    h += `<div class="card detail"><div class="dtop">${productIcon(cur, 'big')}<div class="grow"><b>${p.name}</b><div class="sub">You pay ${money(listPrice(onOffer(state, cur), cur))} each${onOffer(state, cur) === HOME_SUPPLIER ? '' : ` at ${SUPPLIER_BY_ID[onOffer(state, cur)].name}`}</div>${profitEach(cur)}</div></div>
      <div class="priceRow"><span>You sell at</span><div class="step"><button class="btn small" data-act="price:${cur}:-0.1" aria-label="Lower price by 10 cents">−</button><span class="v">${money(state.prices[cur])}</span><button class="btn small" data-act="price:${cur}:0.1" aria-label="Raise price by 10 cents">+</button></div></div>
      ${moreRow(cur)}${craneLine(cur)}
      <button class="btn ghost" data-act="clearSlot:${slot}">Take it off shelf ${slot + 1}</button></div>`;
  }
  for (const p of PRODUCTS) if (state.plan.includes(p.id)) counts[p.cat] = (counts[p.cat] ?? 0) + 1;
  h += catChips(shelfCat, 'scat', counts);
  h += `<div class="pgrid">${PRODUCTS.filter((p) => shelfCat === 'all' || p.cat === shelfCat).map((p) => pickCard(p, slot)).join('')}</div>`;
  return h;
}

// ----- Crane's Market, the shop across the street: his price beside each price editor, and one list -----
const craneFace = (cls = '') => face('crane', 'Vic Crane', cls);
const standWord = (c: { diff: number; stand: Stand }) => (c.stand === 'same' ? 'About the same' : `${money(Math.abs(c.diff))} ${c.stand}`);
const standChip = (pid: string) => { const c = compare(state, pid); return `<span class="chip2 ${c.stand === 'dearer' ? 'over' : c.stand === 'cheaper' ? 'under' : ''}">${c.stand === 'same' ? '=' : c.stand === 'dearer' ? '▲' : '▼'} ${standWord(c)}</span>`; };
/** Beside the price editor: his price, the difference, and about what it does. */
function craneLine(pid: string): string {
  const c = compare(state, pid), d = demand(state, pid), part = Math.round((d.toCrane / Math.max(1e-9, d.want + d.toCrane)) * 100);
  const quality = onOffer(state, pid) === 'greenway' && c.stand === 'dearer' && part < 1;
  const say = part >= 1 ? `About ${part}% of these sales go to him.` : quality ? 'Better food: customers accept it.' : c.stand === 'cheaper' ? 'You win a few customers from him.' : 'Nobody crosses the street for that.';
  return `<div class="cline">${craneFace('mini')}<div class="grow"><div class="ct1">Crane's Market: <b>${money(c.crane)}</b></div><div class="ct2">${c.stand === 'same' ? 'About the same as yours.' : `You are ${standWord(c)}.`} ${say}</div></div></div>`;
}
const sellingNow = () => PRODUCTS.map((p) => p.id).filter((id) => state.shelves.includes(id) || state.plan.includes(id));
/** The way in, on top of the shelves: that is where the prices are set. */
function craneRow(): string {
  const mine = sellingNow().map((id) => compare(state, id).stand), n = (x: Stand) => mine.filter((y) => y === x).length;
  return `<button class="cranerow" data-act="crane">${craneFace('mini')}<div class="grow"><b>Crane's Market today</b><div class="sub">${mine.length ? `You are dearer on ${n('dearer')}, cheaper on ${n('cheaper')} of ${mine.length}` : 'See what he charges'}</div></div>${CHEV}</button>`;
}
function cranePanel(): string {
  const rank: Record<Stand, number> = { dearer: 0, same: 1, cheaper: 2 }, mine = sellingNow().map((id) => ({ id, c: compare(state, id) })).sort((a, b) => rank[a.c.stand] - rank[b.c.stand] || b.c.pct - a.c.pct);
  const rest = PRODUCTS.filter((p) => !mine.some((m) => m.id === p.id));
  let h = head(`Crane's Market today`, 'The bigger shop across the street', 'craneback');
  h += `<div class="qcard"><div class="qtop">${craneFace()}<div class="qbody"><div class="qwho"><span class="qic">${PERSON}</span> Vic Crane<span class="qname"> · owner</span></div><div class="bubble tail">${craneRemark(state)}</div></div></div></div>`;
  h += `<div class="helpline">Clearly dearer than he is: some of your customers buy it there. A clean shop and a good reputation keep most of them. He changes some prices every few days.</div>`;
  if (mine.length) h += `<h2 class="sec">On your shelves</h2>` + mine.map(({ id, c }) => `<button class="crow" data-act="crprice:${id}" aria-label="${PRODUCT_BY_ID[id].name}: you ${money(state.prices[id])}, Crane ${money(c.crane)}. ${standWord(c)}. Tap to change your price.">${productIcon(id)}<div class="grow"><b>${PRODUCT_BY_ID[id].name}</b><div class="sub"><span class="nw">You ${money(state.prices[id])}</span><span class="nw">Crane ${money(c.crane)}</span></div></div>${standChip(id)}${CHEV}</button>`).join('');
  if (rest.length) h += `<h2 class="sec">Only at his shop</h2><div class="card crest">${rest.map((p) => `<div class="kv"><span>${p.name}</span><b>${money(compare(state, p.id).crane)}</b></div>`).join('')}</div>`;
  return h;
}

// ----- orders -----
const pctWord = (n: number) => `about ${Math.abs(n)}% ${n < 0 ? 'less' : 'more'} than normal`;
const oneIn = (risk: number) => (risk <= 0.27 ? '1 delivery in 4' : risk <= 0.36 ? '1 delivery in 3' : '2 deliveries in 5');
const comes = (risk: number) => (oneIn(risk).startsWith('1 ') ? 'comes' : 'come');
const TAGS: Record<SupplierId, string> = { hillside: 'On time', dockside: 'Cheap, slow', greenway: 'Better, dearer' };
function supplierPicker(on: SupplierId, act: string, ids: SupplierId[], tag: (id: SupplierId) => string): string {
  return `<div class="sups" role="tablist" style="grid-template-columns:repeat(${ids.length}, minmax(0, 1fr))">${ids.map((id) => `<button role="tab" class="sup ${id === on ? 'on' : ''}" aria-selected="${id === on}" data-act="${act}:${id}" aria-label="${SUPPLIER_BY_ID[id].person}, ${SUPPLIER_BY_ID[id].name}: ${tag(id)}">${supplierFace(id, 'mini')}<b>${SUPPLIER_BY_ID[id].person}</b><span>${tag(id)}</span></button>`).join('')}</div>`;
}
function tieLine(id: SupplierId): string {
  const k = tie(state, id);
  return `<div class="moodl ${k.rel < 45 ? 'low' : ''}">${FACE_ICON(k.rel)}<b>${tieWord(k)}</b>${k.why.length ? `<span>${tieWhy(k, now())}</span>` : ''}</div>`;
}
function supplierCard(id: SupplierId): string {
  const x = SUPPLIER_BY_ID[id], t = now(), fresh = arrivesAt(t, id, 'bread'), other = arrivesAt(t, id, 'water');
  const f = Math.round((x.factor.fresh - 1) * 100), o = Math.round((x.factor.other - 1) * 100);
  const facts = [
    `${CLOCK}<span>${x.cats ? `Arrives <b>${arrivalPhrase(t, fresh)}</b>` : `Fresh food arrives <b>${arrivalPhrase(t, fresh)}</b>, the rest <b>${arrivalPhrase(t, other)}</b>`}</span>`,
    f === o ? `${COINS}<span>Prices ${pctWord(f)}${x.cats ? ', fresh food and dairy only' : ''}</span>` : `${COINS}<span>Goods that keep ${pctWord(o)}, fresh food ${pctWord(f)}</span>`,
  ];
  if (f === 0 && o === 0) facts.pop(); // (said with the volume discount below)
  if (shortRisk(id)) facts.push(`${WARN}<span>About <b>${oneIn(shortRisk(id))}</b> ${comes(shortRisk(id))} 10 to 30% short. You get the money back for it, not the goods.</span>`);
  if (id === 'greenway') facts.push(`${STAR.replace('"ico"', '"ico sm"')}<span>Better food: customers accept a price about 12% higher and buy a little more of it.</span>`);
  return `<div class="card supc"><div class="facts">${facts.map((y) => `<div>${y}</div>`).join('')}</div>${tieLine(id)}</div>`;
}
/** The bargaining card: same look as a customer's question. One try a day with each supplier; it is spent when you ask. */
function hagglePanel(): string {
  const x = SUPPLIER_BY_ID[supplier], gross = grossOf(supplier, basketLines()), d = dealToday(state, supplier), list = sizePct(supplier, gross);
  let h = head(`Talk to ${x.person}`, `Your order: ${money(gross)} at list price`, 'hagback');
  const card = (say: string, more: string) => `<div class="qcard"><div class="qtop">${supplierFace(supplier)}<div class="qbody"><div class="qwho"><span class="qic">${PERSON}</span> Supplier<span class="qname"> · ${x.person}</span></div><div class="bubble tail">${say}</div></div></div>${more}</div>`;
  const risk = (pct: number) => (supplier === 'dockside' && shortRisk(supplier, pct) > shortRisk(supplier) ? `At ${pct}% off, about <b>${oneIn(shortRisk(supplier, pct))}</b> ${comes(shortRisk(supplier, pct))} short instead of 1 in 4.` : '');
  if (!d) {
    if (askBlock(state, supplier, gross)) { haggle = false; return ordersPanel(); }
    h += card(opener(state, supplier), ASKS.map((a, i) => `<button class="ans a${i}" data-act="ask:${a}" ${a <= list ? 'disabled' : ''}><i class="aico pc">${a}%</i><span>${ASK_WORDS[a]}: ${a}% off<small>${a <= list ? `you already get ${list}% for the size` : `saves ${money((gross * a) / 100)}`}</small></span>${CHEV}</button>`).join(''));
    h += `<div class="card">${tieLine(supplier)}<div class="facts"><div>${CLOCK}<span>One try a day with ${x.person}, free. It is spent when you ask.</span></div>
      <div>${BOX}<span>What counts: the size of the order, and how regularly you buy here.</span></div>
      ${supplier === 'dockside' ? `<div>${WARN}<span>More than 4% off makes a short delivery more likely: about ${oneIn(shortRisk(supplier, 8)).replace(/deliver\w+ /, '')} at 8%, ${oneIn(shortRisk(supplier, 12)).replace(/deliver\w+ /, '')} at 12%.</span></div>` : ''}
      ${list ? `<div>${COINS}<span>You already get ${list}% for the size. The two do not add up: the better one counts.</span></div>` : ''}</div>
      <button class="btn ghost" data-act="hagback">Not now</button></div>`;
    return h;
  }
  const off = money((gross * d.pct) / 100);
  if (d.open) return h + card(d.line, `<div class="qstat">${WARN} Offer: ${d.pct}% off, that saves ${off}</div>
    <button class="ans a0" data-act="deal:take"><i class="aico pc">${d.pct}%</i><span>Take ${d.pct}%</span>${CHEV}</button><button class="ans a2" data-act="deal:leave"><i class="aico">${ANS_ICONS[2]}</i><span>Leave it, ${list ? `keep the ${list}% for the size` : 'pay the list price'}</span>${CHEV}</button>`)
    + (risk(d.pct) ? `<div class="helpline">${risk(d.pct)}</div>` : '');
  const got = d.pct > 0;
  return h + card(d.line, `<div class="qstat">${got ? CHECK : WARN} ${got ? `${d.pct}% off, that saves ${off}` : 'No discount from talking today'}</div>`)
    + `<div class="helpline">${got ? `It holds today, for one order of ${money(d.min, 0)} or more. ${risk(d.pct)}` : `You can still order${list ? ` with the ${list}% for the size` : ' at the list price'}. ${x.person} will talk again tomorrow.`}</div>
    <button class="btn primary" data-act="hagback">Back to the order</button>`;
}
/** "8 Bread, 3 Milk missing, $12.40 paid back" */
const missing = (o: { short?: Order['short'] }) => (o.short ? `${o.short.lines.map((l) => `${l.qty} ${PRODUCT_BY_ID[l.pid].name}`).join(', ')} missing, ${money(o.short.refund)} paid back` : '');

function standingEditor(pid: string): string {
  const p = PRODUCT_BY_ID[pid];
  const so = findStanding(state, pid);
  const t = now();
  const from = nextRunAfter(t);
  const d = soDraft?.pid === pid ? soDraft : { ...standingDraft(so, t), pid };
  const { qty, days, paused, supplier: sup } = d, x = SUPPLIER_BY_ID[sup];
  const arrive = arrivesAt(from, sup, pid);
  const names = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const every = days.length === 7;
  const exists = !!liveStanding(state, pid, t);
  const pausedBox = exists && paused ? `<div class="pausedbox" role="status"><div class="grow"><b>Paused</b><div class="sub">Nothing is bought until you resume. Saving a change keeps it paused.</div></div><button class="btn small" data-act="soresume:${pid}">Resume</button></div>` : '';
  return `<div class="card editor"><div class="dtop">${productIcon(pid, 'big')}<div class="grow"><b>Repeat order: ${p.name}</b><div class="sub">${x.name} · ${money(listPrice(sup, pid))} each, no discount</div></div></div>${pausedBox}
    <div class="muted" style="margin:8px 0 4px">Who delivers it</div>
    ${supplierPicker(sup, 'sosup', SUPPLIERS.filter((y) => sells(y.id, pid)).map((y) => y.id), (id) => `${money(listPrice(id, pid))} each`)}
    <div class="priceRow"><span>Amount each run</span><div class="step"><button class="btn small" data-act="soq:-5" aria-label="5 fewer" ${qty <= 5 ? 'disabled' : ''}>−5</button><span class="v">${qty}</span><button class="btn small" data-act="soq:5" aria-label="5 more">+5</button></div></div>
    <div class="muted" style="margin:6px 0 4px">Which days</div>
    <div class="days"><button class="dchip wide ${every ? 'on' : ''}" data-act="sod:all" aria-pressed="${every}">Every day</button>
      ${order.map((d) => `<button class="dchip ${days.includes(d) ? 'on' : ''}" data-act="sod:${d}" aria-pressed="${days.includes(d)}" aria-label="${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}">${names[d]}</button>`).join('')}</div>
    <div class="facts"><div>${CLOCK}<span>Placed at 06:00 and paid then: <b>${money(standingCostPerRun(pid, qty, sup))}</b> a run</span></div>
      <div>${CLOCK}<span>First run ${arrivalPhrase(t, from)}. Arrives ${arrivalPhrase(t, arrive)}.</span></div>
      ${lastsUntil(pid, arrive) ? `<div>${HOURGLASS}<span>${lastsUntil(pid, arrive)}</span></div>` : `<div>${LEAF}<span>Long life</span></div>`}
      ${shortRisk(sup) ? `<div>${WARN}<span>About ${oneIn(shortRisk(sup))} ${comes(shortRisk(sup))} 10 to 30% short. You get the money back for it.</span></div>` : ''}
      <div class="muted">If cash is short on the day, that run is skipped. Changes start at the next run.</div></div>
    <button class="btn primary" data-act="sosave" ${days.length ? '' : 'disabled'}>${exists ? 'Save change' : 'Start repeating'}</button>
    <div class="two">${exists ? `<button class="btn ghost" data-act="socancel:${pid}">Cancel repeat order</button>` : ''}<button class="btn ghost" data-act="soclose">Close</button></div></div>`;
}

function standingSection(): string {
  const list = (state.standing ?? []).filter((o) => !standingAt(o, nextRunAfter(now())).cancelled);
  const t = now();
  if (!list.length && !(state.standingLog ?? []).length) return '';
  let perDay = 0;
  let h = `<h2 class="sec">${REPEAT} Repeat orders</h2>`;
  for (const o of list) {
    const eff = standingAt(o, nextRunAfter(t));
    const cost = standingCostPerRun(o.pid, eff.qty, eff.supplier);
    perDay += (cost * eff.days.length) / 7;
    const nr = nextStandingRun(o, t);
    const dnames = eff.days.length === 7 ? 'Every day' : [1, 2, 3, 4, 5, 6, 0].filter((d) => eff.days.includes(d)).map((d) => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]).join(' ');
    h += `<div class="card srow ${eff.paused ? 'paused' : ''}"><button class="sinfo" data-act="soedit:${o.pid}" aria-label="Edit repeat order for ${PRODUCT_BY_ID[o.pid].name}">
      ${productIcon(o.pid)}<div class="grow"><b>${PRODUCT_BY_ID[o.pid].name} ×${eff.qty}</b><div class="sub">${dnames} · ${SUPPLIER_BY_ID[eff.supplier].name}</div>
      <div class="sub">${eff.paused ? 'Paused' : nr ? 'Next run ' + arrivalPhrase(t, nr).replace(/ \(.*/, '') : 'No run planned'} · ${money(cost)} a run</div></div></button>
      <button class="btn small tog" data-act="sopause:${o.pid}" aria-pressed="${!eff.paused}">${eff.paused ? 'Resume' : 'Pause'}</button></div>`;
  }
  if (list.length) h += `<div class="kv"><span>Repeat orders cost about</span><b>${money(perDay)} a day</b></div>`;
  const skipped = (state.standingLog ?? []).filter((r) => !r.ok && t - r.ts < 3 * DAY_MS).slice(0, 2);
  for (const r of skipped) h += `<div class="req"><span class="rico">${WARN}</span><div class="grow"><b>${PRODUCT_BY_ID[r.pid].name} order skipped</b><div class="rstate">Not enough cash for ${money(r.cost)} · ${dayName(r.ts)} 06:00</div></div></div>`;
  return h;
}

function ordersPanel(): string {
  const t = now();
  if (soEdit) return head('Repeat order', 'Placed for you every morning at 06:00.', 'soclose') + standingEditor(soEdit);
  if (haggle) return hagglePanel();
  const x = SUPPLIER_BY_ID[supplier], mine = basket(), q = orderQuote(basketLines(), supplier, state), deal = dealToday(state, supplier);
  const next = [...x.tiers].reverse().find((d) => q.gross < d.min);
  const cats = CATEGORIES.filter((c) => !x.cats || x.cats.includes(c.id)), cat = orderCat === 'all' || cats.some((c) => c.id === orderCat) ? orderCat : cats[0].id;
  const counts: Record<string, number> = {};
  for (const p of PRODUCTS) if ((mine[p.id] ?? 0) > 0) counts[p.cat] = (counts[p.cat] ?? 0) + 1;
  let h = head(x.name, x.like);
  h += supplierPicker(supplier, 'sup', SUPPLIERS.map((y) => y.id), (id) => TAGS[id]);
  h += supplierCard(supplier);
  if (x.tiers.length) h += `<div class="deal">${next ? `Normal prices, ${next.pct}% off from ${money(next.min, 0)} (now ${money(q.gross, 0)})` : `Normal prices, and the best volume discount: ${q.size}%`}
    <div class="sbar teal"><i style="width:${Math.min(100, (q.gross / x.tiers[0].min) * 100)}%"></i></div></div>`;
  for (const o of state.orders.filter((y) => y.short && t - y.arriveTs < 2 * DAY_MS)) h += `<div class="req"><span class="rico">${WARN}</span><div class="grow"><b>${SUPPLIER_BY_ID[supplierOf(o)].name}: delivery #${o.id} came short</b><div class="rstate">${missing(o)}</div></div></div>`;
  h += standingSection();
  h += catChips(cat, 'ocat', counts, cats);
  h += `<div class="ogrid">`;
  for (const p of PRODUCTS.filter((y) => sells(supplier, y.id) && (cat === 'all' || y.cat === cat))) {
    const inc = incomingStock(state, p.id), box = boxedStock(state, p.id), n = mine[p.id] ?? 0;
    const arrive = arrivesAt(t, supplier, p.id), price = listPrice(supplier, p.id), diff = round2(price - p.cost);
    const last = lastsUntil(p.id, arrive);
    h += `<div class="ocard ${n ? 'has' : ''}" data-pid="${p.id}">
      <div class="otop">${productIcon(p.id)}<div><b>${p.name}</b><div class="sub">${money(price)} each</div></div></div>
      ${diff ? `<span class="chip2 ${diff > 0 ? 'over' : 'under'}" role="img" aria-label="${money(Math.abs(diff))} ${diff > 0 ? 'above' : 'below'} the normal price">${money(Math.abs(diff))} ${diff > 0 ? 'dearer' : 'cheaper'}</span>` : ''}
      ${profitEach(p.id, price, true)}
      ${state.plan.includes(p.id) ? '' : `<span class="chip2 over">${WARN} No shelf yet</span>`}
      ${stockBar(p.id)}
      <div class="sub">${box ? `${box} in boxes · ` : ''}${inc ? `${inc} on the way · ` : ''}sells ~${p.goodDay}/day</div>
      <div class="life2">${lifeChip(p.id)}</div>
      ${expBadge(p.id)}
      <span class="chip2 when" role="img" aria-label="Arrives ${arrivalPhrase(t, arrive)}">${CLOCK} ${arrivalShort(t, arrive)}</span>
      <div class="sub lastsline">${last ? HOURGLASS + ' ' + last : LEAF + ' Long life: no rush'}</div>
      <div class="step full"><button class="btn small" data-act="qty:${p.id}:-10" aria-label="Order 10 fewer ${p.name}" ${n ? '' : 'disabled'}>−10</button><span class="v">${n}</span><button class="btn small" data-act="qty:${p.id}:10" aria-label="Order 10 more ${p.name}">+10</button></div>
      <button class="btn ghost rep" data-act="soedit:${p.id}">${REPEAT} ${liveStanding(state, p.id, t) ? 'Edit repeat' : 'Repeat daily'}</button>
    </div>`;
  }
  h += `</div>`;
  const open = state.orders.filter((o) => !o.arrived);
  if (open.length) {
    h += `<h2 class="sec">On the way</h2>`;
    for (const o of open) h += `<div class="card route ${popOrder === o.id ? 'pop' : ''}" data-order="${o.id}"><div class="icons">${o.lines.map((l) => productIcon(l.pid, 'mini')).join('')}</div><div class="grow"><b>${SUPPLIER_BY_ID[supplierOf(o)].name}</b><div class="sub">#${o.id}${o.standing ? ' · repeat' : ''} · ${o.lines.map((l) => `${l.qty} ${PRODUCT_BY_ID[l.pid].name}`).join(', ')}</div></div><div class="eta"><span class="chip2 when" role="img" aria-label="Arrives ${arrivalPhrase(t, o.arriveTs)}">${CLOCK} ${arrivalShort(t, o.arriveTs)}</span><div class="sub">paid ${money(o.total)}</div></div>${o.arriveTs > t ? `<button class="btn ghost" data-act="askpay:${o.id}">Get it now · ${money(orderNowFee(o))} fee</button>` : ''}</div>`;
  }
  // The bottom bar: talking about the price first, then what it costs.
  const block = askBlock(state, supplier, q.gross);
  const talk = deal?.open ? `<button class="btn ghost ask" data-act="haggle">${x.person} offers ${deal.pct}%. Take it or leave it</button>`
    : q.gross > 0 && !block ? `<button class="btn ghost ask" data-act="haggle">Ask ${x.person} for a discount</button>`
    : q.gross > 0 && block === 'small' ? `<div class="tnote">From ${money(BARGAIN_MIN, 0)} you can ask ${x.person} for a discount.</div>`
    : deal && !deal.open && deal.pct > 0 && q.gross > 0 ? `<div class="tnote">${q.deal ? (q.size ? `${q.deal}% from ${x.person} or ${q.size}% for the size: the better one counts.` : `${x.person} gave you ${q.deal}% off this order.${shortRisk(supplier, q.deal) > shortRisk(supplier) ? ` About ${oneIn(shortRisk(supplier, q.deal))} ${comes(shortRisk(supplier, q.deal))} short.` : ''}`) : `${x.person}'s ${deal.pct}% needs an order of ${money(deal.min, 0)} or more.`}</div>`
    : block === 'spent' && q.gross > 0 ? `<div class="tnote">You have talked to ${x.person} today. Try again tomorrow.</div>` : '';
  const card = payCard(), first = Math.min(...basketLines().filter((l) => l.qty > 0).map((l) => arrivesAt(t, supplier, l.pid))), last = Math.max(...basketLines().filter((l) => l.qty > 0).map((l) => arrivesAt(t, supplier, l.pid)));
  if (q.gross > 0) h += `<div class="sticky">${talk}<div class="kv"><span>Order total${q.pct ? ` (−${q.pct}% ${q.deal > q.size ? 'bargained' : 'for the size'})` : ''}</span><b>${money(q.total)}</b></div>
    <div class="pay2"><button class="btn primary" data-act="order" aria-label="Pay ${money(q.total)} and order. Arrives ${first < last ? 'from ' : ''}${arrivalPhrase(t, first)}.">Pay ${money(q.total)}<span class="en">${first < last ? 'from' : 'arrives'} ${arrivalShort(t, first)}</span></button>
    <button class="btn" data-act="askpay:order" aria-label="Get it now: ${money(q.total)} and a fee of ${money(nowFee(supplier, basketLines()))}">Get it now<span class="en"><span class="nw">${money(q.total)}</span> <span class="nw">+ ${money(nowFee(supplier, basketLines()))} fee</span></span></button></div>${card}</div>`;
  else if (card) h += `<div class="sticky">${card}</div>`;
  return h;
}

// ----- stock (back room): every product with its state in plain words and the next step -----
function stockCard(r: GoodsRow): string {
  const t = now(), p = PRODUCT_BY_ID[r.pid], hot = r.needs && (r.shelf || r.boxes.length > 0), c = shelfChanges(state, t);
  const many = r.boxes.length > 1, tired = r.boxes.find((g) => state.energy + 1e-9 < g.cost);
  const btns = r.boxes.map((g) => `<button class="btn small act" data-act="unpack:${g.supplier}" ${state.energy + 1e-9 < g.cost ? 'disabled' : ''}>Unpack${many ? ` ${SUPPLIER_BY_ID[g.supplier].person}'s` : ''}<span class="en">${g.cost} energy</span></button>`);
  if (r.shelf) btns.push(`<button class="btn small act" data-act="shelf:${r.pid}">Put on a shelf</button>`);
  const offer = r.place === 'soon' && r.ok > 0 && isOpenHour(t) && !c.soon && c.sells;
  const all = r.boxes.filter((g) => g.orders.length > 1).map((g) => `"Unpack" opens ${g.orders.length === 2 ? 'both' : `all ${g.orders.length}`} deliveries from ${SUPPLIER_BY_ID[g.supplier].person}.`).join(' ');
  return `<div class="card stk ${r.badge ? (r.badge.days === 0 ? 'urgent' : 'soon') : hot ? 'soon' : ''}" data-stock="${r.pid}">
      <div class="dtop">${productIcon(r.pid)}<div class="grow"><b>${p.name} · ${r.ok + r.boxed}</b><div class="sub">${lifeChip(r.pid)}</div></div>${r.badge ? `<span class="exp ${r.badge.days === 0 ? 'now' : ''}">${HOURGLASS} ${r.badge.days === 0 ? 'Today' : 'Tomorrow'}</span>` : ''}</div>
      <div class="state ${hot ? 'hot' : ''}">${hot ? WARN : r.place === 'soon' ? CLOCK : CHECK}<div><b>${r.title}</b>${r.text ? `<span>${r.text}</span>` : ''}${all ? `<span>${all}</span>` : ''}${tired ? `<span>Unpacking needs ${tired.cost} energy, ${energyWait(tired.cost)}.</span>` : ''}</div></div>
      ${btns.length ? `<div class="acts">${btns.join('')}</div>` : ''}
      ${offer ? `<button class="btn ghost" data-act="askpay:shelves">Change the shelves now · ${money(SHELVES_NOW, 0)}</button>` : ''}
      <div class="batches">${batchesOf(state, r.pid, t).map((b) => `<div class="batch ${b.when && b.when.days <= 1 ? 'hot' : ''}"><span>${b.qty}${b.boxed ? ' in boxes' : ''}</span><span>${b.when ? `expire ${b.when.days <= 1 ? b.when.text : 'after ' + b.when.text}` : 'long life'}</span></div>`).join('')}</div></div>`;
}
function stockPanel(): string {
  const rows = goodsList(state, now()), need = rows.filter((r) => r.needs), rest = rows.filter((r) => !r.needs);
  let h = head('Back room', !rows.length ? '' : need.length ? `${need.length === 1 ? 'One product needs' : `${need.length} products need`} something from you.` : 'Everything here is on its way to the customers.');
  if (!rows.length) return h + `<div class="card"><b>The back room is empty.</b><div class="sub">Order goods in the Orders tab.</div></div>`;
  h += need.map(stockCard).join('');
  if (rest.length) h += (need.length ? `<h2 class="sec">Nothing to do for these</h2>` : '') + rest.map(stockCard).join('');
  const card = payCard();
  return h + (card ? `<div class="sticky">${card}</div>` : '');
}

function moneyPanel(): string {
  const t = now();
  const tot = dayTotals(state);
  const bills = nextBills(state, t);
  const od = overdraftDaysLeft(state, t);
  const days = [...state.days.slice(-6), { ...state.today, dayNo: state.dayNo, ts: t }];
  const max = Math.max(100, ...days.map((d) => d.sales));
  const covered = state.cash >= bills.total;
  let h = head('Money');
  h += `<div class="tiles">
    <div class="tile big"><i class="tic gold">${COIN}</i><div><span>Cash</span><b class="${state.cash < 0 ? 'neg' : ''}">${money(state.cash)}</b></div></div>
    <div class="tile"><i class="tic ${tot.profit < 0 ? 'red' : 'green'}">${TREND}</i><div><span>Profit today${state.today.wages || state.today.fees ? `, after ${[state.today.wages ? `${money(state.today.wages, 0)} wages` : '', state.today.fees ? `${money(state.today.fees, 0)} fees` : ''].filter(Boolean).join(' and ')}` : ''}</span><b class="${tot.profit < 0 ? 'neg' : 'pos'}">${tot.profit < 0 ? '−' : '+'}${money(Math.abs(tot.profit))}</b></div></div>
    <div class="tile"><i class="tic">${BAG}</i><div><span>Sales today</span><b>${money(tot.sales)}</b></div></div>
    <div class="tile"><i class="tic">${BOX}</i><div><span>Stock on hand</span><b>${money(stockValue(state), stockValue(state) >= 10_000 ? 0 : 2)}</b></div></div>
    <div class="tile"><i class="tic">${STAR}</i><div><span>Reputation</span><b>${Math.round(state.rep)} / 100</b></div></div></div>
    <div class="card bill"><div><b>Next bills: ${money(bills.total)}</b><div class="sub">${bills.wages.length ? `Rent and electricity ${money(bills.fixed, 0)}, wages ${money(bills.total - bills.fixed, 0)}` : 'Rent and electricity'}, due in ${bills.inDays} day${bills.inDays === 1 ? '' : 's'}</div></div><span class="chip2 ${covered ? 'gain' : 'lossc'}">${covered ? `${CHECK} Cash covers it` : 'Not enough cash yet'}</span></div>
    ${state.staff?.length ? `<div class="card wages"><div class="grow"><b>Wages: ${money(wagesPerDay(state, t), 0)} a day</b>${bills.wages.map((w) => `<div class="kv"><span>${w.name}, ${w.days} day${w.days === 1 ? '' : 's'} by payday</span><b>${money(w.amount, 0)}</b></div>`).join('')}<div class="muted">Already taken off the profit of each day worked.</div></div><button class="btn small" data-act="staff">Staff</button></div>` : ''}
    ${od !== null ? `<div class="banner red inline"><b>Overdraft: ${od} day${od === 1 ? '' : 's'} left.</b> The bank charges 0.5% a day. Get above $0 or the shop goes bankrupt.</div>` : ''}
    <h2 class="sec">Sales, last days</h2>
    <div class="chart">${days.map((d) => `<div class="c"><div class="b ${d.soldOut.length ? 'out' : ''}" style="height:${Math.max(3, (d.sales / max) * 78)}px" title="${money(d.sales, 0)}"></div>${dayName(d.ts).slice(0, 2)}</div>`).join('')}</div>
    <div class="muted">Striped bar: something sold out that day.</div>
    <div class="muted artnote">Art made with AI.</div>`;
  return h;
}

// ---------- skip-ahead popover (small, next to the clock) ----------
function renderPop() {
  const el = $('pop');
  if (!skipOpen) { el.innerHTML = ''; return; }
  const t = now();
  jump = clampChoice(t, jump);
  const prev = describeJump(t, jump);
  const stepOk = (dh: number, dd: number) => {
    if (dd) { const want = jump.dayOffset + dd; return want >= 0 && want <= MAX_JUMP_DAYS && clampChoice(t, { dayOffset: want, hour: jump.hour }).dayOffset === want; }
    const total = jump.dayOffset * 24 + jump.hour + dh;
    const c = { dayOffset: Math.floor(total / 24), hour: ((total % 24) + 24) % 24 };
    return c.dayOffset <= MAX_JUMP_DAYS && jumpDelta(t, c) !== null;
  };
  const clock = $('p-clock').getBoundingClientRect(), app = $('app').getBoundingClientRect();
  const w = Math.min(316, app.width - 20);
  const left = Math.max(10, Math.min(clock.left - app.left, app.width - w - 10));
  const top = clock.bottom - app.top + 10;
  const opens = !el.firstElementChild; // (its entrance too plays only when it opens, not on every step)
  const caret = Math.max(18, Math.min(w - 30, clock.left - app.left + 30 - left));
  el.innerHTML = `<div class="popback" data-act="skipClose"></div>
    <div class="popover ${opens ? 'enter' : ''}" role="dialog" aria-label="Skip ahead" style="left:${left}px;top:${top}px;width:${w}px;--caret:${caret}px">
      <div class="ph"><b>Skip ahead</b><button class="btn x" data-act="skipClose" aria-label="Close skip ahead">${X_ICON}</button></div>
      <div class="quick"><button class="btn" data-act="skip:1">+1 hour</button><button class="btn" data-act="skip:24">+1 day</button><button class="btn" data-act="skip:168">+1 week</button></div>
      <div class="pick">
        <div class="pk"><span class="pl">Day</span><div class="stp"><button class="btn" data-act="jd:-1" aria-label="Earlier day" ${stepOk(0, -1) ? '' : 'disabled'}>‹</button><b>${dayLabel(t, jump.dayOffset)}</b><button class="btn" data-act="jd:1" aria-label="Later day" ${stepOk(0, 1) ? '' : 'disabled'}>›</button></div></div>
        <div class="pk"><span class="pl">Time</span><div class="stp"><button class="btn" data-act="jh:-1" aria-label="One hour earlier" ${stepOk(-1, 0) ? '' : 'disabled'}>‹</button><b>${String(jump.hour).padStart(2, '0')}:00</b><button class="btn" data-act="jh:1" aria-label="One hour later" ${stepOk(1, 0) ? '' : 'disabled'}>›</button></div></div>
      </div>
      <div class="prev" aria-live="polite">${prev ? `<b>${prev.title}</b><span>${prev.detail}</span>` : '<span>Pick a time later than now.</span>'}</div>
      <button class="btn primary slim" data-act="jumpGo" ${prev ? '' : 'disabled'}>${prev ? prev.title : 'Jump'}</button>
    </div>`;
}

// ---------- overlays ----------
function renderOverlay() {
  const o = $('overlay');
  if (state.bankrupt) overlay = 'bankrupt';
  if (overlay === 'none') { o.innerHTML = ''; return; }
  if (overlay === 'report' && pendingReport) o.innerHTML = reportHtml(pendingReport);
  else if (overlay === 'bankrupt') o.innerHTML = bankruptHtml();
  else o.innerHTML = '';
}

function ln(a: string, b = '', cls = '') { return `<div class="ln ${cls}"><span>${a}</span><span>${b}</span></div>`; }

/** At the top of the report: goods that are here and cannot be sold, what that cost, and the way there. */
function waitingBlock(r: Report): string {
  const t = now(), n = boxesWaiting(state, t).reduce((a, g) => a + g.orders.length, 0), none = goodsList(state, t).filter((x) => x.shelf).map((x) => x.pid);
  if (!n && !none.length) return '';
  let h = '';
  if (n) h += `<div><b>${n === 1 ? 'One delivery is' : `${n} deliveries are`} still in boxes.</b> ${r.lostBoxed >= 1 ? `About ${money(r.lostBoxed, 0)} of sales ${Math.round(r.lostBoxed) === 1 ? 'was' : 'were'} lost because of that.` : 'Goods in boxes cannot be sold.'}</div>`;
  if (none.length) h += `<div><b>${named(none)} ${fit(none, 'has', 'have')} no shelf.</b> ${fit(none, 'It is', 'They are')} in stock, but nobody can buy ${fit(none, 'it', 'them')}.</div>`;
  return `<div class="todo">${h}<button class="btn primary slim" data-act="reportStock">Go to Stock</button></div>`;
}
function reportHtml(r: Report): string {
  const lost = r.lost;
  const wasteCost = r.expired.reduce((a, e) => a + e.cost, 0);
  const billsTotal = r.bills.filter((b) => !b.wage).reduce((a, b) => a + b.amount, 0); // wages count on the day worked (r.wages), not on payday
  const wages = r.wages ?? 0, fees = r.fees ?? 0;
  const profit = r.sales - r.cogs - wasteCost - billsTotal - wages - fees - r.interest;
  const d = r.cashEnd - r.cashStart;
  let h = `<div class="receipt"><h1>WHILE YOU WERE AWAY</h1><div class="c">${stamp(r.fromTs)} → ${stamp(r.toTs)}</div><div class="c">${r.hours} hours · ${(r.hours / 24).toFixed(1)} days</div>
    <div class="rsum"><div><span>Sales</span><b>${money(r.sales, 0)}</b></div><div><span>Profit</span><b class="${profit < 0 ? 'loss' : ''}">${profit < 0 ? '−' : '+'}${money(Math.abs(profit), 0)}</b></div><div><span>Cash now</span><b>${money(r.cashEnd, 0)}</b></div></div>${waitingBlock(r)}<hr>`;
  h += ln('Customers', String(r.customers)) + ln('Items sold', String(r.units)) + ln('SALES', money(r.sales), 'big');
  h += '<hr>';
  const soldPids = new Set(r.soldOut.map((x) => x.pid));
  const emptyAll = Object.keys(r.lostByPid).filter((pid) => !soldPids.has(pid)).map((pid) => PRODUCT_BY_ID[pid].name);
  if (r.soldOut.length) {
    h += `<div class="warn">SOLD OUT</div>`;
    const seen = new Set<string>();
    for (const sd of r.soldOut) {
      const key = sd.pid + new Date(sd.at).toDateString();
      if (seen.has(key)) continue; seen.add(key);
      h += ln(`${PRODUCT_BY_ID[sd.pid].name} ran out ${dayName(sd.at)} ~${hhmm(sd.at + HOUR_MS)}`, '', 'warn');
    }
  }
  if (emptyAll.length) h += `<div class="warn">Empty all day: ${emptyAll.join(', ')}</div>`;
  if (!r.soldOut.length && !emptyAll.length) h += `<div>Nothing sold out.</div>`;
  if (lost > 0) {
    h += ln('LOST SALES', '-' + money(lost), 'loss big');
    const top = Object.entries(r.lostByPid).sort((a, b) => b[1] - a[1]).slice(0, 3);
    for (const [pid, v] of top) h += ln(`  ${PRODUCT_BY_ID[pid].name}`, money(v), 'loss');
    if (r.lostBoxed > 0 && !boxesWaiting(state, now()).length) h += `<div class="note">${money(r.lostBoxed, 0)} was lost because goods sat in boxes. Unpack deliveries.</div>`;
  }
  const crane = Object.entries(r.crane ?? {}).sort((x, y) => y[1] - x[1]), gone = crane.reduce((x, [, v]) => x + v, 0);
  if (gone >= 1) { // an estimate, and no money lost: not red
    const [pid, most] = crane[0], c = compare(state, pid);
    h += ln(`Went to Crane's Market`, `about ${money(gone, 0)}`);
    h += `<div class="note">Because of the price. Most of it: ${PRODUCT_BY_ID[pid].name}, about ${money(most, 0)}. ${c.stand === 'dearer' ? `You ask ${money(state.prices[pid])}, he asks ${money(c.crane)}.` : 'Your prices are close again now.'}</div>`;
  }
  h += '<hr>';
  if (r.expired.length) {
    h += `<div class="loss">EXPIRED AND THROWN OUT</div>`;
    const agg: Record<string, { q: number; c: number }> = {};
    for (const e of r.expired) { const a = (agg[e.pid] ??= { q: 0, c: 0 }); a.q += e.qty; a.c += e.cost; }
    for (const [pid, a] of Object.entries(agg)) h += ln(`${PRODUCT_BY_ID[pid].name} ×${a.q}`, '-' + money(a.c), 'loss');
    h += ln('Money lost to waste', '-' + money(wasteCost), 'loss big');
  } else h += `<div>Nothing expired.</div>`;
  h += '<hr>';
  if (r.short?.length || r.bargained) {
    h += `<div>SUPPLIERS</div>`;
    const short = r.short ?? [];
    for (const x of short.slice(0, 4)) h += `<div class="warn">${SUPPLIER_BY_ID[x.supplier].name} came short (${dayName(x.ts)}): ${x.lines.map((l) => `${l.qty} ${PRODUCT_BY_ID[l.pid].name}`).join(', ')} missing</div>`;
    if (short.length > 4) h += `<div class="warn">and ${short.length - 4} more short deliver${short.length === 5 ? 'y' : 'ies'}</div>`;
    if (short.length) h += ln('Paid back for missing goods', '+' + money(short.reduce((a, x) => a + x.refund, 0)));
    if (r.bargained) h += ln('Saved by bargaining on your last orders', money(r.bargained));
    h += '<hr>';
  }
  if (r.standing?.length) {
    h += `<div>REPEAT ORDERS</div>`;
    let spent = 0;
    for (const x of r.standing) {
      if (x.ok) { spent += x.cost; h += ln(`${PRODUCT_BY_ID[x.pid].name} ×${x.qty}${x.supplier && x.supplier !== HOME_SUPPLIER ? `, ${SUPPLIER_BY_ID[x.supplier].person}` : ''} (${dayName(x.ts)})`, '-' + money(x.cost)); }
      else h += `<div class="warn">${PRODUCT_BY_ID[x.pid].name} order skipped: not enough cash for ${money(x.cost)} (${dayName(x.ts)} 06:00)</div>`;
    }
    if (spent > 0) h += ln('Bought by repeat orders', '-' + money(spent), 'big');
    h += '<hr>';
  }
  const did = STAFF.filter((x) => (r.staff?.[x.id]?.days ?? 0) > 0);
  if (did.length || r.staffNews?.length) {
    h += `<div>YOUR STAFF</div>`;
    for (const x of did) { const d = r.staff![x.id]!; h += `<div class="stl"><b>${x.name}, ${d.days} day${d.days === 1 ? '' : 's'}.</b> ${doneLine(x.id, d)}</div>`; }
    for (const n of r.staffNews ?? []) h += `<div class="warn">${n}</div>`;
    h += '<hr>';
  }
  if (r.bills.length) {
    h += `<div>BILLS PAID</div>`;
    for (const b of r.bills) h += ln(`${b.name} (${dayName(b.ts)})`, '-' + money(b.amount));
  } else h += `<div>No bills fell due.</div>`;
  if (r.interest > 0) h += ln('Overdraft interest', '-' + money(r.interest), 'loss');
  h += '<hr>';
  const reqs = Object.entries(r.requests);
  const rl = requestList(state, now());
  const rows = new Map([...rl.open, ...rl.waiting].map((x) => [x.id, x] as const));
  h += `<div>CUSTOMERS ASKED FOR</div>`;
  if (!reqs.length && !r.questionsLeft && !r.handled?.length) h += `<div class="note">Nobody said much.</div>`;
  for (const [id, n] of reqs) {
    const row = rows.get(id);
    const done = r.handled?.find((x) => x.id === id);
    h += ln(REQUEST_ITEMS.find((x) => x.id === id)!.name, `${n} asked`);
    h += `<div class="note">${done ? `Handled: ${done.sold} sold since it went on the shelf.` : row ? `${row.open ? 'Still to do' : row.state === 'onshelf' ? 'Handled' : 'On the way'}: ${row.label}.` : 'Handled.'}</div>`;
  }
  for (const x of r.handled ?? []) if (!(id => reqs.some(([k]) => k === id))(x.id)) h += `<div class="note">Requests for ${(PRODUCT_BY_ID[REQUEST_ITEMS.find((q) => q.id === x.id)?.pid ?? '']?.name ?? x.id).toLowerCase()}: handled, ${x.sold} sold since.</div>`;
  if (r.questionsLeft) h += ln('Questions left at the till', String(r.questionsLeft));
  h += `<div class="note">${REQUEST_RULE}</div>`;
  if (r.deliveries.length) {
    const boxed = new Set(state.lots.filter((l) => l.boxed).map((l) => l.orderId)), left = r.deliveries.filter((x) => boxed.has(x.orderId)).length, n = r.deliveries.length;
    if (r.staff?.priya?.unpacked) h += `<div class="note" style="margin-top:6px">${n} deliver${n === 1 ? 'y' : 'ies'} arrived${left ? `, ${left} still in boxes` : ', all unpacked'}.</div>`;
    else h += `<div class="note" style="margin-top:6px">${n} deliver${n === 1 ? 'y' : 'ies'} arrived in boxes.</div>`;
  }
  h += '<hr>';
  h += `<div>PROFIT</div>` + ln('Sales', money(r.sales)) + ln('Goods sold (what they cost you)', '-' + money(r.cogs));
  if (wasteCost > 0) h += ln('Goods thrown out', '-' + money(wasteCost), 'loss');
  if (billsTotal > 0) h += ln('Bills', '-' + money(billsTotal));
  if (wages > 0) h += ln('Wages for the days worked', '-' + money(wages));
  if (fees > 0) h += ln('Paid for getting things at once', '-' + money(fees));
  if (r.interest > 0) h += ln('Interest', '-' + money(r.interest), 'loss');
  h += ln('PROFIT', money(profit), 'big' + (profit < 0 ? ' loss' : ''));
  if (wages > 0) h += `<div class="note">Wages count on the day worked. The money leaves on payday, with the bills.</div>`;
  if (fees > 0) h += `<div class="note">The fees are all you paid since the last report.</div>`;
  if (r.starterNote) h += `<div class="note">Your starter stock was a gift; it still counts as cost.</div>`;
  h += '<hr>';
  h += `<div>CASH</div>` + ln('Cash before', money(r.cashStart)) + ln('Cash now', money(r.cashEnd), 'big') + ln('Cash change', (d >= 0 ? '+' : '') + money(d));
  h += `<div class="note">Cash and profit differ: stock is paid for when you order, but counts as cost only when sold.</div>`;
  const rep = repLine(r), r0 = Math.round(r.repStart), r1 = Math.round(r.repEnd);
  if (rep || r0 !== r1) h += ln('Reputation', r0 === r1 ? String(r1) : `${r0} → ${r1}`);
  if (rep) h += `<div class="note">${rep}</div>`;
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
    ${ln('Lost to empty shelves', '-' + money(L.lost), 'loss')}${ln('Bills', '-' + money(L.bills))}${L.wages ? ln('Wages', '-' + money(L.wages)) : ''}${L.fees ? ln('Paid for getting things at once', '-' + money(L.fees)) : ''}${ln('Interest', '-' + money(L.interest), 'loss')}
    <hr><div class="note">You were below $0 for 7 days and could not get back above it.</div>
    <button class="btn primary" data-act="restart">Start again with $3,000</button></div>`;
}

// ---------- events ----------
function hideToast() { const t = $('toast'); t.classList.remove('show', 'ask'); t.textContent = ''; toastUntil = 0; }
/** The message always stands clear above the panel, also when another panel opens while it is up. */
const placeToast = () => { $('toast').style.bottom = `${$('panel').offsetHeight + 84}px`; };
interface Cta { label: string; act: string }
/** "Put on a shelf" under a message that names products without one. */
const shelfCta = (pids: string[]): Cta | undefined => (pids.length ? { label: 'Put on a shelf', act: `shelf:${pids.join(',')}` } : undefined);
function flash(msg: string, cta?: Cta) {
  const t = $('toast'), stay = cta ? 9000 : 3500;
  t.textContent = msg;
  t.classList.toggle('ask', !!cta);
  if (cta) { const b = document.createElement('button'); b.className = 'btn primary slim'; b.dataset.act = cta.act; b.textContent = cta.label; t.append(b); }
  placeToast();
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastUntil = Date.now() + stay;
  toastTimer = window.setTimeout(hideToast, stay);
}

function render() { renderHud(); renderTabs(); renderPanel(); renderOverlay(); renderPop(); updateScene(); }
function refresh() { render(); save(); }

function afterAdvance(presence: Presence, steps: number) {
  if (!steps) return;
  if (state.bankrupt) { overlay = 'bankrupt'; }
  else if (presence === 'away' && state.report) {
    const r = state.report;
    const worth = r.sales > 0 || r.lost > 0 || r.expired.length || r.bills.length || r.deliveries.length || r.questionsLeft || Object.keys(r.requests).length || r.staffNews?.length || r.hours >= 3;
    if (!worth && r.bargained) state.bargained = round2((state.bargained ?? 0) + r.bargained); // kept for the next report that is shown
    if (!worth && r.fees) state.fees = round2((state.fees ?? 0) + r.fees);
    if (worth) { r.starterNote = !state.starterNoteShown; state.starterNoteShown = true; pendingReport = r; overlay = 'report'; }
    state.report = null;
  } else state.report = null;
}

function runClock(forceAway = false) {
  const t = Date.now();
  const gap = t - lastTick;
  lastTick = t;
  const presence: Presence = forceAway || gap > 90_000 ? 'away' : 'present';
  const known = new Set(state.orders.filter((o) => o.short).map((o) => o.id));
  const steps = advance(state, now(), presence);
  afterAdvance(presence, steps);
  const short = presence === 'present' && steps ? state.orders.find((o) => o.short && !known.has(o.id)) : undefined; // (away: it is in the report)
  if (short) flash(`${SUPPLIER_BY_ID[supplierOf(short)].name} came short: ${missing(short)}.`);
  return steps;
}

function clearPopsLater() {
  window.setTimeout(() => { popSlot = null; popOrder = null; }, 800);
}
/** A tap on a shelf spot in the picture: open its picker (or the buy step for the next free spot). */
function spotTap(i: number) {
  if (i < state.plan.length) {
    tab = 'shelves'; collapsed = false; resetViews(); selSlot = i; pickedAt = Date.now(); refresh(); $('panel').scrollTop = 0;
  } else if (i === state.plan.length) {
    tab = 'shelves'; collapsed = false; resetViews();
    const cost = nextSpotCost(state);
    if (cost !== null && state.cash < cost) flash(`A new shelf spot costs ${money(cost, 0)}. You have ${money(Math.max(0, state.cash), 0)}.`);
    else buyConfirm = cost !== null;
    refresh(); $('panel').scrollTop = 0;
  } else flash(`Buy shelf spot ${state.plan.length + 1} first. They open in order.`);
}
function resetViews() { haggle = false; craneOpen = false; fromCrane = false; selSlot = null; placing = null; buyConfirm = false; soEdit = null; soDraft = null; staffOpen = false; repOpen = false; goConfirm = null; paying = null; }
/** Scrolls the panel so that this part of it is in view, above the bar at the bottom. */
function scrollToEl(sel: string) {
  const p = $('panel'), el = p.querySelector<HTMLElement>(sel);
  if (!el) return;
  const bar = p.querySelector<HTMLElement>('.sticky')?.offsetHeight ?? 0, room = p.clientHeight - bar - 24, r = el.getBoundingClientRect(), top = r.top - p.getBoundingClientRect().top + p.scrollTop;
  // (an amount on an order card goes right above the bar, so that as much as possible of its card is in view)
  p.scrollTop = Math.max(0, r.height > room ? top - 8 : top - (room - r.height) / (el.classList.contains('step') ? 1 : 2));
}
function toUnpack() { tab = 'shop'; collapsed = false; resetViews(); }
/** "Get more now": opens the product in Orders with both ways to buy in view. It never buys. Returns the message and what to scroll to. */
function getMore(pid: string): { msg: string; to: string } {
  const t = now(), name = PRODUCT_BY_ID[pid].name, box = boxGroups(state).find((g) => g.goods.some((l) => l.pid === pid));
  if (box) { toUnpack(); return { msg: `${name} ${fit(pid, 'is', 'are')} here, still in boxes. Unpack ${fit(pid, 'it', 'them')}.`, to: `[data-unpack="${box.supplier}"]` }; }
  tab = 'orders'; collapsed = false; resetViews();
  const coming = comingWith(pid);
  if (coming) { popOrder = coming.id; clearPopsLater(); return { msg: `${coming.lines.find((l) => l.pid === pid)!.qty} ${name} are on the way. You can get them now for a fee.`, to: `[data-order="${coming.id}"]` }; }
  if (!sells(supplier, pid)) supplier = HOME_SUPPLIER;
  orderCat = PRODUCT_BY_ID[pid].cat;
  if (!basket()[pid]) { // about what still sells today (closed: what a day sells)
    const h = new Date(t).getHours(), rest = isOpenHour(t) ? Object.entries(HOUR_WEIGHT).reduce((a, [k, v]) => a + (+k >= h ? v : 0), 0) : 1;
    basket()[pid] = Math.max(10, Math.ceil((PRODUCT_BY_ID[pid].goodDay * traffic(state) * demand(state, pid).want * rest) / 10) * 10);
  }
  return { msg: `${basket()[pid]} ${name} in the order. Nothing is bought yet.`, to: `[data-pid="${pid}"] .step` };
}

document.addEventListener('input', (ev) => { const t = ev.target as HTMLElement; if (t.id === 'shopname') shopDraft = (t as HTMLInputElement).value; });

document.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el) return;
  const [act, a, b] = el.dataset.act!.split(':');
  const t = now();
  // Repeated taps (double or triple click) never trigger a second action: right after a spot is bought nothing else
  // counts, and right after a picker opens no product can be placed.
  const since = (x: number) => Date.now() - x < 450;
  if (since(boughtAt) || ((act === 'place' || act === 'swap') && since(pickedAt)) || (paying && since(payAt))) return; // (and the step before a fee neither pays nor closes)
  let msg = '', cta: Cta | undefined;
  let toTop = false, scrollTo = '';
  if (el.closest('#toast')) hideToast(); // (its button is used up)
  if (paying && act !== 'paynow' && act !== 'askpay') paying = null; // anything else closes the step
  switch (act) {
    case 'tab':
      if (tab === a && !collapsed) collapsed = true; else { tab = a as Tab; collapsed = false; }
      resetViews();
      break;
    case 'close': collapsed = true; resetViews(); break;
    case 'open': {
      { const inp = document.getElementById('shopname') as HTMLInputElement | null; state.shopName = (inp?.value ?? shopDraft ?? '').trim().slice(0, 18) || 'Corner Shop'; shopDraft = null; } const r = openingCrowd(state, t); if (r.ok) { scene.rush(Math.min(6, r.customers ?? 6)); setTimeout(panHint, 3500); } msg = r.msg; break; }
    case 'serve': { const r = serveRush(state, t); if (r.ok) { scene.rush(Math.min(6, r.customers ?? 4)); scene.ownerWalk('serve'); } msg = r.msg; break; }
    case 'coffee': msg = buyCoffee(state, t).msg; break;
    case 'clean': { const r = cleanShop(state, t); if (r.ok) scene.ownerWalk('clean'); msg = r.msg; break; }
    case 'garbage': { const r = takeOutGarbage(state, t); if (r.ok) scene.ownerWalk('garbage'); msg = r.msg; break; }
    case 'unpack': { const r = unpackFrom(state, t, a as SupplierId); if (r.ok) { scene.ownerWalk('unpack'); cta = shelfCta(r.noShelf ?? []); boughtAt = Date.now(); } msg = r.msg; break; } // (the rows move up: a second tap must not land on another button)
    case 'rep': if (tab === 'shop' && repOpen && !collapsed) { collapsed = true; resetViews(); } else { tab = 'shop'; collapsed = false; resetViews(); repOpen = true; toTop = true; } break;
    case 'repback': resetViews(); toTop = true; break;
    case 'ans': msg = answer(state, Number(a), Number(b), t); break;
    // employees
    case 'staff': tab = 'shop'; collapsed = false; resetViews(); staffOpen = true; toTop = true; break;
    case 'staffback': resetViews(); toTop = true; break;
    case 'hire': { const r = hire(state, t, a as StaffId); msg = r.msg; if (r.ok) { toTop = true; boughtAt = Date.now(); } break; } // (the cards move up: a second tap must not land on another button)
    case 'askgo': goConfirm = a as StaffId; goAt = Date.now(); break;
    case 'keep': goConfirm = null; break;
    case 'letgo': if (goConfirm === a && since(goAt)) return; msg = letGo(state, t, a as StaffId).msg; goConfirm = null; toTop = true; boughtAt = Date.now(); break;
    case 'sans': msg = answerAsk(state, Number(a), Number(b), t); break;
    case 'dismissReq': msg = dismissRequest(state, a).msg; break;
    case 'price': { const pid = a; setPrice(state, pid, state.prices[pid] + Number(b)); break; }
    case 'fixprice': { tab = 'shelves'; collapsed = false; resetViews(); const i = state.plan.indexOf(a); selSlot = i >= 0 ? i : null; toTop = true; break; }
    // shelves
    case 'spot': selSlot = Number(a); buyConfirm = false; toTop = true; pickedAt = Date.now(); break;
    case 'spotback': selSlot = null; craneOpen = fromCrane; fromCrane = false; toTop = true; break;
    case 'crane': craneOpen = true; toTop = true; break;
    case 'craneback': craneOpen = false; toTop = true; break;
    case 'crprice': { const i = state.plan.indexOf(a); if (i < 0) { msg = `${PRODUCT_BY_ID[a].name} ${fit(a, 'leaves', 'leave')} your shelves at 07:00. Put ${fit(a, 'it', 'them')} on a shelf to set the price.`; break; } craneOpen = false; fromCrane = true; selSlot = i; pickedAt = Date.now(); toTop = true; break; }
    case 'scat': shelfCat = a; break;
    case 'place': {
      const slot = Number(a);
      setPlanSlot(state, slot, b);
      popSlot = slot; clearPopsLater(); selSlot = null; toTop = true;
      msg = `${PRODUCT_BY_ID[b].name} ${fit(b, 'goes', 'go')} on shelf ${slot + 1} from 07:00.`;
      break;
    }
    // one tap on an empty spot; without one the shelves open to choose what makes room. Nothing comes off by itself.
    case 'shelf': {
      const r = putOnShelves(state, t, a.split(',').filter((x) => PRODUCT_BY_ID[x]));
      msg = r.msg; boughtAt = Date.now();
      if (r.placed.length) { if (r.left.length) cta = { label: 'Choose a spot', act: `shelf:${r.left[0]}` }; }
      else if (r.left.length) { tab = 'shelves'; collapsed = false; resetViews(); placing = r.left[0]; pickedAt = Date.now(); toTop = true; }
      break;
    }
    case 'swap': {
      if (!placing) return;
      const slot = Number(a), was = state.plan[slot], name = PRODUCT_BY_ID[placing].name;
      setPlanSlot(state, slot, placing);
      msg = `${name} ${fit(placing, 'goes', 'go')} on shelf ${slot + 1} ${startWord(state, t)}${was ? `, instead of ${PRODUCT_BY_ID[was].name}` : ''}.`;
      placing = null; popSlot = slot; clearPopsLater(); toTop = true; boughtAt = Date.now();
      break;
    }
    case 'placeno': placing = null; toTop = true; break;
    case 'clearSlot': { setPlanSlot(state, Number(a), null); popSlot = Number(a); clearPopsLater(); selSlot = null; toTop = true; msg = `Shelf ${Number(a) + 1} is empty from 07:00.`; break; }
    case 'addspot': {
      const cost = nextSpotCost(state);
      if (cost !== null && state.cash < cost) msg = `A new shelf spot costs ${money(cost, 0)}. You have ${money(Math.max(0, state.cash), 0)}.`;
      else buyConfirm = cost !== null;
      break;
    }
    case 'buycancel': buyConfirm = false; break;
    case 'buyspot': { if (!buyConfirm) break; const r = buySpot(state); buyConfirm = false; boughtAt = Date.now(); if (r.ok) { popSlot = state.plan.length - 1; clearPopsLater(); } msg = r.msg; break; }
    // orders
    case 'ocat': orderCat = a; break;
    case 'sup': supplier = a as SupplierId; haggle = false; break;
    case 'qty': basket()[a] = Math.max(0, (basket()[a] ?? 0) + Number(b)); break;
    case 'haggle': haggle = true; pickedAt = Date.now(); toTop = true; break;
    case 'hagback': haggle = false; break;
    case 'ask': if (since(pickedAt)) return; bargain(state, t, supplier, Number(a), basketLines()); boughtAt = Date.now(); toTop = true; break; // (the buttons change place: a double tap must not take or leave the offer)
    case 'deal': settle(state, supplier, a === 'take'); boughtAt = Date.now(); toTop = true; break;
    case 'order': {
      const no = unshelved(state, basketLines().filter((l) => l.qty > 0).map((l) => l.pid)), r = placeOrder(state, t, basketLines(), { supplier });
      if (r.ok) { if (no.length) { r.msg += ` ${noShelfLine(no)}`; cta = shelfCta(no); } baskets[supplier] = {}; popOrder = state.orders[state.orders.length - 1].id; clearPopsLater(); }
      msg = r.msg; break;
    }
    // getting things at once, for a fee
    case 'getmore': { const r = getMore(a); msg = r.msg; scrollTo = r.to; break; }
    case 'askpay': {
      const o = Number(a) ? state.orders.find((x) => x.id === Number(a)) : undefined;
      const cost = a === 'shelves' ? SHELVES_NOW : o ? orderNowFee(o) : round2(orderQuote(basketLines(), supplier, state).total + nowFee(supplier, basketLines()));
      if (cost > state.cash + 1e-9) { msg = `Not enough cash: ${a === 'shelves' ? 'changing the shelves now' : o ? 'getting it now' : 'with the fee it'} costs ${money(cost)}. You have ${money(Math.max(0, state.cash))}.`; paying = null; break; }
      paying = a === 'shelves' ? { what: 'shelves' } : o ? { what: 'coming', id: o.id } : { what: 'order' }; payAt = Date.now(); buyConfirm = false;
      break;
    }
    case 'payno': break;
    case 'paynow': {
      if (!paying) return;
      const id = paying.what === 'coming' ? paying.id : 0, goods = (id ? state.orders.find((o) => o.id === id)?.lines ?? [] : paying.what === 'order' ? basketLines().filter((l) => l.qty > 0) : []).map((l) => l.pid);
      const r = paying.what === 'shelves' ? changeShelvesNow(state, t) : paying.what === 'coming' ? getOrderNow(state, t, paying.id) : placeOrder(state, t, basketLines(), { supplier, atOnce: true });
      if (r.ok) { if (paying.what === 'order') baskets[supplier] = {}; boughtAt = Date.now(); } // (the buttons move: a second tap must not land on another one)
      if (r.ok) { const no = whereNow(state, t, goods).noShelf; if (no.length) { r.msg += ` ${noShelfLine(no)}`; cta = shelfCta(no); } }
      paying = null; msg = r.msg; break;
    }
    // standing orders
    case 'soedit': {
      soEdit = a; soDraft = { pid: a, ...standingDraft(findStanding(state, a), t) };
      if (!liveStanding(state, a, t) && sells(supplier, a)) soDraft.supplier = supplier; // a new one starts with the supplier you are looking at
      tab = 'orders'; collapsed = false; toTop = true; break;
    }
    case 'soq': if (soDraft) soDraft.qty = Math.max(5, Math.min(500, soDraft.qty + Number(a))); break;
    case 'sod': if (soDraft) {
      if (a === 'all') soDraft.days = [...EVERY_DAY];
      else { const d = Number(a); soDraft.days = soDraft.days.includes(d) ? soDraft.days.filter((x) => x !== d) : [...soDraft.days, d].sort(); }
    } break;
    case 'sosup': if (soDraft) soDraft.supplier = a as SupplierId; break;
    case 'sosave': if (soDraft) { const no = soDraft.paused ? [] : unshelved(state, [soDraft.pid]); cta = shelfCta(no); msg = setStanding(state, t, soDraft.pid, { qty: soDraft.qty, days: soDraft.days, paused: soDraft.paused, supplier: soDraft.supplier }).msg + (no.length ? ` ${noShelfLine(no)}` : ''); soEdit = null; soDraft = null; } break;
    case 'soresume': { msg = setStanding(state, t, a, { paused: false }).msg; if (soDraft) soDraft.paused = false; break; }
    case 'socancel': msg = cancelStanding(state, t, a).msg; soEdit = null; soDraft = null; break;
    case 'soclose': soEdit = null; soDraft = null; break;
    case 'sopause': {
      const so = findStanding(state, a);
      if (so) { const eff = standingAt(so, nextRunAfter(t)); msg = setStanding(state, t, a, { paused: !eff.paused }).msg; }
      break;
    }
    case 'reportStock': overlay = 'none'; pendingReport = null; tab = 'stock'; collapsed = false; resetViews(); toTop = true; break;
    case 'reportClose': overlay = 'none'; pendingReport = null; break;
    // skip-ahead popover
    case 'skipClose': skipOpen = false; break;
    case 'skip': doSkip(Number(a) * HOUR_MS); break;
    case 'jd': case 'jh': {
      if (act === 'jd') jump = clampChoice(t, { dayOffset: jump.dayOffset + Number(a), hour: jump.hour });
      else { const total = jump.dayOffset * 24 + jump.hour + Number(a); jump = clampChoice(t, { dayOffset: Math.floor(total / 24), hour: ((total % 24) + 24) % 24 }); }
      break;
    }
    case 'jumpGo': {
      const delta = jumpDelta(t, jump);
      if (delta === null) msg = 'That time has already passed. Pick a later time.';
      else doSkip(delta);
      break;
    }
    case 'restart': state = fresh(); shopDraft = null; baskets = {}; supplier = HOME_SUPPLIER; overlay = 'none'; pendingReport = null; tab = 'shop'; collapsed = false; skipOpen = false; resetViews(); break;
  }
  refresh();
  if (toTop) $('panel').scrollTop = 0;
  if (scrollTo) scrollToEl(scrollTo);
  if (msg) flash(msg, cta);
});

function doSkip(ms: number) {
  state.skipMs += ms;
  skipOpen = false;
  overlay = 'none';
  lastTick = Date.now();
  hideToast();
  runClock(true);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { save(); return; }
  if (saveAction(myRev, storedRev()) === 'adopt') adoptNewerSave(); // another tab saved while this one was away
  runClock(); refresh();
});
window.addEventListener('storage', (ev) => { if (ev.key === REV_KEY && saveAction(myRev, storedRev()) === 'adopt') adoptNewerSave(); });
window.addEventListener('pagehide', save);

// ---------- look-around hint (once, remembered in the save) ----------
function panHint() {
  if (state.panHint || !state.opened) return;
  const h = document.createElement('div');
  h.className = 'panhint'; h.textContent = 'Drag to look around, pinch to zoom';
  $('app').appendChild(h);
  const done = () => { if (!h.isConnected) return; state.panHint = true; save(); h.classList.add('out'); setTimeout(() => h.remove(), 700); };
  scene.onGesture = done;
  setTimeout(done, 7000);
}
// ---------- boot ----------
bindClockPress();
(function boot() {
  hideToast();
  const steps = runClock(true); // everything since the last visit
  newWages(state); // (after the days since the last visit: those were worked at the old wage)
  if (!steps && state.report) state.report = null;
  restoreBaskets();
  refresh();
  if (isOpenHour(now())) scene.seedCustomers(3);
  setTimeout(panHint, 1200);
  setInterval(() => {
    if (document.hidden) return; // a background tab neither runs the clock nor saves; it catches up when shown
    const steps = runClock();
    if (toastUntil && Date.now() > toastUntil) hideToast();
    renderHud();
    if (steps) { renderTabs(); renderPanel(); renderOverlay(); updateScene(); save(); }
  }, 1000);
  setInterval(() => { if (!document.hidden) save(); }, 5000);
  new ResizeObserver(() => { placeToast(); if (!collapsed) scene.setInset($('panel').offsetHeight + 70); }).observe($('panel'));
})();
