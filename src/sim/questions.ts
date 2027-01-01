// Customer questions and requests: 2 or 3 answers each, with a visible consequence.
import { PRODUCT_BY_ID, REQUEST_ITEMS } from './data';
import { okStock } from './engine';
import { moveRep } from './reputation';
import type { GameState, Question, RepAnswerKind } from './types';

export interface QuestionView { who: string; text: string; answers: string[] }

const WHO = ['A regular', 'Someone in a hurry', 'A woman with a pram', 'A student', 'An older gentleman'];

export function describe(s: GameState, q: Question): QuestionView {
  const okafor = q.kind === 'req' && (q.item === 'lactosefree' || q.item === 'oat');
  const who = okafor || q.id % 5 === 0 ? 'Ms. Okafor' : WHO[q.id % WHO.length];
  if (q.kind === 'fresh') {
    return {
      who, text: 'Is this bread from today?',
      answers: ['Yes, it came this morning.', 'It is from yesterday. Half price?', 'Check the date on the label.'],
    };
  }
  if (q.kind === 'price') {
    const p = PRODUCT_BY_ID[q.pid ?? 'bread'];
    return {
      who, text: `Why is the ${p.name.toLowerCase()} $${s.prices[p.id].toFixed(2)}?`,
      answers: ['It is a fair price for what it is.', 'Fine. 10% off, just for you.'],
    };
  }
  const item = REQUEST_ITEMS.find((i) => i.id === q.item)!;
  const have = !!item.pid && s.shelves.includes(item.pid) && okStock(s, item.pid) > 0;
  return {
    who, text: `Do you have ${item.name}?`,
    answers: [have ? 'Yes, it is on the shelf. Let me show you.' : 'Not yet. I will try to get it.', 'Sorry, the shop is too small.', 'Try Crane\'s Market across the street.'],
  };
}

function bump(s: GameState, d: number, k: RepAnswerKind, ts: number, item?: string) { moveRep(s, d, k, ts, item); if (d < 0) s.today.angry = (s.today.angry ?? 0) + 1; }

/** Apply the chosen answer. Returns a short result line. */
export function answer(s: GameState, qid: number, idx: number, now: number): string {
  const q = s.questions.find((x) => x.id === qid);
  if (!q) return '';
  s.questions = s.questions.filter((x) => x.id !== qid);
  if (q.kind === 'fresh') {
    if (idx === 0) {
      const today = new Date(now); today.setHours(0, 0, 0, 0);
      const fresh = s.lots.some((l) => l.pid === 'bread' && !l.boxed && l.qty > 0 && l.arrive >= today.getTime());
      if (fresh && okStock(s, 'bread') > 0) { bump(s, 1, 'fresh', now); return 'She smiles and takes two loaves. Reputation +1.'; }
      bump(s, -4, 'stale', now);
      return 'She checks the label. Not today\'s bread. Trust lost. Reputation -4.';
    }
    if (idx === 1) {
      bump(s, 2, 'honest', now); s.cash -= 1.25; s.today.sales -= 0; s.today.lost += 1.25;
      return 'Honest answer. She still buys it, at half price (-$1.25). Reputation +2.';
    }
    return 'She reads the label herself and nods.';
  }
  if (q.kind === 'price') {
    const p = PRODUCT_BY_ID[q.pid ?? 'bread'];
    if (idx === 0) {
      if (s.prices[p.id] <= p.usual * 1.1) { bump(s, 1, 'fairprice', now, p.id); return 'She agrees it is fair. Reputation +1.'; }
      bump(s, -1, 'highprice', now, p.id);
      return `The usual price is $${p.usual.toFixed(2)}. She puts it back. Reputation -1.`;
    }
    const disc = s.prices[p.id] * 0.1;
    s.cash -= disc; s.today.sales -= 0;
    bump(s, 1, 'discount', now, p.id);
    return `You take $${disc.toFixed(2)} off. Reputation +1.`;
  }
  if (idx === 0) {
    const it = REQUEST_ITEMS.find((i) => i.id === q.item);
    if (it?.pid && s.shelves.includes(it.pid) && okStock(s, it.pid) > 0) { bump(s, 1, 'request', now, q.item); return 'She finds it on the shelf. Reputation +1.'; }
    bump(s, 1, 'request', now, q.item); return 'You promise to look into it. Reputation +1.';
  }
  if (idx === 1) return 'Fair enough. She understands.';
  bump(s, -1, 'sentaway', now, q.item);
  return 'She leaves a little annoyed. Reputation -1.';
}
