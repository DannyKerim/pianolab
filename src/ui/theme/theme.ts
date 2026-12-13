export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pianolab:theme';

// Deben coincidir con --pl-bg de tokens.css.
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#f6f7fb',
  dark: '#0f1117',
};

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

/**
 * localStorage solo es una caché para pintar el tema antes de que cargue IndexedDB
 * (ver el script inline de index.html). Puede no estar disponible, así que nunca lanza.
 */
export function readCachedPreference(storage: Storage | undefined): ThemePreference {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return isThemePreference(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function cachePreference(storage: Storage | undefined, preference: ThemePreference): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Sin almacenamiento disponible: el tema se recupera de IndexedDB al arrancar.
  }
}

export function applyTheme(theme: ResolvedTheme, doc: Document = document): void {
  const root = doc.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}
