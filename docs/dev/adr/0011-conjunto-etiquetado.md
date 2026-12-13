# ADR 0011: Formato y lugar del conjunto etiquetado

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 4 (#38)

## Contexto

La calibración asistida por MIDI (apartado 5.4) compara lo que dice el piano digital con lo que estima el micrófono, y esa misma captura debe alimentar las pruebas de regresión del detector. Hay que decidir qué se guarda, en qué formato y dónde vive.

## Decisión

**Una toma es audio mono más los eventos MIDI que sonaron a la vez.** Se graba en el dispositivo solo cuando el usuario lo activa, con un piano digital conectado y el micrófono escuchando.

- **Audio:** PCM de 16 bits con signo, mono, a la frecuencia de análisis (unos 16 kHz tras el diezmado), máximo 60 s por toma (1,9 MB). Es la señal que entra al análisis, antes de la ganancia del perfil.
- **Eventos:** `NoteEvent` de la Fase 3 con `t` en milisegundos desde la primera muestra del audio. Los instantes del MIDI se convierten a la línea del audio con `AudioClockBridge`.
- **Metadatos:** dispositivo de entrada, frecuencia de muestreo, fecha y la afinación, ganancia y latencia del perfil activo.
- **En el dispositivo:** tabla `labelledTakes` de Dexie (versión 4, junto a `calibrationProfiles`), con el audio como `ArrayBuffer`.
- **Exportación:** JSON `{ "version": 1, "kind": "pianolab-takes", "takes": [...] }` con el audio en base64. Desde Ajustes se descarga y se copia a `tests/fixtures/audio/takes/`.
- **Regresión:** `tests/unit/listen-regression.test.ts` evalúa cada toma de esa carpeta con el mismo banco del spike: agrupa los eventos en acordes (pulsaciones a menos de 60 ms), toma la verdad del MIDI y mide aciertos y falsos aciertos contra rivales. Si la carpeta está vacía, se usan las tomas renderizadas del spike.

## Alternativas descartadas

- **WAV:** cabecera estándar, pero obliga a un segundo archivo para el MIDI y no cabe en IndexedDB mejor que un `ArrayBuffer`.
- **Guardar el cromagrama en lugar del audio:** ocupa menos, pero ata el conjunto a los parámetros actuales del detector y no permite repetir el spike con otra ventana.
- **Subir las tomas a un servidor:** la app no envía datos fuera del dispositivo (apartado 1 del plan).

## Consecuencias

- El conjunto crece solo cuando el usuario graba con su piano. En el repositorio hay tomas renderizadas desde los samples, no grabaciones de micrófono reales, hasta que el usuario exporte las suyas.
- Cambiar el formato exige subir `version` y mantener la lectura de la anterior.
