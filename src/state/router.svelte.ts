export const ROUTES = ['laboratorio', 'escenario'] as const;
export type Route = (typeof ROUTES)[number];

export const DEFAULT_ROUTE: Route = 'laboratorio';

/** Modos del Laboratorio: subsecciones del menú lateral. */
export const LAB_MODES = ['explorar', 'escuchar', 'tocar'] as const;
export type LabMode = (typeof LAB_MODES)[number];

const DEFAULT_MODE: LabMode = 'explorar';

function isRoute(value: string): value is Route {
  return (ROUTES as readonly string[]).includes(value);
}

function segments(hash: string): string[] {
  return hash.replace(/^#\/?/, '').replace(/\?.*$/, '').split('/');
}

/** Acorde que pide practicar la dirección (`#/laboratorio/tocar?acorde=Am`), o null. */
export function parseChordParam(hash: string): string | null {
  const query = /\?(.*)$/.exec(hash)?.[1];
  if (!query) return null;
  for (const pair of query.split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key !== 'acorde' || value === '') continue;
    try {
      return decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      return null;
    }
  }
  return null;
}

/** Enlace que abre el Laboratorio en modo Tocar con un acorde (símbolo americano). */
export function practiceChordHref(symbol: string): string {
  return `${routeHref('laboratorio', 'tocar')}?acorde=${encodeURIComponent(symbol)}`;
}

/** Convierte `#/escenario` o `#/laboratorio/escuchar` (también sin la barra) en una ruta conocida. */
export function parseRoute(hash: string): Route {
  const [name = ''] = segments(hash);
  return isRoute(name) ? name : DEFAULT_ROUTE;
}

/** Modo del Laboratorio que indica el hash; cualquier otra cosa cae en Explorar. */
export function parseMode(hash: string): LabMode {
  const [name, sub = ''] = segments(hash);
  if (name !== 'laboratorio') return DEFAULT_MODE;
  return (LAB_MODES as readonly string[]).includes(sub) ? (sub as LabMode) : DEFAULT_MODE;
}

export function routeHref(route: Route, mode?: LabMode): string {
  return route === 'laboratorio' && mode && mode !== DEFAULT_MODE
    ? `#/${route}/${mode}`
    : `#/${route}`;
}

class RouterState {
  current = $state<Route>(DEFAULT_ROUTE);
  mode = $state<LabMode>(DEFAULT_MODE);
  /** Acorde que se pidió practicar desde el Escenario; el modo Tocar lo recoge y lo borra. */
  chord = $state<string | null>(null);

  start(): () => void {
    const sync = () => {
      this.current = parseRoute(window.location.hash);
      this.mode = parseMode(window.location.hash);
      this.chord = parseChordParam(window.location.hash);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }

  /** Abre el Laboratorio en modo Tocar con un acorde. */
  practiceChord(symbol: string): void {
    this.current = 'laboratorio';
    this.mode = 'tocar';
    this.chord = symbol;
    window.location.hash = practiceChordHref(symbol);
  }

  /** El acorde ya se recogió: la dirección vuelve a la del modo, sin repetir la petición. */
  clearChord(): void {
    this.chord = null;
    const href = routeHref(this.current, this.current === 'laboratorio' ? this.mode : undefined);
    if (window.location.hash !== href) {
      history.replaceState(
        history.state,
        '',
        `${window.location.pathname}${window.location.search}${href}`,
      );
    }
  }

  /** Cambia de modo dentro del Laboratorio y lo refleja en la dirección. */
  setMode(mode: LabMode): void {
    this.current = 'laboratorio';
    this.mode = mode;
    const href = routeHref('laboratorio', mode);
    if (window.location.hash !== href) window.location.hash = href;
  }
}

export const router = new RouterState();
