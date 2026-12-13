# ADR 0032: Objetivo diario, racha de días y recordatorio

- **Estado:** aceptada
- **Fecha:** 2026-11-09
- **Fase:** 7 (#82)

## Contexto

La Fase 7 pide un objetivo diario de práctica (20 minutos por defecto), una racha de días y un recordatorio opcional por notificación local. El tiempo debe salir de las sesiones del Escenario y del Laboratorio. Las sesiones del Escenario ya están en `practiceSessions`, pero el Laboratorio (Tocar y Escuchar) no guarda sesiones: solo actualiza `ChordMastery`. Y `FASE_7.md` deja abierto cómo se programa el recordatorio, porque las Notification Triggers no están en Chrome estable.

## Decisión

**Tabla `practiceDays` (Dexie, versión 7).** Una fila por día natural del dispositivo, con clave `day` (`AAAA-MM-DD`, hora local) y los campos `ms` (tiempo de práctica) y `sessions`. Es un acumulador: leer el progreso del día o la racha es una consulta por clave o por rango, sin recorrer sesiones ni intentos. Se incluye en la copia de seguridad (ADR 0031).

**Qué suma tiempo.**

- Al terminar una sesión del Escenario se suma su `durationMs` al día en que empezó y `sessions + 1`.
- En Tocar y Escuchar, cada respuesta (acierto o fallo) marca actividad. El tiempo entre dos respuestas se suma si el hueco es de 60 s o menos (pensar un acorde cuenta, irse a por un café no), y una ráfaga nueva (primera respuesta tras 5 minutos de calma) cuenta como una sesión. Se escribe en la base al pasar 15 s acumulados y al ocultar la pestaña, para no escribir en cada pulsación.

Todo el cálculo (clave de día, hueco máximo, racha) es código puro en `src/core/practice/progress.ts`.

**Racha.** Días naturales consecutivos con `ms > 0` o `sessions > 0`. La racha sigue viva si el último día con práctica es hoy o ayer (hoy aún puede completarse); si el último fue anteayer o antes, vale 0. Cambiar de huso horario o de fecha del sistema puede alterar la cuenta: se acepta, es un contador motivador, no un registro contable.

**Objetivo.** `AppSettings.dailyGoalMinutes` (20 por defecto, de 5 a 120 en pasos de 5; 0 lo desactiva). El avance del día se ve en una cinta compacta (barra con texto «12 de 20 min · racha 3 días») en el Laboratorio y en el Escenario, sin pantalla nueva. Alcanzar el objetivo se anuncia en una región `aria-live` y con texto, no solo con color.

**Recordatorio: aviso al abrir la app, no notificación programada.** Opciones evaluadas:

| Opción                                        | Resultado                                                                                                                                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notification Triggers (`showTrigger`)         | Sigue bajo prueba de origen y sin soporte en Chrome estable. Descartada.                                                                                                                           |
| Periodic Background Sync en el service worker | Solo Chrome instalado como PWA, el navegador decide cuándo despierta (24 h como mínimo, según la interacción), y exige cambiar `generateSW` por `injectManifest`. No es fiable para «a las 19:00». |
| Aviso al abrir o volver a la app              | Funciona sin conexión y sin servidor, en todos los navegadores. Solo avisa si la app está abierta.                                                                                                 |

Se implementa la tercera. Con el recordatorio activado (`reminderEnabled`, hora en `reminderTime`, por defecto 19:00), cuando la app está visible y es posterior a esa hora, el objetivo del día no está cumplido y hoy no se ha avisado ya, se muestra una notificación local con `registration.showNotification` (si el permiso está concedido) y siempre un aviso dentro de la app (descartable). La comprobación corre al abrir, al volver a la pestaña y una vez por minuto mientras está visible. El permiso de notificaciones se pide solo al activar el interruptor. Si el navegador no lo concede o no admite notificaciones, el recordatorio queda activo con el aviso dentro de la app, y el ajuste dice cuál es la situación del permiso.

## Alternativas descartadas

- **Calcular el tiempo desde `practiceSessions`:** deja fuera el Laboratorio, que es donde se pasa gran parte del tiempo, y obliga a recorrer sesiones para pintar la cinta.
- **Una sesión de práctica también para Tocar y Escuchar:** `PracticeSessionRecord` está pensada para una canción y sus intentos (ADR 0028); forzarla ensucia el historial por canción.
- **Contar solo el tiempo con la pestaña visible, medido por segundo:** más precisión de la necesaria y escrituras constantes.
- **Racha con tolerancia de un día de descanso:** más difícil de explicar; el objetivo diario ya es ajustable.

## Consecuencias

- Dexie sube a la versión 7 (nunca se edita la 6).
- El tiempo de práctica del Laboratorio es una estimación por actividad, no un cronómetro.
- Quien quiera una notificación con la app cerrada tendrá que esperar a una fase que adopte `injectManifest` o a que Chrome estabilice los triggers; el texto del ajuste no promete más de lo que hay.
