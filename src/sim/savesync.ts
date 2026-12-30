// Two tabs of the game share one save. Every write carries a number that goes up; a tab whose number is
// older than the stored one is stale and must load the newer save instead of overwriting it.

/** `mine` = the revision this tab last loaded or wrote; `stored` = the revision in storage now. */
export function saveAction(mine: number, stored: number): 'write' | 'adopt' {
  return stored > mine ? 'adopt' : 'write';
}

export function nextRev(mine: number, stored: number): number {
  return Math.max(mine, stored) + 1;
}

/** What the player is in the middle of, as far as adopting a newer save can invalidate it. */
export interface AdoptUi {
  soEdit: string | null;      // product id of the open repeat order editor
  soExisted: boolean;         // that order existed in the state this tab had (false: the player is setting up a new one)
  hasShopDraft: boolean;      // text typed in the shop name box
  shopWasOpen: boolean;       // the shop was already open in the state this tab had
}
export interface AdoptPlan { resetEditor: boolean; resetShopDraft: boolean; message: string | null }

/**
 * Adopting a newer save refreshes data only. The basket, open panels, overlays, scroll and typed text stay unless the
 * newer save makes them invalid: the order being edited no longer exists, or the shop name box is gone (shop now open).
 */
export function adoptPlan(ui: AdoptUi, next: { opened: boolean; standing?: { pid: string }[] }): AdoptPlan {
  const editorGone = ui.soEdit !== null && ui.soExisted && !(next.standing ?? []).some((s) => s.pid === ui.soEdit);
  const nameGone = ui.hasShopDraft && next.opened && !ui.shopWasOpen;
  const message = editorGone ? 'That repeat order was changed in another tab.' : nameGone ? 'The shop was opened in another tab.' : null;
  return { resetEditor: editorGone, resetShopDraft: nameGone, message };
}
