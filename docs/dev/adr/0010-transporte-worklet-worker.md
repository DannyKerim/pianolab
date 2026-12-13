# ADR 0010: Transporte entre el AudioWorklet y el Worker

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 4 (#33)

## Contexto

El micrófono se captura en un `AudioWorkletProcessor` (hilo de audio) y se analiza en un Worker para que el hilo principal mantenga 60 fps. Hay dos formas de pasar las muestras: un `SharedArrayBuffer` con un búfer circular y `Atomics`, o mensajes por `MessagePort`. El primero exige aislamiento entre orígenes (cabeceras COOP y COEP), que GitHub Pages no permite configurar.

## Decisión

**`MessagePort` directo entre el worklet y el Worker.** El hilo principal crea un `MessageChannel`, entrega un extremo al worklet y el otro al Worker, y desde ese momento las muestras no pasan por el hilo principal.

- El worklet acumula bloques de 128 muestras hasta 256 (5,3 ms a 48 kHz) y envía un `Float32Array` transferido (sin copia) con el instante de su primera muestra (`currentFrame / sampleRate`) y el nivel de pico.
- El Worker diezma, analiza (ADR 0009) y envía al hilo principal solo el resultado de cada ventana: cromagrama, notas candidatas, nivel, ataque e instante. Son unos 125 mensajes pequeños por segundo.
- El hilo principal convierte el instante del contexto de captura a `performance.now()` con `AudioClockBridge` (ADR 0008), resta la latencia del perfil y decide (comparador y suavizado) antes de emitir el `ChordFrame`. La decisión va en el hilo principal porque depende del acorde esperado, que cambia con cada compás, y cuesta menos de 0,05 ms.
- Si `AudioWorklet` o `Worker` no existen, la fuente `mic` informa de que no es compatible y la app sigue con MIDI, teclado y toque.

## Alternativas descartadas

- **`SharedArrayBuffer`:** menos latencia de transporte (unos milisegundos), pero sin COOP y COEP no funciona en GitHub Pages, y añadirlas con un service worker rompe la carga de recursos de otros orígenes.
- **Analizar en el worklet:** el hilo de audio tiene 2,7 ms por bloque y una FFT con supresión de armónicos puede pasarse en un móvil, con cortes de audio.
- **Pasar las muestras por el hilo principal:** cada mensaje compite con el render y con el validador.

## Consecuencias

- El transporte añade entre 5 y 8 ms (acumular 256 muestras más el salto de mensajes).
- `vite` empaqueta el worklet y el Worker como archivos aparte (`?worker&url` y `new Worker(new URL(...))`), dentro del precache de la PWA.
- Las pruebas unitarias no levantan worklet ni Worker: prueban el análisis puro con señales sintéticas y la fuente `mic` con un backend simulado.
