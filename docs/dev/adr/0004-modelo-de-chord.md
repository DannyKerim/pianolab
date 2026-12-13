# ADR 0004: Modelo de `Chord`

- **Estado:** aceptada
- **Fecha:** 2026-10-21
- **Fase:** 2

## Contexto

La Fase 1 modela solo triadas (`Triad`, `TriadQuality`, `TriadNote`). La Fase 2 añade séptimas, suspendidos, add9, acordes con bajo, inversiones y acordes dentro de una tonalidad. Los contratos de la Fase 1 (funciones exportadas de `src/core/theory/` y sus 125 pruebas) no deben romperse.

## Decisión

**Un `Chord` general que contiene a `Triad`.** `Chord` tiene `rootPitchClass`, `quality: ChordQuality`, `notes: readonly ChordNote[]` y un `bass` opcional. `ChordQuality` es la unión de `TriadQuality` y las ocho calidades nuevas: `dominant7`, `major7`, `minor7`, `halfDiminished7`, `diminished7`, `sus2`, `sus4` y `add9`. `ChordNote` añade los roles `seventh` y `ext` (segunda, cuarta o novena) a los de `TriadNote`. Estructuralmente un `Triad` es un `Chord`, de modo que las funciones de nombre y símbolo aceptan los dos sin cambiar su firma.

**Una sola tabla de calidades.** Intervalos, fórmula, sufijo, etiqueta y ortografía de la raíz viven en `chords.ts`. `triads.ts` conserva sus exportaciones y delega en esa tabla.

**Inversión y bajo son cosas distintas.** La inversión es una disposición (voicing) y se calcula al colocar el acorde en notas MIDI (`voicing.ts`). El bajo (slash) es una nota extra de la mano izquierda que forma parte del símbolo (`C/E`). Un acorde invertido no cambia de símbolo; uno con bajo, sí.

**Número de inversiones.** Las cuatriadas tienen tres (1.ª, 2.ª, 3.ª). Triadas, suspendidos y add9 tienen dos: en add9 la tercera inversión devolvería la raíz al bajo y no aporta nada didáctico.

**Ortografía.** Una tabla explícita por familia de calidad, como en la Fase 1. Dentro de una tonalidad, el acorde hereda la ortografía de la escala (en Fa# mayor, el vii° es Mi#dim y no Fa dim).

## Alternativas descartadas

- **Sustituir `Triad` por `Chord`:** obligaba a reescribir las pruebas de la Fase 1 y los componentes sin ganar nada.
- **Calcular nombres con `Chord.get` de Tonal.js:** devuelve símbolos ambiguos (`M7`, `maj7`, `Δ`) y ortografías que no controlamos. Tonal sigue haciendo solo la aritmética de intervalos.
- **Inversión como parte del `Chord`:** mezclaría teoría con presentación y obligaría a comparar acordes ignorando ese campo.

## Consecuencias

- `buildTriad` y `buildChord` coinciden para las cuatro calidades de triada (hay una prueba de equivalencia).
- El Teclado sigue sin saber de teoría: recibe roles y etiquetas por props. Se añade el rol visual `bass`.
