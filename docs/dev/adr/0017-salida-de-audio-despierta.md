# ADR 0017: Mantener despierta la salida de audio

- **Estado:** aceptada
- **Fecha:** 2026-10-23
- **Fase:** 5 (corrección posterior)

## Contexto

Con auriculares con cable en Windows 11 (Edge), el primer acorde tras un par de segundos de silencio sonaba cortado al inicio, con un tercio de la nota perdido. Los siguientes sonaban bien hasta una nueva pausa. Con los altavoces del portátil no ocurría, y con un sonido continuo en otra pestaña tampoco.

Una medición con Chromium sobre la propia app (espía en la entrada del destino del `AudioContext`) mostró que el audio llega completo desde el primer bloque tras 3, 8 y 40 s de silencio, con 23 a 35 ms entre la pulsación y el primer sonido y el contexto siempre en `running`. El corte lo produce la salida: el controlador o el dispositivo se duerme con silencio digital y pierde el principio del siguiente sonido mientras despierta.

## Decisión

**Un tono inaudible mientras se usa la app.** `ToneAudioOut` emite una sinusoide de 40 Hz a -74 dB (medida en el navegador: -77 dBFS) conectada directo a la salida, sin pasar por el bus del piano ni por `ReferenceTap`, de modo que `duck` no la baja y el micrófono no la ve (queda por debajo de su rango de análisis). Es distinta de cero tras convertir a 16 bits, que es lo que impide el silencio digital.

**Cuándo suena.** Arranca con la primera nota, clic o programación, o con cualquier pulsación del ratón o del teclado en la página, siempre que el contexto esté en marcha. Cada uno de esos eventos renueva un plazo de 5 minutos; al vencer se apaga. También se apaga al ocultarse la pestaña.

**Ajuste.** `keepAudioAwake`, activado por defecto, con un interruptor en Ajustes. La interfaz `AudioOut` gana `keepAwake(enabled)`.

**Un fallo no afecta al piano.** Si Tone no puede crear el oscilador, se ignora y el piano suena igual.

## Alternativas descartadas

- **Mantenerlo siempre con la pestaña visible:** más fiable, pero gasta batería aunque no se toque.
- **Solo un aviso en Ajustes:** no corrige nada, y la causa es un ahorro de energía del controlador que el usuario no suele conocer.
- **Preceder cada sonido con un margen:** no ayuda, porque el tiempo de despertar lo pone el dispositivo y no se puede predecir.
- **Ruido en lugar de tono:** más audible a volumen alto y sin ventaja para evitar el silencio digital.

## Consecuencias

- La primera nota tras abrir la página puede cortarse una vez si el dispositivo ya dormía, porque el tono empieza con ese mismo gesto; las siguientes quedan cubiertas mientras haya actividad.
- Un dispositivo que ignore señales tan bajas seguirá durmiéndose. El nivel y la frecuencia son constantes (`KEEP_AWAKE_DB`, `KEEP_AWAKE_HZ`) y se pueden subir.
- Con el interruptor apagado el comportamiento es el de antes.
