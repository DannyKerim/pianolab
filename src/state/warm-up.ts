/**
 * Prepara el audio (Tone.js y los samples) sin estorbar a la primera pintura: en cuanto el usuario
 * toca o pulsa algo, o si no, cuando el navegador está ocioso tras unos segundos (ADR 0033). Es
 * lo que decide cuándo se descarga Tone; reproducir un acorde llama a `prepare()` por su cuenta.
 */
export const WARM_UP_DELAY_MS = 3000;

const GESTURES = ['pointerdown', 'keydown', 'touchstart'] as const;
const warmed = new WeakSet<object>();

export function warmUpAudio(engine: { prepare(): Promise<void> }): void {
  if (warmed.has(engine)) return;
  warmed.add(engine);

  const run = () => {
    for (const gesture of GESTURES) globalThis.removeEventListener?.(gesture, run);
    clearTimeout(timer);
    void engine.prepare().catch(() => {});
  };
  for (const gesture of GESTURES) {
    globalThis.addEventListener?.(gesture, run, { once: true, passive: true });
  }
  const timer = setTimeout(() => {
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => void })
      .requestIdleCallback;
    if (idle) idle(run);
    else run();
  }, WARM_UP_DELAY_MS);
}
