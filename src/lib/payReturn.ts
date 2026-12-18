// Where a person goes back to after paying: the report they opened the buy window from (2026-12-19).
// The checkout is a separate page, so the report's id is kept for the tab only (sessionStorage), under the checkout's own id.
// Nothing about the paper is kept, only the report's id, and only if it looks like one.
const KEY = 'resync.payReturn.';
const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function store(): Store | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}

export function rememberResultReturn(checkoutId: string, resultId: string, where: Store | null = store()): void {
  if (!checkoutId || !SAFE_ID.test(resultId)) return;
  try { where?.setItem(KEY + checkoutId, resultId); } catch { /* storage switched off: the page just has no back button */ }
}

export function resultReturnFor(checkoutId: string, where: Store | null = store()): string | null {
  if (!checkoutId) return null;
  try {
    const value = where?.getItem(KEY + checkoutId) ?? null;
    return value && SAFE_ID.test(value) ? value : null;
  } catch { return null; }
}
