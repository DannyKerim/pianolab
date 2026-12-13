# ADR 0027: Métricas y puntuación de la sesión

- **Estado:** aceptada
- **Fecha:** 2026-11-03
- **Fase:** 6 (#58)

## Contexto

El plan pide precisión, puntualidad, tiempo de reacción, limpieza, racha y una puntuación de 0 a 100 "ponderada y documentada", y avisa del riesgo de una puntuación que castigue en lugar de motivar. `FASE_6.md` exige fijar pesos y el trato de los parciales antes de enseñarla.

## Decisión

`scoreSession(attempts, { advance, windowMs })` (`src/core/practice/score.ts`) recibe los intentos en el orden en que se tocaron y devuelve métricas y puntuación. Cada factor va de 0 a 1:

| Factor    | Peso | Cálculo                                                                                                                                                                                                                      |
| --------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Precisión | 0,50 | `(aciertos + parciales / 2) / acordes pedidos`                                                                                                                                                                               |
| Tiempo    | 0,25 | Fluido: media sobre los aciertos con desviación de 1 si `abs(d) ≤ W`, 0,5 si `≤ 2W`, 0 si más. Estricto: media sobre los aciertos de 1 si la reacción no pasa de la duración del acorde, 0,5 si no pasa del doble, 0 si más. |
| Limpieza  | 0,15 | Media sobre los acordes tocados de `max(0, 1 − sobrantes / 2)`: una nota de más resta la mitad, dos o más todo.                                                                                                              |
| Racha     | 0,10 | Mejor racha de aciertos / acordes pedidos.                                                                                                                                                                                   |

**Puntuación** = `round(100 × (0,5·precisión + 0,25·tiempo + 0,15·limpieza + 0,1·racha))`.

**Parciales.** Valen la mitad en la precisión y rompen la racha. Son parciales: un acorde incompleto o con el bajo equivocado (ADR 0007), un acorde correcto fuera de la ventana en fluido y, en estricto, el acierto que llega tras algún intento fallido o que se dio por bueno. El acorde dado por bueno no entra en el tiempo de reacción, porque mide al detector y no al usuario.

**Métricas visibles** (además de los factores): desviación media con signo y su desviación típica (fluido), aciertos dentro de la ventana, reacción media (estricto), notas sobrantes por acorde, mejor racha y racha actual (para el marcador en vivo).

## Por qué estos pesos

- La precisión es lo que se practica: pesa la mitad, de modo que tocar bien todos los acordes, aunque con tiempo irregular, ya da al menos 50.
- El tiempo pesa un cuarto: en fluido es la diferencia entre "sé los acordes" y "toco la canción". Los créditos escalonados son fáciles de comprobar a mano y perdonan un poco de margen (hasta el doble de la ventana vale la mitad).
- Limpieza y racha son matices. La racha pesa poco para que un fallo al principio no hunda una sesión buena.
- Una sesión perfecta vale 100; no tocar nada vale 0.

## Alternativas descartadas

- **Créditos continuos (por ejemplo, gaussianos) para el tiempo:** más finos, pero imposibles de comprobar de cabeza y difíciles de explicar en el resumen.
- **Restar por fallos:** puntuaciones negativas o que bajan al tocar más castigan probar.
- **Puntuar la racha por su cuadrado:** premia en exceso las sesiones largas sin fallos.

## Consecuencias

- La prueba `tests/unit/score.test.ts` reproduce dos sesiones simuladas (fluida y estricta) con el cálculo manual comentado.
- El marcador en vivo y el resumen usan la misma función; cambiar un peso exige un ADR nuevo.
- La rampa por pasadas (Fase 6, #60) usa la precisión de cada pasada, no la puntuación.
