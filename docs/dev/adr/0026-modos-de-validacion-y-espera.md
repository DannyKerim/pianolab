# ADR 0026: Modos de validación y espera del modo estricto

- **Estado:** aceptada
- **Fecha:** 2026-11-03
- **Fase:** 6 (#56)

## Contexto

El plan (apartado 7, Fase 6) pide dos ejes de rigor (armónico y temporal) con dos preajustes, estricto y fluido, y uno personalizado. En estricto la canción espera en cada acorde hasta que se toca bien y la banda sostiene; en fluido sigue al tempo con una ventana de aceptación configurable. `FASE_6.md` dejó abierta la forma de esperar: pausar el transporte conservando la posición y sosteniendo lo que suena, o mantener el pulso y repetir en bucle hasta acertar.

## Decisión

**Modo = dos ejes y una ventana** (`src/core/practice/modes.ts`):

| Eje                  | Valores          | Estricto | Fluido             |
| -------------------- | ---------------- | -------- | ------------------ |
| Avance (`advance`)   | `wait`, `follow` | `wait`   | `follow`           |
| Notas (`harmony`)    | `exact`, `loose` | `exact`  | `loose`            |
| Ventana (`windowMs`) | 50 a 400 ms      | sin uso  | 150 ms por defecto |

"A medida" combina los dos ejes a voluntad y conserva la ventana. `exact` parte de las tolerancias de Ajustes (octava e inversión) y no admite duplicar notas; el bajo escrito se exige siempre (ADR 0007). `loose` admite cualquier inversión, octava y duplicación, y dos de tres notas son un parcial. A dos manos se permite repetir nota, porque cada mano toca el acorde entero. El modo se guarda en los ajustes (`stagePractice`) y no se cambia con la canción en marcha.

**Fluido.** El reloj no depende de lo tocado. Un acorde correcto vale entero si su ataque cae a `±windowMs` de su inicio y como parcial si llega fuera (sigue contando su desviación para la puntualidad). La latencia del micrófono ya se resta en el `ChordFrame` (Fase 4).

**Estricto: se mantiene el pulso y se repite el acorde.** `SongTransport.setHold({ from, to })` marca un tramo de pulsos; al programar el pulso que lo cruza, la posición vuelve a su principio en lugar de avanzar, como el bucle A-B pero sin contar vueltas. El reloj del audio sigue siendo continuo, así que clic y banda repiten el tramo sin hueco: es un vamp, que es como espera una banda real. El Escenario pone la espera al empezar cada acorde (en pulsos enteros, recortada al bucle A-B si lo hay) y la quita en cuanto el alineador da el acierto; la canción sigue al acabar el tramo en curso. Los pulsos repetidos llevan `held: true` para que el Escenario no los tome por acordes nuevos.

**Dar por bueno.** Con el micrófono, el detector puede no reconocer un acorde bien tocado (riesgo del plan). En estricto hay un botón para darlo por bueno: el alineador lo cierra como parcial, con `forced: true` y las notas que oyó, para poder revisarlo al mejorar la calibración.

## Alternativas descartadas

- **Pausar el transporte y sostener lo que suena:** exige parar la batería, alargar las notas del bajo y del pad sin final conocido y reanudar desde el mismo punto del compás. Con Tone las notas ya programadas tienen duración fija, así que sostenerlas obliga a reprogramar o cortar, y al reanudar la banda entra en seco. Además, sin pulso, el usuario pierde la referencia del tempo justo cuando más la necesita.
- **Repetir el compás entero:** si el compás tiene dos acordes, repetirlo vuelve a sonar el anterior, que ya se tocó bien. Repetir solo el acorde es más claro.
- **Decidir la espera al notificar el pulso:** el pulso ya está programado 150 ms antes. Por eso la espera la consulta el transporte al programar.

## Consecuencias

- Si el acierto llega en los últimos 150 ms del tramo, el transporte ya programó la repetición y el acorde suena una vuelta más antes de seguir. Es una espera de más, nunca un corte.
- En estricto la puntuación usa el tiempo de reacción en lugar de la puntualidad (ADR 0027).
- Las tolerancias de Ajustes (`strictOctave`, `strictInversion`) siguen valiendo en el Laboratorio; en el Escenario solo cuentan con notas exactas.
