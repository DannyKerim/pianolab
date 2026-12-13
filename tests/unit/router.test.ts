import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTE, parseMode, parseRoute, routeHref } from '../../src/state/router.svelte';

describe('parseRoute', () => {
  it('reconoce las rutas conocidas', () => {
    expect(parseRoute('#/escenario')).toBe('escenario');
    expect(parseRoute('#laboratorio')).toBe('laboratorio');
  });

  it('cae en la ruta por defecto con hashes vacíos o desconocidos', () => {
    expect(parseRoute('')).toBe(DEFAULT_ROUTE);
    expect(parseRoute('#/inexistente')).toBe(DEFAULT_ROUTE);
  });

  it('genera enlaces que parseRoute entiende', () => {
    expect(parseRoute(routeHref('escenario'))).toBe('escenario');
  });
});

describe('modos del Laboratorio', () => {
  it('leen el modo de la subruta', () => {
    expect(parseMode('#/laboratorio/escuchar')).toBe('escuchar');
    expect(parseMode('#/laboratorio')).toBe('explorar');
    expect(parseMode('#/escenario')).toBe('explorar');
  });

  it('la subruta no cambia la ruta principal', () => {
    expect(parseRoute('#/laboratorio/escuchar')).toBe('laboratorio');
  });

  it('Tocar es un modo más', () => {
    expect(parseMode('#/laboratorio/tocar')).toBe('tocar');
    expect(routeHref('laboratorio', 'tocar')).toBe('#/laboratorio/tocar');
  });

  it('un modo desconocido cae en Explorar', () => {
    expect(parseMode('#/laboratorio/inexistente')).toBe('explorar');
  });

  it('genera enlaces que se entienden de vuelta', () => {
    expect(routeHref('laboratorio', 'escuchar')).toBe('#/laboratorio/escuchar');
    expect(routeHref('laboratorio', 'explorar')).toBe('#/laboratorio');
    expect(parseMode(routeHref('laboratorio', 'escuchar'))).toBe('escuchar');
  });
});

describe('practicar un acorde desde el Escenario', () => {
  it('el enlace lleva al modo Tocar con el acorde', async () => {
    const { parseChordParam, practiceChordHref } = await import('../../src/state/router.svelte');
    const href = practiceChordHref('F#m7');
    expect(href).toBe('#/laboratorio/tocar?acorde=F%23m7');
    expect(parseRoute(href)).toBe('laboratorio');
    expect(parseMode(href)).toBe('tocar');
    expect(parseChordParam(href)).toBe('F#m7');
    expect(parseChordParam('#/laboratorio/tocar')).toBeNull();
    expect(parseChordParam('#/laboratorio/tocar?otro=1&acorde=Bb')).toBe('Bb');
    expect(parseChordParam('#/laboratorio/tocar?acorde=%E0')).toBeNull();
  });
});
