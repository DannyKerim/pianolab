# ADR 0015: Formato de los estilos de la banda

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 5 (#51)

## Contexto

La banda fantasma toca bajo, batería y pad en cuatro estilos (balada, pop, vals y reggaetón). Hay que decidir si los patrones viven en código o en datos y dónde se calcula lo que suena.

## Decisión

**Los patrones son datos en `src/content/band-styles.ts`.** Cada estilo lista, por número de pulsos del compás, un `BarPattern`: golpes de bajo (`root`, `fifth`, `octave`), de batería (`kick`, `snare`, `hat`) y de pad, todos con su posición en pulsos desde el inicio del compás y su velocidad. Un estilo sin patrón para un compás usa el patrón genérico de `src/core/song/band.ts`.

**El cálculo es puro y vive en el núcleo.** `planBand(song, style)` (`src/core/song/band.ts`) recibe el tipo `BandStyle` definido en el núcleo, nunca importa el contenido, y devuelve una lista ordenada de `BandEvent` con el pulso de la canción en que suenan. El bajo toca la raíz (o el bajo escrito en un acorde con barra) entre Do2 y Si2; el pad usa `voiceLead` de la teoría y se renueva al cambiar de acorde. La batería no depende del acorde. Un acorde que no se puede tocar (`N.C.`) deja en silencio bajo y pad.

**La reproducción no sabe de estilos.** El transporte recibe la lista de eventos y la reparte por pulsos; cambiar de estilo reconstruye la lista.

## Alternativas descartadas

- **Patrones en código dentro del motor:** mezclan música con temporización y no se pueden probar sin audio.
- **Archivos MIDI como estilos:** más fieles, pero pesan, necesitan un lector y no se adaptan a compases distintos.

## Consecuencias

- Añadir un estilo es añadir datos. Las pruebas recorren todos los estilos y todos los compases del corpus.
- El volumen por pista (`bass`, `drums`, `pad`, `click`) va en dB sobre el bus del piano y se guarda en los ajustes.
