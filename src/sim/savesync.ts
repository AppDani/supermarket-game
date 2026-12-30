// Two tabs of the game share one save. Every write carries a number that goes up; a tab whose number is
// older than the stored one is stale and must load the newer save instead of overwriting it.

/** `mine` = the revision this tab last loaded or wrote; `stored` = the revision in storage now. */
export function saveAction(mine: number, stored: number): 'write' | 'adopt' {
  return stored > mine ? 'adopt' : 'write';
}

export function nextRev(mine: number, stored: number): number {
  return Math.max(mine, stored) + 1;
}
