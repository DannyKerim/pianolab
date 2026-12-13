# ADR 0005: Reloj de la progresión

- **Estado:** aceptada
- **Fecha:** 2026-10-21
- **Fase:** 2

## Contexto

La biblioteca de progresiones debe sonar a tempo, resaltar el acorde activo y cancelarse al instante cuando el usuario toca otra cosa. La interfaz `AudioOut` no cambia (`prepare`, `load`, `noteOn`, `noteOff`, `playNote`, `playChord`, `stop`), así que el secuenciado vive fuera de ella.

## Decisión

**Temporizador propio, no `Tone.Transport`.** El secuenciador (`src/engines/sequencer/`) recibe una lista de pasos con duración en pulsos y llama a un callback `onstep` en cada cambio de acorde. El audio sigue siendo `AudioOut.playChord`, que ataca con `tone.immediate()`.

**Sin deriva.** Cada paso se programa contra el instante absoluto previsto (`inicio del paso anterior + pulsos × 60000 / bpm`), no encadenando `setTimeout` de duración fija. Un retraso puntual no se acumula. Si el temporizador llega tarde, el paso se dispara de inmediato.

**Cambio de tempo.** `setBpm` se aplica al calcular el siguiente paso; el acorde que suena no se interrumpe.

**Cancelación.** `stop()` borra el temporizador, invalida la ejecución con un contador de generación y avisa con `onstop`. Quien lo posee corta el audio con `AudioOut.stop()`. El Laboratorio llama a `stop()` cuando el usuario elige otro acorde, otra tonalidad u otra progresión, y al desmontarse.

**Reloj inyectable.** El secuenciador usa `performance.now` y los temporizadores globales por defecto; las pruebas inyectan temporizadores falsos de Vitest.

## Alternativas descartadas

- **`Tone.Transport`:** da precisión de muestra, pero obligaba a ampliar `AudioOut` con el transporte (rompe el contrato) o a exponer Tone a los componentes. Con una latencia de temporizador de unos pocos milisegundos y acordes a 60 a 160 BPM, la diferencia no se oye.
- **`requestAnimationFrame`:** se detiene en pestañas en segundo plano.

## Consecuencias

- La banda fantasma y el metrónomo de la Fase 5 pedirán precisión de muestra. Entonces se redactará un ADR nuevo que reemplace al transporte de Tone detrás de la misma interfaz de secuenciador (`start`, `stop`, `setBpm`, `onstep`).
