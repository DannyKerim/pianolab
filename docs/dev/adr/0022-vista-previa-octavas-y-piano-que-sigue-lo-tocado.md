# ADR 0022: Vista previa, octava de cada mano y piano que sigue lo tocado

- **Estado:** aceptada
- **Fecha:** 2026-10-29
- **Fase:** 5 (ampliación posterior)

## Contexto

Tras probar el Escenario y Tocar progresión salieron seis ajustes: el piano debía seguir donde se toca, estar activo antes de empezar, poder previsualizar la progresión o la canción, orden fijo de los elementos (acordes sobre el piano y metrónomo debajo), elegir la octava de cada mano y quitar las letras D e I de las teclas.

## Decisión

- **Piano que sigue lo tocado** (`Keyboard`, `followPlayed`). Se anotan los ataques de los últimos dos segundos, de cualquier entrada, y al soltar (con una pausa de 180 ms) la ventana se centra en el punto medio entre la nota más grave y la más aguda. Con dos manos el punto medio queda entre ambas. Mientras un dedo sigue en la pantalla no se mueve nada, para no desplazar la tecla bajo el dedo. La guía (`highlights`) se mantiene siempre dentro de la ventana si cabe (`includeRange`). Se activa en Tocar, en el piano libre de Explorar y en el Escenario.
- **Piano libre antes de empezar.** Sin acorde pedido, Tocar progresión marca las notas que suenan con su nombre, con MIDI, teclado del ordenador o pantalla.
- **Vista previa.** `PlayState.startDemo` y `StageState.startPreview` ejecutan la pasada o la canción con la configuración vigente (tempo, compás, vueltas, rampa, bucle, banda, metrónomo y manos), la app toca los acordes con el piano (`playNote`, que no corta otras voces) y no se puntúa ni se guarda nada. En Tocar los golpes de cada mano se reparten con `setTimeout` por el compás; en el Escenario el acorde suena al llegar su pulso del transporte. Con todo parado, pulsar un acorde (`selectStep`, `selectChord`) lo muestra en el piano con sus colores de rol y lo toca de una vez.
- **Octava de cada mano.** `HandOctaves { right, left }` (por defecto 4 y 3; derecha de 3 a 6, izquierda de 2 a 5) sustituye a "octavas más abajo". Toda la progresión se desplaza las octavas enteras que acerquen su centro a la octava pedida, de modo que la conducción de voces no cambia. La izquierda siempre queda por debajo de la derecha: al chocar, la otra mano se aparta una octava. Si dos acordes anchos se pisan, la derecha sube una octava.
- **Orden fijo.** Acordes, piano, metrónomo, en Tocar progresión y en el Escenario.
- **Sin letras en las teclas.** Cada mano se distingue por su color y por la descripción de la tecla para lectores de pantalla, no por una inicial.

## Alternativas descartadas

- **Centrar la ventana en cada pulsación:** movería las teclas bajo el dedo en pantallas táctiles.
- **Vista previa en el reloj del audio también en Tocar:** el secuenciador de Tocar usa temporizador propio (ADR 0005) y para una demostración basta esa precisión.
- **Mantener `leftOctaves` y añadir una octava para la derecha:** dos ajustes acoplados difíciles de entender; con la octava absoluta de cada mano no hace falta pensar en diferencias.

## Consecuencias

- La octava es un ajuste del ejercicio, no de la sesión: cada `PlayState` y cada `StageState` guardan la suya.
- La vista previa del Escenario suena junto con la banda, que sale por su propio bus: si el usuario no quiere oír los acordes, usa Empezar.
