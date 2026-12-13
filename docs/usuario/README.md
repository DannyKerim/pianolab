# Guía de usuario de PianoLab

PianoLab es una aplicación para aprender piano con acordes. Funciona en el navegador, se instala como app, trabaja sin conexión y guarda todo en tu dispositivo: ninguna canción, grabación ni dato de práctica sale de él.

Las imágenes cambian de tema según el de tu navegador.

## Índice

1. [Instalar la app](#instalar-la-app)
2. [Primer arranque](#primer-arranque)
3. [Laboratorio de Acordes](#laboratorio-de-acordes)
4. [Escenario](#escenario)
5. [Teclado MIDI](#teclado-midi)
6. [Micrófono y calibración](#micrófono-y-calibración)
7. [Objetivo diario y racha](#objetivo-diario-y-racha)
8. [Copia de seguridad](#copia-de-seguridad)
9. [Teclado del ordenador y accesibilidad](#teclado-del-ordenador-y-accesibilidad)
10. [Si algo no funciona](#si-algo-no-funciona)

Otros documentos: el [formato de las canciones](formato-de-canciones.md) (ChordPro, rejilla, dos manos y figuras) y los [temas avanzados](avanzado.md) (Bluetooth MIDI, latencia del micrófono, tomas para el detector y salida de audio).

## Instalar la app

PianoLab es una PWA: se instala desde el navegador y después funciona sin conexión.

- **Android (Chrome).** Abre https://pianolab-dzb.pages.dev, abre el menú de tres puntos y elige **Instalar aplicación** (o **Añadir a la pantalla de inicio**). Aparece un icono como el de cualquier app.
- **Ordenador (Chrome, Edge).** En la barra de direcciones aparece un icono de instalación; púlsalo y confirma.
- **Sin instalar.** También puedes usarla desde una pestaña normal. La primera vez necesita conexión para descargar la app; después queda guardada.

Cuando hay una versión nueva, la app lo avisa con un cuadro en la parte inferior ("Hay una nueva versión disponible"). Pulsa **Actualizar** cuando no estés tocando.

El sonido de piano se descarga la primera vez que suena el primer acorde y se guarda en el dispositivo.

## Primer arranque

La primera vez que abres la app aparece una bienvenida de tres pasos: el tema (claro, oscuro o el del sistema), la notación de los acordes (americana, con letras como `C`, `Dm` y `G7`, o latina, con `Do`, `Rem` y `Sol7`) y si tienes un teclado MIDI. Puedes saltarla con **Saltar** o con la tecla Esc y no vuelve a salir. Todo lo que elijas se puede cambiar después en **Ajustes**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/bienvenida-dark.png">
  <img src="img/bienvenida-light.png" alt="Bienvenida de primer uso con el primer paso: elegir el tema">
</picture>

La app tiene dos superficies, **Laboratorio** y **Escenario**, y una hoja de **Ajustes**. En el ordenador están en el menú de la izquierda; en el móvil, en la barra inferior. Los modos del Laboratorio (Explorar, Escuchar y Tocar) están debajo de Laboratorio en el menú lateral y, en el móvil, en un selector dentro de la página.

## Laboratorio de Acordes

### Explorar

Elige una raíz y una calidad (mayor, menor, séptima, suspendido y otras) y el piano muestra el acorde con el papel de cada nota: raíz, tercera, quinta y séptima, cada una con su color y su letra. Puedes:

- cambiar el bajo y la inversión;
- pulsar **Reproducir** para oírlo, en bloque o arpegiado;
- elegir una tonalidad y ver el grado y la función del acorde dentro de ella (tónica, subdominante, dominante), siempre con color, forma y texto;
- tocar progresiones famosas, transpuestas a la tonalidad que quieras;
- activar el **piano libre** y tocar cualquier nota o grupo de notas: la app reconoce el acorde.

Junto al nombre del acorde aparece su **nivel de dominio**: cinco casillas que se llenan a medida que lo practicas, con el número y el nombre del nivel. Un acorde que no has practicado dice "Sin practicar".

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/explorar-dark.png">
  <img src="img/explorar-light.png" alt="Modo Explorar con el acorde Am en el piano y su nivel de dominio">
</picture>

### Escuchar

Entrena el oído. La app toca un acorde y tú dices de qué calidad es (mayor, menor...) o qué grado ocupa en una tonalidad. Cada ejercicio es un nivel de la ruta de aprendizaje, y el selector dice cuántos de sus elementos dominas. Debajo del reto ves tu dominio de cada elemento y cuáles toca repasar.

El repaso sigue el sistema Leitner: un acierto sube el elemento una caja y aplaza su repaso; un fallo lo devuelve a la primera y reaparece pronto. Lo que llevas mucho sin repasar baja de nivel, porque se olvida.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/escuchar-dark.png">
  <img src="img/escuchar-light.png" alt="Modo Escuchar con una pregunta y el dominio de cada ejercicio">
</picture>

### Tocar

La app pide un acorde (o una progresión con metrónomo) y corrige lo que tocas al instante, con un teclado MIDI, con el micrófono, con el teclado del ordenador o con la pantalla. Marca con ✓, ≈ o ✕ cada nota acertada, casi acertada o fallada, y te dice qué notas faltan o sobran.

- **Un acorde.** Elige el nivel de la ruta: acordes de Do mayor, mayores y menores, disminuidos y aumentados, séptimas, suspendidos y add9. Debajo del selector ves cuántos acordes del nivel dominas y, desplegando **Dominio por acorde**, el nivel de cada uno. Cada acorde que aciertas o fallas actualiza su nivel.
- **Progresión.** Elige una progresión, la tonalidad, el tempo, el compás y cuántas veces se repite. Suena un compás de metrónomo y después los acordes. Puedes tocar a dos manos y repartir los golpes de cada una.
- Si vienes del resumen del Escenario con un acorde a repasar, Tocar lo practica una y otra vez hasta que pulses **Volver a los ejercicios**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/tocar-dark.png">
  <img src="img/tocar-light.png" alt="Modo Tocar con el nivel de la ruta y el dominio de cada acorde">
</picture>

En **Ajustes, Validación de acordes**, decides cuánta tolerancia tiene la corrección: octava exacta, notas repetidas como sobrantes e inversión pedida. Con todo apagado se acepta el acorde en cualquier octava e inversión.

## Escenario

El Escenario toca canciones en cifrado de acordes. El botón **Canciones** abre la biblioteca y el editor.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/escenario-dark.png">
  <img src="img/escenario-light.png" alt="Escenario con una canción de cuatro acordes y su carril">
</picture>

### Canciones

- **Biblioteca.** Busca por título, artista o letra. Si está vacía, añade las canciones de ejemplo (tres piezas clásicas de dominio público). Las canciones se guardan solo en tu dispositivo.
- **Editor.** Escribe o pega una canción, o importa un archivo `.cho`, `.chopro` o `.txt`. Hay tres formatos: ChordPro (`[C]letra`, con directivas como `{title: ...}`, `{tempo: 120}` y `{time: 4/4}`), rejilla de compases (`| C | Am G | F |`) y acordes escritos sobre la letra. El editor señala cada error con su línea y guarda un borrador si cierras el panel.
- **Transponer.** Con los botones −1 y +1 o eligiendo la tonalidad. **Guardar esta versión** crea una canción nueva.
- **Dos manos y figuras.** El botón **Manos** reparte la canción entre las dos manos, cada una en su octava y con su color en el teclado guía (naranja la derecha, cian la izquierda). Se pueden escribir arpegios, bajos y notas sueltas por mano; los detalles de la sintaxis están en el [formato de las canciones](formato-de-canciones.md).
- **Pentagrama.** En Ajustes, **Partitura y teclado**, el carril de acordes se puede cambiar por una partitura.

### Banda y metrónomo

La banda fantasma acompaña con bajo, batería y pad según el estilo (balada, pop, vals, reggaetón, clásico, folk o blues). En **Automático** suena el que indica la canción o, si no indica ninguno, el que corresponde a su compás. Hay cuenta previa de uno o dos compases, volumen por pista y rampa de tempo. Sin auriculares y con el micrófono, la banda baja de volumen mientras esperas el acorde, para que la app no se escuche a sí misma.

### Practicar y puntuar

Cada vez que pulsas **Empezar** se abre una sesión que se guarda en el dispositivo. **Vista previa** suena igual pero no puntúa.

| Modo     | Cómo funciona                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Estricto | La canción espera en cada acorde hasta que lo tocas bien y la banda lo repite mientras tanto. Pide las notas exactas, sin repetir ninguna. |
| Fluido   | La canción sigue al tempo. Un acorde vale entero si llega dentro de la ventana de aceptación (150 ms a cada lado por defecto).             |
| A medida | Combina el avance (esperar o seguir) y el rigor de las notas como prefieras.                                                               |

Además eliges qué se valida (ambas manos, solo el acorde o solo el bajo) y puedes activar la **rampa por pasadas**: empiezas al 60 % del tempo y subes un 5 % cada vez que completas una pasada con al menos un 90 % de precisión.

Mientras tocas, el marcador muestra precisión, racha y puntos, y el carril marca cada acorde con ✓, ≈, ✕ o –. En fluido indica si el último acorde llegó adelantado, a tiempo o atrasado; en estricto, cuánto tardaste en acertarlo.

### Resumen de la sesión

Al terminar ves la puntuación de 0 a 100 (precisión, tiempo, limpieza y racha), un mapa de calor por compás, los acordes que más fallaste y la comparación con la sesión anterior de esa canción. Cada acorde de la lista tiene un botón que te lleva al modo Tocar para repasarlo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/resumen-dark.png">
  <img src="img/resumen-light.png" alt="Resumen de una sesión con su puntuación y el mapa de calor por compás">
</picture>

### Historial por canción

En el panel **Canciones**, cada canción tiene un botón **Historial**. Muestra la evolución de la puntuación por modo (el estricto y el fluido van separados, con marcas distintas en la gráfica), una tabla con las últimas sesiones (fecha, modo, puntos, precisión, tiempo, tempo y duración) y un botón para borrar el historial de esa canción.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/historial-dark.png">
  <img src="img/historial-light.png" alt="Panel de canciones con el historial de una canción">
</picture>

## Teclado MIDI

PianoLab reconoce un teclado o piano digital por Web MIDI (Chrome, Edge y otros navegadores basados en Chromium; Safari no lo incluye).

1. Conecta el teclado por USB (en Android, con un adaptador OTG) o por Bluetooth.
2. Si en la bienvenida dijiste que tienes uno, la app lo conecta al abrir. Si no, abre el modo Tocar o el Escenario y pulsa **Conectar teclado MIDI**: el navegador te pedirá permiso. Solo se pide cuando lo pulsas.
3. En el panel MIDI eliges el dispositivo o escuchas todos. Si el teclado no tiene altavoces, activa **Sonar las notas MIDI**.

Si desconectas el teclado y lo vuelves a conectar, la app lo recupera sola. En Android, los teclados Bluetooth MIDI hay que emparejarlos primero con una app que gestione Bluetooth MIDI. Hay más detalles en el [temas avanzados](avanzado.md).

## Micrófono y calibración

El modo Tocar y el Escenario también escuchan un piano acústico o digital con el micrófono. El sonido se analiza en el dispositivo: no se graba ni se envía.

1. En **Ajustes, Micrófono y calibración**, pulsa **Calibrar**. Son seis pasos (micrófono, silencio, nivel, afinación, timbre y latencia) y llevan menos de dos minutos. El navegador pide permiso la primera vez que se usa el micrófono.
2. Guarda un perfil por cada situación (piano de casa, aula, otro instrumento) y elige el activo.
3. Ajusta, si hace falta, la sensibilidad, la ventana temporal, el rango del teclado que se analiza y la compensación de latencia.

Con auriculares el detector es más fiable. Sin ellos, la app baja su propio sonido al empezar cada acorde y descuenta del análisis lo que suena por el altavoz. En el modo estricto del Escenario con micrófono puedes dar por bueno un acorde que el detector no reconoce.

## Objetivo diario y racha

La cinta que ves bajo el título de cada superficie dice cuánto has practicado hoy frente a tu objetivo y cuántos días seguidos llevas practicando. El objetivo es de 20 minutos por defecto y se cambia en **Ajustes, Objetivo y recordatorio** (de 5 a 120 minutos, o desactivado).

- El tiempo sale de las sesiones del Escenario y de las respuestas en el Laboratorio (Tocar y Escuchar). Pensar un acorde cuenta; una pausa larga no.
- La racha suma días naturales seguidos con práctica. Sigue viva si ayer practicaste y hoy aún no lo has hecho.
- Al cumplir el objetivo, la cinta lo dice con texto y con una marca ✓, y los lectores de pantalla lo anuncian.

**Recordatorio.** Si lo activas, eliges una hora: pasada esa hora, si el objetivo del día no está cumplido, la app te avisa al abrirla o al volver a ella, con una notificación del sistema si diste permiso y siempre con un aviso dentro de la app. El permiso de notificaciones solo se pide al activar el recordatorio. La app no puede avisar si está cerrada.

## Copia de seguridad

**Ajustes, Copia de seguridad** guarda todos tus datos en un archivo JSON: ajustes, canciones, sesiones e intentos, dominio de acordes, días de práctica, perfiles de calibración y, si quieres, las grabaciones MIDI y de audio.

- **Descargar copia** crea el archivo. Guárdalo en un lugar seguro: no está cifrado y contiene tus canciones y tu historial.
- **Importar copia** lee un archivo, comprueba que está completo y te enseña qué contiene antes de tocar nada. Después eliges:
  - **Fusionar:** añade lo que falta y no duplica lo que ya tienes. Si una canción está en los dos sitios, gana la modificada más recientemente. Tus ajustes no cambian.
  - **Reemplazar:** deja el dispositivo igual que el de la copia, ajustes incluidos. Lo que había se borra.
- Un archivo dañado, incompleto o de una versión más nueva de la app se rechaza con un mensaje y sin cambiar ningún dato. La importación es todo o nada.
- Para pasar tus datos a otro dispositivo: descarga la copia en el primero, ábrela en el segundo con **Importar copia** y elige **Reemplazar**. Al terminar, pulsa **Recargar la app**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/ajustes-dark.png">
  <img src="img/ajustes-light.png" alt="Ajustes con los grupos de objetivo, copia de seguridad y grabaciones desplegados">
</picture>

## Teclado del ordenador y accesibilidad

El teclado del ordenador funciona como un piano: la fila `A S D F G H J K L Ñ` toca las teclas blancas y `W E T Y U O P` las negras. Con Mayús tocas la mano izquierda en el modo a dos manos.

Todo se maneja con el teclado (Tab y Mayús+Tab para moverte, Intro y Espacio para activar, Esc para cerrar diálogos). Los veredictos se anuncian con una región en vivo para lectores de pantalla. Los aciertos y los fallos se muestran con color y con símbolo (✓, ≈, ✕), y la app respeta la preferencia del sistema de reducir el movimiento. Los controles táctiles miden al menos 44 píxeles.

## Si algo no funciona

- **El primer acorde suena cortado.** Algunos auriculares y altavoces se duermen en el silencio. En **Ajustes, Audio y Escenario**, prueba el nivel **Alto** del tono de mantenimiento.
- **El micrófono no reacciona.** Comprueba el permiso del sitio en el navegador y repite la calibración en la sala donde vas a tocar.
- **El teclado MIDI no aparece.** Usa Chrome o Edge, conéctalo antes de abrir la app, pulsa **Conectar teclado MIDI** en el panel y revisa el permiso del sitio.
- **No suena nada.** El navegador no deja sonar hasta que pulsas o tocas algo en la página. Pulsa una tecla del piano o el botón Reproducir.
- **Quiero empezar de cero.** Descarga antes una copia de seguridad. Después borra los datos del sitio desde los ajustes del navegador.
