# ADR 0031: Formato de la copia de seguridad, migración y fusión

- **Estado:** aceptada
- **Fecha:** 2026-11-09
- **Fase:** 7 (#84)

## Contexto

Todos los datos viven en IndexedDB del dispositivo (ADR 0002). La Fase 7 añade exportar e importar para cambiar de dispositivo o recuperarse de un borrado. `FASE_7.md` dejó abiertos tres puntos: un archivo o uno por tabla, cómo se migra una copia vieja y qué gana al fusionar. La importación nunca puede dejar la base a medias, y un archivo dañado o de otra versión no debe tocar nada.

## Decisión

**Un solo archivo JSON** (`pianolab-copia-AAAA-MM-DD.json`) con esta forma:

```json
{
  "format": "pianolab-backup",
  "version": 1,
  "appVersion": "1.0.0",
  "schema": 7,
  "exportedAt": 1762650000000,
  "counts": { "songs": 12, "practiceSessions": 40 },
  "tables": { "settings": [], "chordMastery": [], "songs": [] }
}
```

- `version` es la del **formato del archivo**; `schema` es la versión de Dexie con que se exportó (informativa). Los dos cambian por separado.
- `tables` lleva las nueve tablas: `settings`, `chordMastery`, `songs`, `practiceSessions`, `practiceAttempts`, `practiceDays`, `calibrationProfiles`, `midiSessions` y `labelledTakes`. El audio de las tomas (`ArrayBuffer`) va en base64, con los mismos ayudantes que ya usa el JSON de tomas.
- `counts` repite cuántos registros hay por tabla y se comprueba al importar: detecta un archivo cortado o editado a mano sin depender de una suma de comprobación.
- Las grabaciones (`midiSessions` y `labelledTakes`) pueden pesar varios MB: al exportar hay una casilla para dejarlas fuera. Una tabla ausente del archivo se trata como vacía.

**Validación antes de tocar nada.** `parseBackup(texto)` devuelve la copia o un error con motivo y no abre ninguna transacción. Rechaza: JSON ilegible o truncado, un `format` distinto, un `version` mayor que el soportado ("hecha con una versión más nueva de PianoLab"), `counts` que no cuadran y cualquier registro que no tenga las claves y tipos que su tabla necesita (el mensaje dice tabla y posición). Un solo registro inválido rechaza el archivo entero: una copia a medias engaña.

**Migración.** `MIGRATIONS` es una lista de funciones `n → n+1` sobre el objeto leído. Hoy solo existe la versión 1 y la lista está vacía; el día que cambie el formato se añade el paso y las copias viejas siguen entrando. Los registros de tablas se completan con los valores por defecto de la versión actual (por ejemplo `AppSettings`) para que una copia de una fase anterior no deje campos sin definir.

**Dos modos de importar**, siempre en una única transacción de Dexie sobre las nueve tablas (si algo falla se deshace todo):

| Modo           | Efecto                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Reemplazar** | Vacía las nueve tablas y carga las del archivo. El estado queda igual que el del dispositivo de origen, ajustes incluidos. |
| **Fusionar**   | Añade lo que falta sin duplicar y conserva lo local ante un empate.                                                        |

Reglas de la fusión, por tabla (la clave es la clave primaria de Dexie):

- `songs`, `calibrationProfiles`, `chordMastery`: si el id existe, gana el de `updatedAt` mayor; con empate se queda el local.
- `practiceSessions`, `midiSessions`, `labelledTakes`: si el id existe se omite (son registros que nunca se editan después de guardarse).
- `practiceAttempts`: solo se añaden los de sesiones que la fusión ha añadido; los de una sesión que ya estaba se descartan, así dos importaciones seguidas no duplican intentos.
- `practiceDays`: por día gana el mayor de los dos valores (`ms` y `sessions` por separado), no la suma, porque el mismo día exportado desde el mismo dispositivo daría el doble.
- `settings`: se mantienen los locales, salvo `seenExamples`, que se une, para que un ejemplo ya visto en el otro dispositivo no reaparezca. Quien quiera los ajustes del archivo usa Reemplazar.

La importación devuelve un resumen por tabla (añadidos, actualizados y omitidos) que la interfaz enseña. Antes de confirmar, la interfaz enseña lo que contiene el archivo (fecha, versión y recuentos).

## Alternativas descartadas

- **Un archivo por tabla (o un ZIP):** más piezas que el usuario puede perder o mezclar, y un ZIP exige una dependencia o su propio escritor.
- **Fusión por "gana el archivo":** pierde ediciones hechas en el dispositivo de destino desde la exportación.
- **Sumar `practiceDays` al fusionar:** duplica el tiempo si se importa dos veces la misma copia.
- **Suma de comprobación o firma:** protege de errores accidentales lo mismo que `counts` más la validación de tipos, con más código y sin ventaja real (el archivo lo escribe y lo lee el mismo usuario).
- **Importar lo válido y saltar lo roto:** deja una restauración parcial que nadie sabría detectar.

## Consecuencias

- Una tabla nueva de Dexie obliga a añadirla a `BACKUP_TABLES`, a su validador y a su regla de fusión; una prueba comprueba que cada tabla de `PianoLabDB` aparece en la copia.
- El archivo con tomas de audio puede ser grande; la casilla de grabaciones es la salida.
- El archivo no está cifrado: contiene las canciones y el historial del usuario. La guía de usuario lo dice.
