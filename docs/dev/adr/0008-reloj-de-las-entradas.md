# ADR 0008: Reloj de las entradas

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 3

## Contexto

El apartado 4.3 del plan dice que `ChordFrame.t` va "en el reloj del AudioContext", y el 5.3 pide compensar la latencia al puntuar la puntualidad. Hay cuatro relojes en juego:

- Los eventos de puntero, de teclado y de Web MIDI llevan `timeStamp` en la línea de tiempo de `performance.now()`.
- El secuenciador (ADR 0005) programa con `performance.now()`.
- El audio programado (clics, banda de la Fase 5) usa `AudioContext.currentTime`, que avanza con el hardware.
- El micrófono (Fase 4) llegará en `currentTime` desde el AudioWorklet.

## Decisión

**La línea de tiempo común es `performance.now()` en milisegundos.** Es en la que ya vienen los eventos de entrada y la que usa el secuenciador, de modo que MIDI, toque, teclado del ordenador y metrónomo comparan marcas sin conversión.

**El contexto de audio se convierte al entrar, no al comparar.** `AudioClockBridge` (`src/engines/input/clock.ts`) guarda un par `{ contextTime, performanceTime }` obtenido de `AudioContext.getOutputTimestamp()` y convierte `currentTime` a milisegundos de `performance.now()` con `performanceTime + (contextTime - base) * 1000`. Lo usarán el micrófono (Fase 4) y el metrónomo de precisión de muestra (Fase 5). La función de conversión es pura y se prueba sin navegador.

**Marcas de MIDI.** Se usa `MIDIMessageEvent.timeStamp`. Si el navegador entrega 0 o un valor fuera de rango, se sustituye por `clock.now()`.

**El reloj se inyecta.** Las fuentes reciben un `InputClock` (`now()`); las pruebas pasan uno manual.

**Compensación de latencia.** No se aplica a MIDI (la latencia del cable es menor que 5 ms). Para el micrófono, la Fase 4 restará la latencia medida en la calibración antes de crear el `ChordFrame`.

## Alternativas descartadas

- **`AudioContext.currentTime` como línea común:** obliga a tener el contexto creado y desbloqueado para marcar un simple clic de ratón, y a convertir los `timeStamp` de todos los eventos del navegador.
- **`Date.now()`:** resolución de 1 ms y saltos al corregir el reloj del sistema.

## Consecuencias

- El plan dice "reloj del AudioContext"; esta decisión lo sustituye: `t` es siempre `performance.now()`.
- Con el temporizador propio (ADR 0005), un clic puede salir unos milisegundos tarde. Para puntuar con holgura de 150 ms es irrelevante; la Fase 5 pedirá precisión de muestra.
