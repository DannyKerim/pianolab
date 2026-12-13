# ADR 0020: Bajo y pad de la banda con muestras de piano

- **Estado:** sustituida por el [ADR 0021](0021-instrumentos-de-la-banda-por-estilo.md)
- **Fecha:** 2026-10-23
- **Fase:** 5 (ampliación posterior)

## Contexto

El bajo y el pad de la banda (ADR 0015) eran sintetizadores de triángulo de Tone.js. Sonaban a sintetizador, sobre todo el pad, que es un acorde largo de ondas simples. El único banco de muestras de la app es el piano (ADR 0003).

## Decisión

- **Bajo:** muestras de piano en su registro grave (Do2 a Si3, dentro del rango de los samples), con un filtro paso bajo a 700 Hz y la cola corta (0,4 s).
- **Pad:** muestras de piano con entrada suave (0,12 s, que esconde el golpe del martillo), cola larga (2,2 s) y un filtro paso bajo a 2 200 Hz. Suena a cuerda percutida mullida, no a onda.
- **Otra copia de las muestras.** `ToneAudioBuffers` baja los 17 archivos una segunda vez al acabar de cargar el piano del usuario, en segundo plano, y dos `Sampler` los comparten. Un `Sampler` propio de la banda evita que soltar una nota del usuario (`triggerRelease` por nombre) corte la misma nota de la banda. Salen por los mismos volúmenes por pista y por el bus de `duck`.
- **Reserva.** Mientras las muestras de la banda no cargan, o si no cargan, suena el sintetizador. El cambio al piano se hace al parar la canción (`cancelScheduled`) y no a mitad, para no cortar un acorde sonando.
- La batería sigue siendo síntesis: no hay muestras.

## Alternativas descartadas

- **Usar el `Sampler` del usuario:** comparte `releaseAll` y `triggerRelease` con el piano del usuario y cortaría la banda.
- **Añadir muestras de bajo y cuerdas:** más peso en el repositorio y licencias nuevas (ADR 0003).
- **Reverb en el pad:** `Tone.Reverb` genera su respuesta de forma asíncrona y suma CPU en móviles; el filtro y la cola larga dan la mayor parte del cambio.

## Consecuencias

- Los samples se piden dos veces (34 peticiones en la primera carga; la segunda copia puede salir de la caché del navegador).
- El micrófono ve el mismo contenido armónico que antes (notas de piano), de modo que la resta por referencia del ADR 0012 sigue valiendo.
- La opinión sobre el timbre es subjetiva: los filtros y los tiempos son constantes en `tone-audio-out.ts` y se pueden ajustar.
