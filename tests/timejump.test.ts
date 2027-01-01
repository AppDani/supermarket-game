import { describe, expect, it } from 'vitest';
import { HOUR_MS, PRODUCT_BY_ID } from '../src/sim/data';
import { advance, newGame, placeOrder, setPlanSlot } from '../src/sim/engine';
import { nextHint } from '../src/sim/hints';
import {
  arrivalPhrase, arrivalShort, clampChoice, defaultChoice, describeJump, hourRange, jumpDelta, jumpTs,
} from '../src/sim/timejump';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();
const MON_1020 = at(2027, 1, 4, 10, 20);

describe('time jump', () => {
  it('today starts at the next full hour and never offers the past', () => {
    expect(hourRange(MON_1020, 0)).toEqual({ min: 11, max: 23 });
    expect(jumpDelta(MON_1020, { dayOffset: 0, hour: 10 })).toBeNull();
    expect(jumpDelta(MON_1020, { dayOffset: 0, hour: 11 })).toBe(40 * 60_000);
    // exactly on the hour: the same hour is "now", not a jump
    expect(jumpDelta(at(2027, 1, 4, 10, 0), { dayOffset: 0, hour: 10 })).toBeNull();
    expect(jumpDelta(at(2027, 1, 4, 10, 0), { dayOffset: 0, hour: 11 })).toBe(HOUR_MS);
  });
  it('after 23:00 there is no hour left today, so the picker moves to tomorrow', () => {
    const late = at(2027, 1, 4, 23, 30);
    expect(hourRange(late, 0)).toBeNull();
    expect(clampChoice(late, { dayOffset: 0, hour: 23 })).toEqual({ dayOffset: 1, hour: 23 });
    expect(jumpDelta(late, { dayOffset: 0, hour: 23 })).toBeNull();
  });
  it('clamps anything backwards into the future', () => {
    for (const hour of [-3, 0, 5, 10, 11, 30]) {
      for (const dayOffset of [-2, 0, 1, 3, 99]) {
        const c = clampChoice(MON_1020, { dayOffset, hour });
        const d = jumpDelta(MON_1020, c);
        expect(d).not.toBeNull();
        expect(d!).toBeGreaterThan(0);
      }
    }
  });
  it('tomorrow 07:00 from Monday 10:20 is 20h40m ahead', () => {
    const c = { dayOffset: 1, hour: 7 };
    expect(jumpTs(MON_1020, 1, 7)).toBe(at(2027, 1, 5, 7));
    expect(jumpDelta(MON_1020, c)).toBe(at(2027, 1, 5, 7) - MON_1020);
    const d = describeJump(MON_1020, c)!;
    expect(d.title).toBe('Jump to tomorrow 07:00');
    expect(d.detail).toContain('21 hours');
  });
  it('describes later days by weekday and big gaps in days', () => {
    expect(describeJump(MON_1020, { dayOffset: 3, hour: 14 })!.title).toBe('Jump to Thu 14:00');
    expect(describeJump(MON_1020, { dayOffset: 7, hour: 7 })!.detail).toContain('7 days');
    expect(describeJump(MON_1020, { dayOffset: 0, hour: 14 })!.title).toBe('Jump to today 14:00');
    expect(describeJump(MON_1020, { dayOffset: 0, hour: 9 })).toBeNull();
  });
  it('default choice is the next morning, or 07:00 today in the small hours', () => {
    expect(defaultChoice(MON_1020)).toEqual({ dayOffset: 1, hour: 7 });
    expect(defaultChoice(at(2027, 1, 4, 3))).toEqual({ dayOffset: 0, hour: 7 });
  });
  it('crosses a daylight-saving change by wall-clock time', () => {
    // US spring forward 2027-03-14: 02:00 -> 03:00 local. Jumping to 07:00 the next morning still lands on 07:00 local.
    const sat = at(2027, 3, 13, 20);
    const t = jumpTs(sat, 1, 7);
    expect(new Date(t).getHours()).toBe(7);
    expect(t).toBeGreaterThan(sat);
  });
  it('jumping runs the same hourly simulation as waiting', () => {
    const a = newGame(7, MON_1020), b = newGame(7, MON_1020);
    const target = MON_1020 + jumpDelta(MON_1020, { dayOffset: 1, hour: 7 })!;
    advance(a, target, 'away');
    for (let t = MON_1020; t < target; t += 20 * 60_000) advance(b, Math.min(target, t + 20 * 60_000), 'away');
    advance(b, target, 'away');
    expect(b.cash).toBeCloseTo(a.cash, 6);
    expect(b.nextHour).toBe(a.nextHour);
  });
});

