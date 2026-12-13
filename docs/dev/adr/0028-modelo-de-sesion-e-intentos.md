# ADR 0028: Modelo de `PracticeSession` y `Attempt` y actualización de `ChordMastery`

- **Estado:** aceptada
- **Fecha:** 2026-11-03
- **Fase:** 6 (#62)

## Contexto

El plan (apartado 4.4) define `PracticeSession` (una por cada vez que se pulsa Empezar) y `Attempt` (sesión, acorde, veredicto, desviación, notas que faltan y sobran, fuente). `FASE_6.md` dejó abierto si los intentos van dentro de la sesión o en una tabla aparte. El resumen lee los intentos por compás de una sesión; la comparación con la anterior lee solo sus métricas; la Fase 7 mostrará el historial de puntuaciones por canción.

## Decisión

**Dos tablas en Dexie, versión 6** (`src/data/db.ts`):

| Tabla              | Índices                                     | Contenido                                                                                                                                                                                            |
| ------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `practiceSessions` | `id, songId, startedAt, [songId+startedAt]` | `PracticeSessionRecord`: canción, título, transposición, modo, parte, dos manos, tempo elegido y de partida, inicio, duración, puntuación, métricas (`SessionMetrics`), pasadas y si llegó al final. |
| `practiceAttempts` | `++id, sessionId`                           | `AttemptRecord`: orden, acorde, vuelta, compás, símbolo, estado, desviación, reacción, intentos fallidos, notas que faltaron, sobraron y se tocaron, fuente y si se dio por bueno.                   |

**Ciclo.** Al pulsar Empezar se guarda la sesión con `score: null`. Al parar o terminar, `finish` guarda la sesión puntuada y todos sus intentos en una sola transacción (borra antes los que hubiera de esa sesión, así que repetir el guardado no duplica). La vista previa no crea sesión. Las métricas se guardan ya calculadas: el historial y la comparación no tienen que leer los intentos.

**`ChordMastery`.** Al terminar, `masteryAnswers` da una respuesta por acorde distinto de la sesión (por su símbolo americano, `chord:Am`, de tipo `chord`): acierto si su precisión en la sesión, con los parciales a mitad, llega al 80 %. Una sesión sin nada tocado no responde. Un acorde que aparece ocho veces en la canción sube como mucho una caja por sesión, que es el ritmo que espera Leitner.

## Alternativas descartadas

- **Intentos dentro del registro de la sesión:** un único `put` y lectura directa del mapa de calor, pero cada lista de sesiones carga todos los intentos, y la Fase 7 necesita listar sesiones por canción sin ellos. Tampoco permite consultar un acorde a través de varias sesiones sin abrirlas todas.
- **Guardar cada intento al cerrarse:** más escrituras durante la práctica, justo cuando importa la latencia; a cambio solo se salvaría una sesión interrumpida por un cierre de la app, que de todos modos queda creada y sin puntuar.
- **Una respuesta de `ChordMastery` por intento:** subiría un acorde de la caja 0 a la 5 en una sola canción.

## Consecuencias

- La sesión que se cierra sin `finish` (la pestaña se cierra a mitad) queda con `score: null`; las consultas de historial la ignoran.
- La copia de seguridad de la Fase 7 debe exportar las dos tablas.
- Las tolerancias, la parte y el modo quedan guardados con la sesión, de modo que las puntuaciones de modos distintos se pueden separar al compararlas.
