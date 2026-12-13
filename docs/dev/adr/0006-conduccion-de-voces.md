# ADR 0006: Algoritmo de conducción de voces

- **Estado:** aceptada
- **Fecha:** 2026-10-21
- **Fase:** 2

## Contexto

Al pasar de un acorde a otro, la mano se mueve menos si cada nota va a la más cercana. La Fase 2 debe sugerir la inversión con menor movimiento entre dos acordes y aplicarla a las progresiones.

## Decisión

**Búsqueda exhaustiva de candidatos.** Para el acorde siguiente se generan todas sus inversiones (como mucho cuatro) en tres octavas (el colocado por defecto y una octava arriba y abajo). Son 12 candidatos como máximo.

**Coste.** El movimiento total entre dos disposiciones es la suma de las distancias en semitonos entre voces emparejadas. Con el mismo número de notas, el emparejamiento óptimo es el que respeta el orden de altura. Con distinto número (triada a séptima), un emparejamiento que conserva el orden por programación dinámica deja sin pareja las notas sobrantes, que no cuestan.

**Desempates.** A igual movimiento gana la inversión más baja (fundamental antes que 1.ª) y después la disposición más cercana al centro del teclado (Do4 a Si4). Un pequeño término del centro evita que una progresión larga se desplace hacia los extremos.

**Límites.** La nota más grave no baja de Do3 (48) y la más aguda no pasa de Sol5 (79).

**Casos de referencia en las pruebas.** Do a Fa baja a Do-Fa-La (3 semitonos), Do a Sol da Si-Re-Sol (3), Do a Lam da Do-Mi-La (2).

## Alternativas descartadas

- **Algoritmo húngaro sobre notas sueltas:** permite cruces de voces que no suenan como una inversión.
- **Heurística de nota común:** no minimiza el movimiento total.

## Consecuencias

- Es una función pura en `src/core/theory/voicing.ts`, sin DOM.
- Si el resultado no convence en progresiones con séptimas, se pide una revisión puntual a Opus (apartado 8.3 del plan).