describe('delivery wording', () => {
  it('says today, tomorrow or in N days', () => {
    expect(arrivalPhrase(MON_1020, at(2027, 1, 4, 14))).toBe('today 14:00');
    expect(arrivalPhrase(MON_1020, at(2027, 1, 5, 7))).toBe('tomorrow 07:00');
    expect(arrivalPhrase(MON_1020, at(2027, 1, 6, 7))).toBe('in 2 days (Wed 07:00)');
    expect(arrivalPhrase(at(2027, 1, 4, 23, 50), at(2027, 1, 5, 7))).toBe('tomorrow 07:00');
    expect(arrivalShort(MON_1020, at(2027, 1, 4, 14))).toBe('Today 14:00');
    expect(arrivalShort(at(2027, 1, 4, 23, 50), at(2027, 1, 5, 7))).toBe('Tue 07:00');
    expect(arrivalShort(MON_1020, at(2027, 1, 8, 7))).toBe('Fri 07:00');
  });
});

describe('what to do now', () => {
  const noon = at(2027, 1, 4, 12);
  it('asks the player to open the shop first', () => {
    expect(nextHint(newGame(1, noon), noon).id).toBe('open');
  });
  it('points at a waiting customer before anything else', () => {
    const s = newGame(1, noon); s.opened = true;
    s.questions = [{ id: 1, kind: 'req', item: 'rice', ts: noon }];
    expect(nextHint(s, noon).id).toBe('question');
  });
  it('tells you to unpack boxes', () => {
    const s = newGame(1, noon); s.opened = true;
    s.lots.push({ pid: 'milk', qty: 10, unitCost: 1.3, arrive: noon, exp: null, boxed: true, orderId: 5 } as any);
    const h = nextHint(s, noon);
    expect(h.id).toBe('unpack');
    expect(h.cta!.act).toBe('unpack:hillside');
  });
  const stocked = (s: ReturnType<typeof newGame>, skip?: string) => {
    s.lots = s.shelves.filter((p): p is string => !!p && p !== skip).map((pid) => ({ pid, qty: 500, unitCost: 1, arrive: 0, exp: null, boxed: false, orderId: 0 } as any));
  };
  it('warns about low stock with no order on the way, and stays quiet once one is coming', () => {
    const s = newGame(1, noon); s.opened = true; s.dirt = 0; s.garbage = 0; s.energy = 0;
    const pid = s.shelves.find(Boolean)!;
    stocked(s, pid);
    const h = nextHint(s, noon);
    expect(h.id).toBe('order');
    expect(h.text).toContain(PRODUCT_BY_ID[pid].name);
    s.cash = 1000;
    placeOrder(s, noon, [{ pid, qty: 50 }]);
    expect(nextHint(s, noon).id).not.toBe('order');
  });
  it('when closed with an empty tomorrow plan it points at the shelves', () => {
    const night = at(2027, 1, 4, 22);
    const s = newGame(1, night); s.opened = true; s.dirt = 0; s.garbage = 0; s.energy = 0;
    stocked(s);
    s.plan = s.plan.map(() => null);
    expect(nextHint(s, night).id).toBe('plan');
  });
  it('always returns something to do or a reason to wait', () => {
    const s = newGame(1, noon); s.opened = true;
    expect(nextHint(s, noon).text.length).toBeGreaterThan(5);
  });
});

import { requestList, requestState } from '../src/sim/requests';
import { dismissRequest } from '../src/sim/engine';

