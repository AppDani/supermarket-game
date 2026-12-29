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
}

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
  interest: number;
  priceWeighted: number; // sum of sales * (price/usual) for fairness
  soldOut: { pid: string; at: number }[];
}

export interface SoldOut { pid: string; at: number }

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
  bills: { name: string; amount: number; ts: number }[];
  interest: number;
  requests: Record<string, number>;
  questions: number;
  deliveries: { orderId: number; ts: number }[];
  cashStart: number;
  cashEnd: number;
  repStart: number;
  repEnd: number;
  boxedHours: number; // hours in which a delivery was sitting unpacked
  notes: string[];
}

export interface LifeStats {
  sales: number;
  cogs: number;
  waste: number;
  lost: number;
  bills: number;
  interest: number;
  ordered: number;
  days: number;
}

export interface DayRecord extends DayStats { dayNo: number; ts: number }

export interface GameState {
  v: 1;
  seed: number;
  startTs: number;
  skipMs: number; // hidden skip-ahead offset added to the phone's clock
  nextHour: number; // start of the next hour to simulate
  cash: number;
  rep: number;
  energy: number;
  energyTs: number;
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
  requests: Record<string, number>;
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
