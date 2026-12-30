import { describe, expect, it } from 'vitest';
import { advance, cancelStanding, liveStanding, newGame, setStanding, standingDraft, findStanding, standingAt, nextRunAfter } from '../src/sim/engine';
import { nextRev, saveAction } from '../src/sim/savesync';

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h, 0, 0, 0).getTime();
const MON_10 = at(2027, 1, 4, 10);
const game = () => { const s = newGame(21, MON_10); s.cash = 3000; s.opened = true; return s; };
const ranOrders = (s: ReturnType<typeof game>) => s.orders.filter((o) => o.standing).length;

describe('bug 1: saving an edit keeps a paused repeat order paused', () => {
  it('draft from a paused order is paused; saving it buys nothing', () => {
    const s = game();
    setStanding(s, MON_10, 'coffee', { qty: 10 });
    advance(s, at(2027, 1, 5, 10), 'away');
    const t = at(2027, 1, 5, 10);
    setStanding(s, t, 'coffee', { paused: true });
    const d = standingDraft(findStanding(s, 'coffee'), t);
    expect(d.paused).toBe(true);
    const before = ranOrders(s);
    setStanding(s, t, 'coffee', { qty: d.qty + 5, days: d.days, paused: d.paused }); // what "Save change" does
    advance(s, at(2027, 1, 7, 10), 'away');
    expect(ranOrders(s)).toBe(before);
    expect(standingAt(findStanding(s, 'coffee')!, nextRunAfter(t)).qty).toBe(15);
  });
  it('a new order starts running', () => { expect(standingDraft(undefined, MON_10).paused).toBe(false); });
});

describe('bug 3: a cancelled order is gone at once', () => {
  it('liveStanding is empty right after cancel, once the order has run', () => {
    const s = game();
    setStanding(s, MON_10, 'coffee', { qty: 10 });
    const t = at(2027, 1, 5, 10);
    advance(s, t, 'away');
    expect(liveStanding(s, 'coffee', t)).toBeDefined();
    cancelStanding(s, t, 'coffee');
    expect(findStanding(s, 'coffee')).toBeDefined(); // still there until 06:00
    expect(liveStanding(s, 'coffee', t)).toBeUndefined();
  });
  it('setting it up again revives it', () => {
    const s = game();
    setStanding(s, MON_10, 'coffee', { qty: 10 });
    const t = at(2027, 1, 5, 10);
    advance(s, t, 'away');
    cancelStanding(s, t, 'coffee');
    setStanding(s, t, 'coffee', { qty: 20 });
    expect(liveStanding(s, 'coffee', t)).toBeDefined();
  });
});

describe('bug 4: a stale tab never overwrites a newer save', () => {
  it('writes only when nobody saved after what this tab loaded', () => {
    expect(saveAction(3, 3)).toBe('write');
    expect(saveAction(3, 0)).toBe('write'); // nothing stored yet
    expect(saveAction(3, 5)).toBe('adopt'); // another tab saved newer
  });
  it('a write is always newer than what it replaced', () => { expect(nextRev(3, 3)).toBe(4); });
});
