// The first employees: Tomás (cashier), Priya (stock clerk), Gus (cleaner). Plain functions, no DOM, no wall clock.
// engine.ts calls these from the hourly step, so what they do is the same whether the player waits or comes back later.
// None of them orders, prices or plans shelves.
import {
  CLOSE_HOUR, DAY_MS, HOUR_MS, MOOD_GOOD, MOOD_START, MOOD_VERY_LOW, NOTICE_AFTER, NOTICE_DAYS, OPEN_HOUR, PRIYA_DAY_BEFORE, REHIRE_DAYS, STAFF, STAFF_BY_ID, dayWage,
} from './data';
import { moveRep } from './reputation';
import { hash, mulberry32 } from './rng';
import type { DayStats, GameState, MoodCause, Report, StaffAsk, StaffDone, StaffId, StaffMember } from './types';

type Result = { ok: boolean; msg: string };
const no = (msg: string): Result => ({ ok: false, msg });
const cents = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (ts: number) => WEEKDAYS[new Date(ts).getDay()];

export const emptyDone = (): StaffDone => ({ days: 0, came: 0, customers: 0, sales: 0, unpacked: 0, saved: 0, cleaned: 0, bags: 0 });

/** The next 07:00 strictly after `ts`, plus `days`. */
function morning(ts: number, days = 0): number {
  const d = new Date(ts);
  d.setHours(OPEN_HOUR, 0, 0, 0);
  if (d.getTime() <= ts) d.setDate(d.getDate() + 1);
  d.setDate(d.getDate() + days);
  return d.getTime();
}
const isOpen = (ts: number) => { const h = new Date(ts).getHours(); return h >= OPEN_HOUR && h < CLOSE_HOUR; };

// ---------- who is here ----------

export const member = (s: GameState, id: StaffId): StaffMember | undefined => s.staff?.find((m) => m.id === id);
/** Working in the shop at this moment: started, and the shop is open. */
export function onShift(s: GameState, id: StaffId, ts: number): StaffMember | undefined {
  const m = member(s, id);
  return m && m.from <= ts && isOpen(ts) ? m : undefined;
}
/** 1 at a normal mood, down to 0.5 at zero: low mood means slower work. */
export const pace = (mood: number) => (mood >= MOOD_GOOD ? 1 : 0.5 + (0.5 * Math.max(0, mood)) / MOOD_GOOD);

// ---------- hiring and letting go ----------

export function hireBlock(s: GameState, now: number, id: StaffId): string | null {
  const r = STAFF_BY_ID[id];
  if (member(s, id)) return `${r.name} already works here.`;
  const gone = s.staffLeft?.[id];
  if (gone && now < gone.ts + REHIRE_DAYS * DAY_MS) return `${r.name} can be hired again from ${weekday(gone.ts + REHIRE_DAYS * DAY_MS)}.`;
  if (s.cash + 1e-9 < r.week) return `You need ${usd(r.week)} in cash, enough for the first week.`;
  return null;
}

export function hire(s: GameState, now: number, id: StaffId): Result {
  const why = hireBlock(s, now, id);
  if (why) return no(why);
  const from = morning(now);
  (s.staff ??= []).push({ id, from, owed: 0, due: 0, days: 0, mood: MOOD_START, why: [], low: 0, done: emptyDone() });
  s.staff.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  if (s.staffLeft) delete s.staffLeft[id];
  return { ok: true, msg: `${STAFF_BY_ID[id].name} starts ${new Date(from).getDate() === new Date(now).getDate() ? 'today' : 'tomorrow'} at 07:00.` };
}
const ORDER = STAFF.map((r) => r.id);

const drop = (s: GameState, id: StaffId) => {
  s.staff = (s.staff ?? []).filter((m) => m.id !== id);
  if (s.staffAsk?.who === id) s.staffAsk = undefined;
};

/** The last day somebody who gave notice works. */
export const lastDay = (m: StaffMember) => weekday((m.notice ?? 0) - DAY_MS);
const aDay = (m: StaffMember) => m.rate ?? dayWage(m.id);
export const owedTo = (m: StaffMember) => cents(m.due ?? m.owed * aDay(m));
/** What payday brings when `days` days are owed by then. */
export const owedBy = (m: StaffMember, days: number) => cents(owedTo(m) + (days - m.owed) * aDay(m));
/**
 * Priya's wage went down. In a save from before, the days she has worked (also while the game was closed) stay owed at the old wage;
 * `newWages`, called once the shop is open again, starts the new one.
 */
