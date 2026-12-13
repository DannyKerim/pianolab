# ADR 0013: Reloj de la banda y del metrónomo

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 5 (#52)

## Contexto

El ADR 0005 dejó el secuenciador de progresiones con un temporizador propio (`setTimeout` contra `performance.now()`) y avisó de que la banda fantasma y el metrónomo pedirían precisión de muestra. El ADR 0008 fijó `performance.now()` como línea de tiempo común de las entradas y creó `AudioClockBridge` para convertir el reloj del `AudioContext`. El criterio de la fase exige que banda, metrónomo y carril no se desvíen en 5 minutos (menos de 10 ms) y que la rampa de tempo no produzca saltos audibles.

## Decisión

**Programación con anticipación sobre `AudioContext.currentTime`, sin `Tone.Transport`.** Un temporizador de 25 ms (`SongTransport`, `src/engines/band/`) despierta, mira cuánto audio queda programado y añade los pulsos que caen en los próximos 150 ms. Cada pulso lleva su instante absoluto en segundos del `AudioContext`, así que un retraso del temporizador solo acorta la anticipación y nunca mueve un sonido. Metrónomo, bajo, batería y pad salen del mismo cálculo y no pueden separarse.

**Una función pura de tiempo.** `Timeline` (`src/core/song/timeline.ts`) convierte pulsos en segundos y al revés. Admite un tempo constante y una rampa lineal en pulsos (de `from` a `to` BPM en `n` pulsos) con forma cerrada: `t(b) = 60 · ln(bpm(b) / from) / pendiente`. No hay pasos de tempo, de modo que no se oyen saltos. Un cambio de tempo en marcha reancla la función en el siguiente pulso sin programar, sin hueco ni solape con lo ya programado.

**El bucle no corta el reloj.** El contador de pulsos de reproducción sigue creciendo; la posición en la canción salta de vuelta al inicio del bucle al llegar al final. El tiempo de audio es continuo, de modo que la vuelta no deja hueco.

**La interfaz de audio crece con lo programado.** `AudioOut` gana `audioTime()`, `schedule(events)`, `setTrackVolume(track, db)` y `cancelScheduled()`. `ToneAudioOut` crea las voces de la banda bajo demanda y las conecta al mismo bus que atenúa `duck` (el clic va aparte, como hasta ahora). `ReferenceTap` convierte cada nota programada a `performance.now()` con la hora del contexto y avisa a `subscribePlayed` (ADR 0012). La batería no se avisa: no tiene altura y no cambia el cromagrama por encima del ruido.

**El carril sigue al reloj del audio.** El transporte entrega cada pulso a la interfaz cuando `audioTime()` lo alcanza (retraso máximo de un ciclo del temporizador, sin acumulación) y expone `position()`, que calcula el pulso exacto desde `audioTime()` con `Timeline.beatAt`. La comparación de sincronía se hace sobre `position()` y sobre los instantes programados, no sobre los avisos.

**Convivencia con el secuenciador del ADR 0005.** El Laboratorio mantiene su secuenciador (acordes sueltos a 60 a 160 BPM, sin banda). El Escenario usa `SongTransport`. Son dos motores con un mismo contrato mínimo (`start`, `stop`, `setBpm`) y no comparten estado.

## Alternativas descartadas

- **`Tone.Transport`:** obliga a exponer Tone a la UI o a duplicar la interfaz de audio dentro del transporte, y añade un segundo reloj (los ticks del Transport) que hay que reconciliar con el `AudioContext` del bus de `duck`. La anticipación manual da la misma precisión con una función pura que se prueba sin navegador.
- **Seguir con el temporizador del ADR 0005:** el error de cada pulso depende del temporizador (de 4 a 20 ms en móvil con la pantalla apagada) y las cuentas del metrónomo y la banda se separarían.
- **`requestAnimationFrame` para dirigir el audio:** se detiene en segundo plano.

## Consecuencias

- La sincronía se mide con pruebas deterministas: reloj de audio falso, temporizador con retrasos aleatorios, 5 minutos a 100 BPM y comparación contra la línea ideal (error cero en lo programado; avisos del carril con retraso menor o igual que el periodo del temporizador).
- Con el micrófono, la latencia de salida del dispositivo mueve por igual el sonido de la banda y del metrónomo; la calibración (Fase 4) ya la compensa en el `ChordFrame`.
