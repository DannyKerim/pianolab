# ADR 0019: Estilo de la canción y estilo automático de la banda

- **Estado:** aceptada
- **Fecha:** 2026-10-23
- **Fase:** 5 (ampliación posterior)

## Contexto

El Escenario ofrecía cuatro estilos (balada, pop, vals y reggaetón) sin decir cuál corresponde a cada canción. Para el Canon de Pachelbel ninguno encajaba y no había forma de saber cuál era "el original".

## Decisión

**La canción indica su estilo.** Directiva propia `{style: clasico}` (también `{estilo: …}`), sin acentos ni mayúsculas. El parser la guarda en `Song.style` sin validarla: el núcleo no conoce el catálogo. Un valor desconocido se ignora al resolver.

**Estilo `auto` por defecto.** El ajuste `bandStyleId` vale `auto`: suena el estilo que indica la canción y, si no indica ninguno, el que pide su compás (`styleForTime`: 3 tiempos, vals; 2 tiempos, folk; 6, 9 y 12 corcheas, balada; el resto, pop). Elegir un estilo concreto lo fija para todas las canciones. El ajuste se guarda con otra clave que el anterior (`bandStyle`, que valía `pop` para cualquiera que hubiera tocado un ajuste) para que nadie quede fijado en pop sin haberlo elegido.

**La interfaz lo dice.** Junto al selector, "Suena Clásico" y de dónde sale: la canción, su compás o lo elegido (con el estilo de la canción si difiere). La opción de la canción lleva "(la de la canción)".

**Tres estilos más:** clásico (sin batería, bajo en blancas y acorde latiendo en cada pulso), folk (raíz y quinta, acorde a contratiempo, en 4, 3, 2 y 6 tiempos) y blues (shuffle con bajo caminando). Siguen siendo datos (ADR 0015).

## Alternativas descartadas

- **Guardar el estilo en la biblioteca, no en el texto:** el texto es la fuente de verdad (ADR 0014) y viaja con el archivo.
- **Un selector sin más:** no dice cuál usar.
- **Deducir el estilo de los acordes:** frágil; el compás ya da una pista razonable.

## Consecuencias

- Las canciones del corpus y de los ejemplos llevan `{style}`.
- Quien ya había elegido un estilo en los ajustes vuelve a Automático y puede volver a elegirlo.