export function oldWages(s: GameState) { for (const m of s.staff ?? []) if (m.id === 'priya' && m.due === undefined) { m.rate = PRIYA_DAY_BEFORE; m.due = owedTo(m); } }
export function newWages(s: GameState) { for (const m of s.staff ?? []) delete m.rate; }

/** Let somebody go now: the days owed are paid at once, the others do not like it. Before the first day it is free. */
export function letGo(s: GameState, now: number, id: StaffId): Result {
  const m = member(s, id);
  if (!m) return no('Nobody to let go.');
  const name = STAFF_BY_ID[id].name;
  if (m.days === 0 && now < m.from) { drop(s, id); return { ok: true, msg: `${name} will not start. Nothing to pay.` }; }
  const pay = owedTo(m);
  s.cash = cents(s.cash - pay);
  s.life.wages = cents((s.life.wages ?? 0) + pay);
  drop(s, id);
  (s.staffLeft ??= {})[id] = { ts: now, quit: false };
  for (const o of s.staff ?? []) if (o.days > 0) feel(o, 'colleague', -6, now);
  return { ok: true, msg: pay > 0 ? `${name} has left. You paid the ${usd(pay)} owed.` : `${name} has left. Nothing was owed.` };
}

// ---------- mood ----------

function feel(m: StaffMember, id: string, d: number, ts: number) {
  const was = m.mood;
  m.mood = Math.max(0, Math.min(100, m.mood + d));
  if (m.mood === was && d > 0) return; // already as happy as can be: nothing new to say
  m.why.unshift({ id, d, ts });
  if (m.why.length > 8) m.why.length = 8;
}

export type MoodWord = 'Very happy' | 'Content' | 'So-so' | 'Unhappy' | 'Very unhappy';
export const moodWord = (mood: number): MoodWord => (mood >= 80 ? 'Very happy' : mood >= MOOD_GOOD ? 'Content' : mood >= 35 ? 'So-so' : mood >= MOOD_VERY_LOW ? 'Unhappy' : 'Very unhappy');
export const paceWord = (mood: number) => { const p = pace(mood); return p >= 1 ? 'Works at full pace' : p >= 0.8 ? 'Works a little slower' : 'Works slowly'; };

const CAUSE: Record<string, string> = {
  empty: 'customers found empty shelves', full: 'the shelves were full', angry: 'customers left angry', prices: 'customers complained about the prices',
  waste: 'food was thrown away', nowaste: 'hardly any food was thrown away', dirty: 'the shop was very dirty on the first day', steady: 'quiet, steady days',
  overdraft: 'wages were paid from the overdraft', colleague: 'you let a colleague go', yes: 'you said yes to a request', no: 'you turned down a request', ok: 'you gave a fair answer',
};
/** Why the mood is what it is, in words: the strongest one or two reasons of the last days. */
export function moodWhy(m: StaffMember, now: number): string {
  const sum = new Map<string, { d: number; last: number }>();
  for (const c of m.why) if (now - c.ts < 5 * DAY_MS) { const x = sum.get(c.id); if (x) x.d += c.d; else sum.set(c.id, { d: c.d, last: c.ts }); }
  let all = [...sum.entries()].map(([id, x]) => ({ id, ...x }));
  // What is said must fit the mood: below normal the bad news comes first, above it the good news.
  const sign = m.mood >= MOOD_GOOD ? 1 : -1;
  all = all.sort((a, b) => sign * (Math.sign(b.d) - Math.sign(a.d)) || Math.abs(b.d) - Math.abs(a.d));
  if (!all.length) return m.days < 2 ? 'Just started, and settling in.' : 'Nothing special happened in the last days.';
  const one = (c: { id: string; last: number; d: number }) => CAUSE[c.id] + (['empty', 'angry', 'waste', 'prices', 'overdraft', 'colleague'].includes(c.id) ? ` on ${weekday(c.last)}` : '');
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1) + '.';
  const first = all[0], other = all.find((c) => c !== first && Math.sign(c.d) !== Math.sign(first.d) && Math.abs(c.d) >= 3) ?? all[1];
  if (!other) return cap(one(first));
  return cap(one(first) + (Math.sign(other.d) === Math.sign(first.d) ? ', and ' : ', but ') + one(other));
}
export const lastCause = (m: StaffMember): MoodCause | undefined => m.why[0];

// ---------- the hourly step ----------

const doneIn = (R: Report | null, id: StaffId): StaffDone | null => (R ? ((R.staff ??= {})[id] ??= emptyDone()) : null);
/** Count what somebody did, for the card (since payday) and for the report. */
export function credit(s: GameState, R: Report | null, id: StaffId, add: Partial<StaffDone>) {
  const m = member(s, id); if (!m) return;
  for (const t of [m.done, doneIn(R, id)]) if (t) for (const k of Object.keys(add) as (keyof StaffDone)[]) t[k] = (t[k] ?? 0) + add[k]!;
}

