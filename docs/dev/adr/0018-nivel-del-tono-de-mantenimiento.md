# ADR 0018: Nivel del tono de mantenimiento de la salida

- **Estado:** aceptada (corrige el nivel del ADR 0017)
- **Fecha:** 2026-10-23
- **Fase:** 5 (corrección posterior)

## Contexto

El ADR 0017 añadió un tono inaudible para que la salida de audio no se duerma. Eligió -74 dB de amplitud (-77 dBFS de potencia medida) con el criterio de que fuera distinto de cero en 16 bits. En Windows 11 con auriculares con cable, Edge y el interruptor activado, el primer acorde tras una pausa seguía cortándose. En cambio, un sonido continuo en otra pestaña lo evitaba.

Distinto de cero no basta: los detectores de silencio con umbral lo siguen contando como silencio. El medidor de potencia del navegador considera silencio lo que queda por debajo de unos -72 dBFS (valor de memoria, no verificado en esta sesión) y los controladores de audio pueden tener umbrales parecidos. El sonido de otra pestaña, mucho más fuerte, supera cualquier umbral.

## Decisión

- **Nivel normal:** -58 dB de amplitud, -61 dBFS de potencia medida, 11 dB por encima de ese umbral. A 30 Hz y con ese nivel apenas se oye en auriculares.
- **Nivel alto:** -46 dB de amplitud, -49 dBFS medidos, para equipos donde el normal no baste.
- **Frecuencia de 30 Hz** en lugar de 40: los auriculares casi no la reproducen y llena igualmente la señal digital. No baja de ahí para no caer en el filtro de continua que aplican algunos códecs.
- **Ajuste.** `keepAudioAwakeLevel` (`normal` o `alto`) en Ajustes, bajo el interruptor. Cambiar el nivel con el tono sonando ajusta su volumen sin recrearlo.

El resto (cuándo arranca, el plazo de 5 minutos, ocultar la pestaña) sigue igual que en el ADR 0017.

## Alternativas descartadas

- **Un único nivel alto:** más fiable, pero se oiría el zumbido en equipos que no lo necesitan.
- **Detectar el dispositivo que se duerme:** el navegador no lo expone.

## Consecuencias

- Las medidas se hicieron en Chromium sin dispositivo real: confirman el nivel que llega a la salida, no que el equipo del usuario deje de dormirse. Si el nivel alto tampoco basta, la causa está en el controlador (ahorro de energía del dispositivo de audio de Windows) y hay que desactivarla ahí.
