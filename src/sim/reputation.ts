// Answers that move the reputation at once, remembered for the reputation panel. (The closing itself is judgeDay in engine.ts.)
import type { GameState, RepAnswerKind } from './types';

/** An answer that moves the reputation right away, kept for the reputation panel until the next closing. */
export function moveRep(s: GameState, d: number, k: RepAnswerKind, ts: number, item?: string) {
  const was = s.rep;
  s.rep = Math.max(0, Math.min(100, s.rep + d));
  if (s.rep === was) return;
  const l = (s.repSince ??= []);
  l.unshift({ k, d: Math.round((s.rep - was) * 100) / 100, ts, ...(item ? { item } : {}) });
  if (l.length > 12) l.length = 12;
}