/** Payday, at 07:00 with the weekly bills and under the same rules: wages can push the shop into overdraft. */
export function payWages(s: GameState, R: Report | null, t: number) {
  for (const m of s.staff ?? []) {
    if (m.owed <= 0) continue;
    const amount = owedTo(m);
    s.cash -= amount;
    s.life.wages = cents((s.life.wages ?? 0) + amount);
    if (R) R.bills.push({ name: `Wages ${STAFF_BY_ID[m.id].name}, ${m.owed} day${m.owed === 1 ? '' : 's'}`, amount, ts: t, wage: true });
    m.owed = 0; m.due = 0;
    m.done = emptyDone();
  }
}

/** 07:00: pay on payday, people whose notice is over leave, everybody else starts a day of work. */
export function staffMorning(s: GameState, R: Report | null, t: number, payday: boolean) {
  if (!s.staff?.length) return;
  if (payday) {
    const paid = s.staff.filter((m) => m.owed > 0);
    payWages(s, R, t);
    if (s.cash < 0) for (const m of paid) feel(m, 'overdraft', -18, t);
  }
  for (const m of [...s.staff]) {
    if (m.notice === undefined || m.notice > t) continue;
    const pay = owedTo(m), name = STAFF_BY_ID[m.id].name;
    s.cash -= pay;
    s.life.wages = cents((s.life.wages ?? 0) + pay);
    if (R && pay > 0) R.bills.push({ name: `Last wages ${name}, ${m.owed} day${m.owed === 1 ? '' : 's'}`, amount: pay, ts: t, wage: true });
    drop(s, m.id);
    (s.staffLeft ??= {})[m.id] = { ts: t, quit: true };
    if (R) (R.staffNews ??= []).push(`${name} left on ${weekday(t)}, after notice.`);
  }
  for (const m of s.staff) {
    if (m.from > t) continue;
    if (m.days === 0 && m.id === 'gus' && Math.max(s.dirt, s.garbage) >= 60) feel(m, 'dirty', -20, t);
    const w = aDay(m);
    m.due = cents(owedTo(m) + w);
    m.days++; m.owed++;
    s.today.wages = (s.today.wages ?? 0) + w;
    if (R) R.wages = (R.wages ?? 0) + w;
    credit(s, R, m.id, { days: 1 });
  }
}

/** Closing time: each person looks back on the day. Very low for several closings in a row: they give notice. */
export function staffEvening(s: GameState, R: Report | null, t: number, T: DayStats) {
  for (const m of s.staff ?? []) {
    if (m.from > t || m.days === 0) continue;
    if (m.id === 'tomas') {
      const lost = T.lost / Math.max(1, T.sales + T.lost);
      if (lost > 0.25) feel(m, 'empty', -9, t); else if (lost > 0.12) feel(m, 'empty', -5, t); else if (T.customers > 0) feel(m, 'full', 3, t);
      if (T.angry) feel(m, 'angry', -4 * Math.min(2, T.angry), t);
      if (T.sales > 0 && T.priceWeighted / T.sales > 1.15) feel(m, 'prices', -4, t);
    } else if (m.id === 'priya') {
      const w = T.waste / Math.max(200, T.sales);
      if (w > 0.12) feel(m, 'waste', -9, t); else if (w > 0.06) feel(m, 'waste', -5, t); else if (w < 0.03) feel(m, 'nowaste', 3, t);
    } else feel(m, 'steady', 2, t);
    m.low = m.mood < MOOD_VERY_LOW ? m.low + 1 : 0;
    if (m.low >= NOTICE_AFTER && m.notice === undefined) {
      m.notice = morning(t, NOTICE_DAYS);
      if (R) (R.staffNews ??= []).push(`${STAFF_BY_ID[m.id].name} gave notice on ${weekday(t)}. Last day: ${weekday(m.notice - DAY_MS)}.`);
    }
  }
}

// ---------- questions from employees ----------