describe('customer requests: state and clearing', () => {
  const t0 = at(2027, 1, 4, 7);
  const base = () => {
    const s = newGame(11, t0); s.opened = true; s.cash = 5000;
    s.plan = s.plan.map((p) => (p === 'toilet' ? null : p)); s.shelves = [...s.plan];
    s.requests = { apples: 12, oat: 4 }; s.reqLast = { apples: t0 };
    return s;
  };
  it('not stocked yet: open, with an Order it action', () => {
    const s = base();
    const st = requestState(s, 'apples', t0);
    expect(st.state).toBe('open');
    expect(st.action!.act).toBe('tab:orders');
    const l = requestList(s, t0);
    expect(l.open.map((r) => r.id)).toEqual(['apples', 'oat']); // most asked first
    expect(l.waiting).toHaveLength(0);
  });
  it('items we do not sell can only be dismissed, and come back when asked again', () => {
    const s = base();
    expect(requestState(s, 'oat', t0).state).toBe('unavailable');
    dismissRequest(s, 'oat');
    expect(requestList(s, t0).open.map((r) => r.id)).toEqual(['apples']);
    s.requests.oat += 1;
    expect(requestList(s, t0).open.map((r) => r.id)).toContain('oat');
  });
  it('ordered: quiet, no action, says when it arrives', () => {
    const s = base();
    placeOrder(s, t0, [{ pid: 'apples', qty: 40 }]);
    const st = requestState(s, 'apples', t0);
    expect(st.state).toBe('ordered');
    expect(st.label).toBe('Ordered, arrives tomorrow 07:00');
    expect(st.action).toBeUndefined();
    expect(requestList(s, t0).waiting.map((r) => r.id)).toEqual(['apples']);
  });
  it('delivered but boxed asks you to unpack; in the back room asks you to stock it', () => {
    const s = base();
    s.lots.push({ pid: 'apples', qty: 30, arrive: t0, exp: null, boxed: true, unitCost: 0.45, orderId: 7 } as any);
    expect(requestState(s, 'apples', t0).action!.act).toBe('unpack:hillside');
    s.lots[s.lots.length - 1].boxed = false;
    expect(requestState(s, 'apples', t0)).toMatchObject({ state: 'inback', action: { act: 'shelf:apples' } });
  });
  it('planned for tomorrow, then on the shelf: both quiet', () => {
    const s = base();
    s.lots.push({ pid: 'apples', qty: 500, arrive: t0, exp: null, boxed: false, unitCost: 0.45, orderId: 0 } as any);
    setPlanSlot(s, 8, 'apples');
    expect(requestState(s, 'apples', t0).state).toBe('planned');
    s.shelves = [...s.plan];
    expect(requestState(s, 'apples', t0).state).toBe('onshelf');
  });
  it('clears itself after a full day on the shelf and reports what sold', () => {
    const s = base();
    s.lots.push({ pid: 'apples', qty: 5000, arrive: t0, exp: null, boxed: false, unitCost: 0.45, orderId: 0 } as any);
    setPlanSlot(s, 8, 'apples'); s.shelves = [...s.plan];
    s.requests.apples = 12;
    advance(s, t0 + 20 * HOUR_MS, 'away');
    expect(requestList(s, s.nextHour).handled).toHaveLength(0); // not yet a full day
    expect(requestList(s, s.nextHour).waiting.map((r) => r.id)).toEqual(['apples']);
    advance(s, t0 + 26 * HOUR_MS, 'away');
    const l = requestList(s, s.nextHour);
    expect(l.waiting.concat(l.open).map((r) => r.id)).not.toContain('apples');
    expect(l.handled).toHaveLength(1);
    expect(l.handled[0].asked).toBeGreaterThanOrEqual(12);
    expect(l.handled[0].sold).toBeGreaterThan(0);
    expect(l.handled[0].label).toMatch(/^Requests for apples: handled, \d+ sold since$/);
    expect(s.report!.handled![0].id).toBe('apples');
    // the cumulative count the economy reads is untouched
    expect(s.requests.apples).toBeGreaterThanOrEqual(12);
  });
  it('taking it off the shelf resets the day', () => {
    const s = base();
    s.lots.push({ pid: 'apples', qty: 5000, arrive: t0, exp: null, boxed: false, unitCost: 0.45, orderId: 0 } as any);
    setPlanSlot(s, 8, 'apples'); s.shelves = [...s.plan];
    advance(s, t0 + 12 * HOUR_MS, 'away');
    expect(s.reqSince!.apples).toBeDefined();
    s.shelves = s.shelves.map((p) => (p === 'apples' ? null : p)); s.plan = [...s.shelves];
    advance(s, t0 + 14 * HOUR_MS, 'away');
    expect(s.reqSince!.apples).toBeUndefined();
  });
});
