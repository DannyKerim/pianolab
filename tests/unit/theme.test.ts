import { describe, expect, it } from 'vitest';
import {
  applyTheme,
  cachePreference,
  readCachedPreference,
  resolveTheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
} from '../../src/ui/theme/theme';

describe('resolveTheme', () => {
  it('respeta una preferencia explícita', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('sigue al sistema en modo "system"', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});

describe('caché de preferencia', () => {
  it('guarda y recupera la preferencia', () => {
    cachePreference(localStorage, 'dark');
    expect(readCachedPreference(localStorage)).toBe('dark');
  });

  it('ignora valores inválidos o ausentes', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'morado');
    expect(readCachedPreference(localStorage)).toBe('system');
    expect(readCachedPreference(undefined)).toBe('system');
  });

  it('no lanza si el almacenamiento falla', () => {
    const broken = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    } as unknown as Storage;
    expect(readCachedPreference(broken)).toBe('system');
    expect(() => cachePreference(broken, 'light')).not.toThrow();
  });
});

describe('applyTheme', () => {
  it('marca el documento y actualiza theme-color', () => {
    document.head.innerHTML = '<meta name="theme-color" content="" />';
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      THEME_COLORS.dark,
    );
  });
});
