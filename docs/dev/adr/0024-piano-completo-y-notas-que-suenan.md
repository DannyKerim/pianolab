# ADR 0024: Piano completo en todas las vistas y notas que suenan siempre visibles

- **Estado:** aceptada
- **Fecha:** 2026-10-31
- **Fase:** 5 (ampliación posterior)

## Contexto

Cada vista elegía su rango del piano (Do2 a Do6 en Explorar y Escuchar, Do2 a Do7 en Tocar y el Escenario). Un teclado de 61 teclas llega al Do7, así que en Explorar las notas de la quinta octava no se veían. Además, solo el teclado del ordenador y la pantalla marcaban su tecla como pulsada: lo que llegaba por MIDI se veía únicamente si coincidía con una tecla resaltada. Con un acorde pulsado en el carril, el Do, el Mi o el Sol tocados en otra octava valían para el validador pero no se dibujaban en ningún sitio, y en Escuchar el MIDI no se leía.

## Decisión

- **Un solo rango.** `PIANO_LOW_MIDI` (21, La0) y `PIANO_HIGH_MIDI` (108, Do8) en `keyboard-layout.ts` son el valor por defecto de `Keyboard`; ninguna vista fija ya su rango. Cada tecla lleva su número MIDI estándar (el 60 es el Do4), de modo que un teclado de cualquier tamaño marca la tecla correcta. La ventana visible sigue centrándose en lo tocado (ADR 0022).
- **Notas que suenan, siempre.** Todas las vistas pasan a `Keyboard` el conjunto de notas que suenan (`externalPressed`): `play.notes`, `stage.notes` y, en Explorar y Escuchar, las del teclado MIDI. La tecla se dibuja pulsada tenga o no resaltado. Escuchar se conecta al MIDI, hace sonar sus notas si el usuario lo activó y las dibuja aunque el reto no haya empezado.
- **Otra octava, donde suena.** En el teclado guía, una nota que vale para el acorde pero suena en otra octava se dibuja en su tecla con el color de su papel y ✓, y la tecla de la guía de esa nota cuenta como tocada (con la octava exacta, esa nota sobra, como antes). A dos manos lleva el color de su mano.
- **Escenario parado.** Con un acorde pulsado en el carril, el veredicto (de cada mano, a dos manos) se calcula con lo que suena, para que lo tocado se vea y se juzgue aunque la canción no esté en marcha.
- **Inversiones opcionales en Tocar progresión.** Un interruptor "Usar inversiones", bajo la ayuda del teclado, apaga el movimiento de voces: cada acorde se toca en estado fundamental, también a dos manos (`rootPosition` en la colocación por ventana, ADR 0023).

## Alternativas descartadas

- **Rango por vista según el piano del usuario:** exige que el usuario lo configure y no resuelve las notas fuera del rango de cada vista.
- **Dibujar solo las notas resaltadas:** deja sin ver las correctas en otra octava.

## Consecuencias

- Con el piano de 88 teclas, en pantallas anchas ya no caben todas las teclas a la vez: aparecen los botones de graves y agudos y la ventana sigue lo que se toca.
- Las manos y la guía siguen limitados a Do2 a Do7, el rango de las ventanas por mano.
