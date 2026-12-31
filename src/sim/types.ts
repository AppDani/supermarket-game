export interface Lot {
  pid: string;
  qty: number;
  arrive: number;
  exp: number | null;
  boxed: boolean; // delivered but not unpacked yet: cannot be sold
  unitCost: number;
  orderId: number;
}

export interface OrderLine { pid: string; qty: number; unitCost: number }
export interface Order {
  id: number;
  lines: OrderLine[];
  placedTs: number;
  arriveTs: number;
  total: number;
  arrived: boolean;
  standing?: number; // placed by this standing order
}

/** A repeat order: placed automatically at 06:00 on the chosen weekdays, paid at order time, never into overdraft. */
export interface StandingFields { qty: number; days: number[]; paused: boolean }
export interface StandingOrder extends StandingFields {
  id: number;
  pid: string;
  supplier: string;
  from: number; // first 06:00 run this order may take part in
  pending?: { from: number; cancel?: boolean } & StandingFields; // a change that starts at that 06:00 run
}
export interface StandingRun { ts: number; pid: string; qty: number; cost: number; ok: boolean; arriveTs?: number }

export type QuestionKind = 'fresh' | 'price' | 'req';
export interface Question {
  id: number;
  kind: QuestionKind;
  pid?: string; // product (price question)
  item?: string; // requested item id
  ts: number;
}

export interface DayStats {
  sales: number;
  units: number;
  customers: number;
  lost: number; // lost sales in $
  cogs: number; // cost of goods sold
  waste: number; // cost of goods thrown away
  bills: number;
  wages?: number; // wages of the days worked (counted on the day itself, paid with the weekly bills)
  angry?: number; // customers sent away annoyed by an answer
  extra?: number; // small expenses (what you agreed to buy for an employee)
  interest: number;
  priceWeighted: number; // sum of sales * (price/usual) for fairness
  soldOut: { pid: string; at: number }[];
}

export interface SoldOut { pid: string; at: number }

/** What moves the reputation at closing time. */
export type RepCause = 'empty' | 'full' | 'pricey' | 'fair' | 'dirty' | 'clean' | 'garbage' | 'boxes' | 'asked' | 'cashier';
export interface Report {
  fromTs: number;
  toTs: number;
  hours: number;
  sales: number;
  units: number;
  customers: number;
  lost: number;
  lostBoxed: number;
  cogs: number; // cost of the goods that were sold
  questionsLeft: number; // asked while away or unanswered at closing, then dropped
  starterNote?: boolean;
  lostByPid: Record<string, number>;
  soldOut: SoldOut[];
  expired: { pid: string; qty: number; cost: number }[];
  bills: { name: string; amount: number; ts: number; wage?: true }[]; // wage: paid now, but counted as a cost on the days worked
  interest: number;
  requests: Record<string, number>;
  handled?: HandledReq[]; // requests that cleared themselves during this report
  wages?: number; // wages of the days worked during this report
  staff?: Partial<Record<StaffId, StaffDone>>; // what each employee did
  staffNews?: string[]; // somebody gave notice, left, or had a question
  standing?: StandingRun[]; // what the standing orders bought, and the runs they skipped
  questions: number;
  deliveries: { orderId: number; ts: number }[];
  cashStart: number;
  cashEnd: number;
  repStart: number;
  repEnd: number;
  repDays?: number; repTs?: number; // closings in this report, and the last one
  repWhy?: Partial<Record<RepCause, number>>; // points by reason, summed over those closings
  boxedHours: number; // hours in which a delivery was sitting unpacked
  notes: string[];
}

/** A customer request that cleared itself: its product stayed on the shelf, in stock, for a full day. */
export interface HandledReq { id: string; ts: number; asked: number; sold: number }

export interface LifeStats {
  sales: number;
  cogs: number;
  waste: number;
  lost: number;
  bills: number;
  interest: number;
  wages?: number; // wages paid
  ordered: number;
  days: number;
}

export interface DayRecord extends DayStats { dayNo: number; ts: number }

// ---------- employees ----------
export type StaffId = 'tomas' | 'priya' | 'gus';
/** What somebody did, counted for the report and the card. */
export interface StaffDone {
  days: number;
  came?: number; // Tomas: people served at busy hours whom an empty till would have lost, whether they found something or not
  customers: number; sales: number; // Tomas: those of them who bought something, and their money
  unpacked: number; saved: number; // Priya: deliveries unpacked, items sold on their last day that would have been thrown away
  cleaned: number; bags: number; // Gus: dirt points and garbage points taken away
}
/** One reason for the mood, newest first. `d` is what it did to the mood. */
export interface MoodCause { id: string; d: number; ts: number }
export interface StaffMember {
  id: StaffId;
  from: number; // the 07:00 they start
  owed: number; // days worked and not paid yet
  days: number; // days worked in all
  mood: number; // 0..100
  why: MoodCause[];
  low: number; // closings in a row with a very low mood
  notice?: number; // gave notice: leaves at this 07:00
  lastAsk?: number; // when they last asked something
  asked?: number; // how many questions so far (they come in turn)
  done: StaffDone; // since the last payday
}
/** A question from an employee, answered on the same kind of card as a customer's. */
export interface StaffAsk { id: number; who: StaffId; key: string; ts: number }

export interface GameState {
  v: 1;
  seed: number;
  startTs: number;
  skipMs: number; // hidden skip-ahead offset added to the phone's clock
  nextHour: number; // start of the next hour to simulate
  cash: number;
  rep: number;
  energy: number; // 0..100, up to 125 after coffee
  energyTs: number;
  energyScale?: 100; // saves from before the 100-point pool have no mark and are multiplied by 10 on load
  coffeeDay?: number; // dayNo of the coffees counted in `coffees`
  coffees?: number;
  panHint?: boolean; // the look-around hint has been shown
  dayNo: number;
  prices: Record<string, number>;
  shelves: (string | null)[]; // active today
  plan: (string | null)[]; // tomorrow's plan, applied at 07:00
  lots: Lot[];
  orders: Order[];
  nextOrderId: number;
  dirt: number;
  garbage: number;
  questions: Question[];
  nextQId: number;
  requests: Record<string, number>; // customers who asked, all time (the economy reads this)
  reqBase?: Record<string, number>; // how many of those are already handled or dismissed
  reqLast?: Record<string, number>; // when each item was last asked for
  reqSince?: Record<string, number>; // since when the item has been on the shelf and in stock
  reqSold?: Record<string, number>; // units sold since then
  handled?: HandledReq[]; // recently cleared requests, newest first
  standing?: StandingOrder[]; // repeat orders (old saves have none)
  nextStandingId?: number;
  standingLog?: StandingRun[]; // the last runs, newest first
  staff?: StaffMember[]; // employees (old saves have none)
  staffLeft?: Partial<Record<StaffId, { ts: number; quit: boolean }>>; // who left, when, and whether it was their own choice
  staffAsk?: StaffAsk; // the one open question from an employee
  nextAskId?: number;
  overdraftSince: number | null;
  bankrupt: null | { ts: number; reasons: string[] };
  today: DayStats;
  days: DayRecord[];
  life: LifeStats;
  report: Report | null;
  servedHours: Record<number, true>;
  serveCount: number;
  shopName?: string;
  leftoverQuestions?: number; // dropped at closing while you were present, reported next time
  starterNoteShown?: boolean;
  opened: boolean; // first visit crowd handled
}

export type Presence = 'away' | 'present';
