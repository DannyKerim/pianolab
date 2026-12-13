# Temas avanzados

Detalles que no hacen falta para empezar: conectar teclados Bluetooth, medir la latencia del micrófono, grabar tomas para el detector y la salida de audio. La guía general está en el [índice de la guía de usuario](README.md).

## Teclado MIDI

El modo **Tocar** del Laboratorio y el Escenario reconocen un piano digital por Web MIDI (Chrome, Edge y otros navegadores basados en Chromium; Safari no lo incluye y la app lo explica). El navegador pide permiso cuando pulsas **Conectar teclado MIDI** (o, si dijiste que tienes uno, al abrir la app).

- **Por USB:** conecta el piano al ordenador o al Android (con un adaptador OTG), abre PianoLab en Chrome y entra en Laboratorio, Tocar. El dispositivo aparece en el selector.
- **Por Bluetooth en Android:** Chrome no ve los teclados Bluetooth MIDI hasta que Android los empareja como dispositivo de audio MIDI, y eso no siempre pasa por los ajustes normales de Bluetooth. Empareja el piano desde una app que gestione Bluetooth MIDI (por ejemplo MIDI BLE Connect), déjala abierta y vuelve a PianoLab. Si el piano no aparece, recarga la página con el piano ya conectado.
- Si desconectas el piano y lo vuelves a conectar, la app lo recupera sola.
- Los ajustes de validación (octava exacta, notas repetidas, inversión pedida) y la grabación opcional de sesiones MIDI están en Ajustes.

## Micrófono

El modo **Tocar** también escucha un piano acústico o digital con el micrófono. La app pide permiso la primera vez y el sonido se analiza en el dispositivo: no se graba ni se envía.

- **Calibración:** en Ajustes, "Micrófono y calibración", pulsa Calibrar. Son seis pasos (micrófono, silencio, nivel, afinación, timbre y latencia) y llevan menos de dos minutos. Con un piano digital conectado por MIDI, el paso de timbre aprende solo de lo que tocas. Puedes guardar varios perfiles (casa, aula, otro piano).
- **Personalización:** sensibilidad, ventana temporal, rango del teclado que se analiza, compensación de latencia, ventana de análisis y uso de auriculares, cada uno con su valor por defecto.
- **Sin auriculares,** la app baja su propio sonido al empezar cada acorde y resta del análisis lo que suena por el altavoz. Con auriculares el detector es más fiable.
- El indicador de escucha muestra el nivel, la nota dominante, la confianza y por qué la app duda.

**Medir la latencia en el móvil (criterio de la Fase 4).** Calibra el perfil, ve a Tocar, activa el micrófono y toca al menos 20 acordes pedidos. El indicador muestra "Latencia (p95)" de los últimos 20 aciertos; súmale unos 16 ms de render. El objetivo es menos de 150 ms en un Android de gama media.

**Tomas para el detector.** Con micrófono y piano digital a la vez, enciende en Ajustes "Grabar tomas para mejorar el detector", toca acordes variados y exporta las tomas. Copiadas a `tests/fixtures/audio/takes/`, la prueba de regresión del detector las evalúa con la verdad del MIDI.

## Salida de audio

Algunos auriculares y altavoces (en Windows, sobre todo los de cable con ciertos controladores, y los Bluetooth) se duermen tras unos segundos de silencio y cortan el principio del primer acorde. La app emite un tono grave casi inaudible mientras la usas y lo apaga tras 5 minutos sin actividad (ADR 0017 y 0018). En Ajustes, "Audio y Escenario", puedes subir el nivel del tono si el primer acorde sigue cortándose, o apagarlo si notas un zumbido.