interface AskAnswer { text: string; mood: number; cash?: number; rep?: number; energy?: number; result: string }
interface AskDef { key: string; text: string; answers: AskAnswer[] }
const ASKS: Record<StaffId, AskDef[]> = {
  tomas: [
    { key: 'credit', text: 'Ms. Okafor is $6 short today. Can she pay next time?', answers: [
      { text: 'Yes. We know her.', mood: 6, cash: -6, rep: 1, result: 'The $6 goes in the book, and Ms. Okafor tells the street. Reputation +1.' },
      { text: 'Take one thing out of the bag.', mood: 0, result: 'Fair, if a little stiff. She leaves the coffee.' },
      { text: 'No. The price is the price.', mood: -6, result: 'Tomás tells her, and does not enjoy it.' }] },
    { key: 'early', text: 'Could I leave an hour early today? There is a school play.', answers: [
      { text: 'Go. I will take the till.', mood: 8, energy: -20, result: 'You close the till yourself: 20 energy.' },
      { text: 'Yes, if the shop is quiet.', mood: 3, result: 'It is quiet enough. A good evening for everybody.' },
      { text: 'Not today, sorry.', mood: -5, result: 'Tomás nods and stays.' }] },
    { key: 'chat', text: 'Some regulars like to talk. Do you want them talking, or paying?', answers: [
      { text: 'Talking. They come back.', mood: 5, result: 'Good. That is how Tomás works anyway.' },
      { text: 'Paying. There is a line.', mood: -4, result: 'The line is shorter. So are the conversations.' }] },
  ],
  priya: [
    { key: 'labels', text: 'Half the back room has no labels. Can I buy a label gun for $15?', answers: [
      { text: 'Buy it.', mood: 7, cash: -15, result: 'By noon every box has a date on it.' },
      { text: 'Use a marker for now.', mood: 1, result: 'The marker works. The handwriting is excellent.' },
      { text: 'It is fine as it is.', mood: -5, result: 'It is not fine, but Priya goes back to work.' }] },
    { key: 'shelter', text: 'The shelter on the corner would take what we cannot sell. May I bring it over?', answers: [
      { text: 'Yes, please do.', mood: 7, rep: 1, result: 'People notice. Reputation +1.' },
      { text: 'Only what is out of the packet.', mood: 2, result: 'A small bag goes over in the evening.' },
      { text: 'No, throw it out.', mood: -7, result: 'It goes in the bin. Priya says nothing, loudly.' }] },
    { key: 'order', text: 'You order more than we sell of some things. Do you want me to tell you?', answers: [
      { text: 'Always.', mood: 5, result: 'You will hear about it before the date does.' },
      { text: 'I read the numbers myself.', mood: -3, result: 'Fair enough. The numbers will be there.' }] },
  ],
  gus: [
    { key: 'mop', text: 'This mop has seen more shops than I have. A new one is $12.', answers: [
      { text: 'Get a good one.', mood: 6, cash: -12, result: 'Gus chooses for ten minutes. It is a good mop.' },
      { text: 'Next month.', mood: -2, result: 'Gus has heard "next month" before.' }] },
    { key: 'baker', text: 'The baker who had this corner never counted his till. Do you?', answers: [
      { text: 'Every evening.', mood: 4, result: 'Then you may last longer than the baker.' },
      { text: 'When I have the time.', mood: 0, result: 'So did the baker, says Gus.' },
      { text: 'That is my business.', mood: -5, result: 'It is. Gus goes back to the floor.' }] },
    { key: 'break', text: 'My knees want ten minutes at three o\'clock. Every day, if I may.', answers: [
      { text: 'Of course. Take a coffee too.', mood: 6, cash: -4, result: 'Gus sits down with a $4 coffee and gets up on time.' },
      { text: 'Ten minutes, fine.', mood: 3, result: 'Ten minutes it is, by the clock.' },
      { text: 'After closing.', mood: -6, result: 'The knees will have to wait.' }] },
  ],
};
const ASK_HOUR: Record<StaffId, number> = { tomas: 10, priya: 14, gus: 16 };

/** Now and then somebody asks something: one open question at a time, at least a week between two from the same person. */
export function staffAsks(s: GameState, R: Report | null, t: number) {
  const h = new Date(t).getHours();
  if (s.staffAsk && h === CLOSE_HOUR && t - s.staffAsk.ts > 20 * HOUR_MS) { // nobody answered by the next evening
    if (R) (R.staffNews ??= []).push(`${STAFF_BY_ID[s.staffAsk.who].name} had a question and settled it alone.`);
    s.staffAsk = undefined;
  }
  if (s.staffAsk) return;
  for (const m of s.staff ?? []) {
    if (ASK_HOUR[m.id] !== h || m.from > t || m.days < 2 || m.notice !== undefined) continue;
    if (m.lastAsk !== undefined && t - m.lastAsk < 7 * DAY_MS - 2 * HOUR_MS) continue;
    if (mulberry32(hash(s.seed, Math.floor(t / HOUR_MS), 707))() >= 0.35) continue;
    const id = (s.nextAskId ??= 1);
    s.nextAskId = id + 1;
    const list = ASKS[m.id];
    s.staffAsk = { id, who: m.id, key: list[(m.asked ?? 0) % list.length].key, ts: t };
    m.asked = (m.asked ?? 0) + 1;
    m.lastAsk = t;
    return;
  }
}

