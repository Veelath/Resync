// Light or dark look of the whole app. Saved in this browser and, when signed in, on the account (user_metadata.theme), so it follows the
// person to another browser. With nothing saved the device's own preference is used.

export type Theme = 'light' | 'dark';
export const THEME_KEY = 'resync_theme';

const isTheme = (value: unknown): value is Theme => value === 'light' || value === 'dark';

/** The theme saved in this browser, or null when the person never chose one. */
export function storedTheme(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): Theme | null {
  try { const value = storage?.getItem(THEME_KEY); return isTheme(value) ? value : null; } catch { return null; }
}

/** The device's preference. */
export function deviceTheme(match: (query: string) => { matches: boolean } = query => window.matchMedia(query)): Theme {
  try { return match('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
}

/** The theme saved on the account, or null. */
export function themeFromMetadata(meta?: Record<string, unknown> | null): Theme | null {
  return isTheme(meta?.theme) ? meta.theme : null;
}

export function saveTheme(theme: Theme, storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { storage?.setItem(THEME_KEY, theme); } catch { /* storage switched off: the choice lasts until the page is closed */ }
}

/** Puts the theme on the page. Only the colours change: nothing is rebuilt, so forms, ticks, templates and a running scan are kept. */
export function applyTheme(theme: Theme, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}