const askDef = (a: StaffAsk): AskDef | undefined => ASKS[a.who]?.find((d) => d.key === a.key);
export function describeAsk(a: StaffAsk): { who: string; job: string; text: string; answers: string[] } | null {
  const d = askDef(a); if (!d) return null;
  const r = STAFF_BY_ID[a.who];
  return { who: r.name, job: r.job, text: d.text, answers: d.answers.map((x) => x.text + (x.cash ? ` (${usd(-x.cash)})` : x.energy ? ` (${-x.energy} energy)` : '')) };
}
export function answerAsk(s: GameState, askId: number, idx: number, now: number): string {
  const a = s.staffAsk;
  if (!a || a.id !== askId) return '';
  const x = askDef(a)?.answers[idx];
  if (!x) return '';
  if (x.energy && s.energy + 1e-9 < -x.energy) return `You are too tired for that: it needs ${-x.energy} energy.`;
  if (x.cash && s.cash < -x.cash) return `Not enough cash (${usd(-x.cash)}).`;
  s.staffAsk = undefined;
  if (x.cash) { s.cash = cents(s.cash + x.cash); s.today.extra = cents((s.today.extra ?? 0) - x.cash); }
  if (x.energy) s.energy += x.energy;
  if (x.rep) moveRep(s, x.rep, 'staff', now, a.who);
  const m = member(s, a.who);
  if (m && x.mood) feel(m, x.mood >= 5 ? 'yes' : x.mood > 0 ? 'ok' : 'no', x.mood, now);
  return x.result + (x.mood > 0 ? ` Mood +${x.mood}.` : x.mood < 0 ? ` Mood ${x.mood}.` : '');
}

// ---------- money, for the screens ----------

/** How many days this person will be owed on the morning of `billTs` (the day that starts then is paid a week later). */
export function daysOwedBy(m: StaffMember, nextHour: number, billTs: number): number {
  let n = m.owed;
  const d = new Date(Math.max(nextHour, m.from));
  d.setMinutes(0, 0, 0);
  if (d.getHours() !== OPEN_HOUR || d.getTime() < Math.max(nextHour, m.from)) { const t = morning(d.getTime() - 1); d.setTime(t); }
  while (d.getTime() < billTs && (m.notice === undefined || d.getTime() < m.notice)) { n++; d.setDate(d.getDate() + 1); }
  return n;
}
export const wagesPerDay = (s: GameState, now: number) => (s.staff ?? []).filter((m) => m.from <= now).reduce((a, m) => a + aDay(m), 0);

/** What a wage has to earn: how much more the shop must sell a day to cover it, from the share of sales it really keeps. */
export function salesToCover(s: GameState, id: StaffId): number {
  let sales = 0, cogs = 0;
  for (const d of s.days.slice(-7)) { sales += d.sales; cogs += d.cogs; }
  const keep = sales > 200 ? Math.max(0.15, Math.min(0.7, (sales - cogs) / sales)) : 0.4;
  return Math.round(dayWage(id) / keep / 5) * 5;
}

/** One line on what somebody did. */
export function doneLine(id: StaffId, d: StaffDone): string {
  const n = (x: number, one: string, many = one + 's') => `${Math.round(x)} ${Math.round(x) === 1 ? one : many}`;
  if (id === 'tomas') return d.customers >= 1 ? `Served the busy hours: about ${n(d.customers, 'customer')} and ${usd(Math.round(d.sales))} more than with an empty till.` : (d.came ?? 0) >= 1 ? 'At the till, but hardly anybody found something to buy.' : 'At the till. No busy hours yet.';
  if (id === 'priya' && !d.unpacked && d.saved >= 1) return `Sold about ${n(d.saved, 'item')} before the date ran out. No deliveries to unpack.`;
  if (id === 'priya') return d.unpacked || d.saved >= 1 ? `Unpacked ${n(d.unpacked, 'delivery', 'deliveries')}${d.saved >= 1 ? ` and sold about ${n(d.saved, 'item')} before the date ran out` : ''}.` : 'No deliveries to unpack yet.';
  return d.cleaned >= 1 || d.bags >= 1 ? `Cleaned the floor (${Math.round(d.cleaned)}% dirt in all) and took out ${n(d.bags / 25, 'bag')} of garbage.` : 'The floor is clean and the bins are empty.';
}
