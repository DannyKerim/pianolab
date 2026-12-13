# Fase 4: Motor de escucha por micrófono y calibración

- **Estado:** completada
- **Modelo:** Opus 5.5 para el diseño del detector y su depuración; Sonnet 5.5 para la UI de calibración y los ajustes
- **Referencia:** apartados 4.3, 5 (completo) y 7 (Fase 4) de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 4: Escucha por micrófono`
- **Rama:** `claude/fase-4-ejecucion-mx7eg9` (fijada por la sesión; un único PR para toda la fase, con un commit por issue)
- **Requisito previo:** el PR de la Fase 3 fusionado en `main`

## Objetivo

Validar acordes tocados en un piano acústico o digital usando solo el micrófono, con un asistente de calibración y perfiles personalizables.

## Alcance

1. **Spike técnico** con grabaciones reales (audio más MIDI) antes de construir la UI; su resultado va a un ADR.
2. **Captura con AudioWorklet y análisis en Worker** (apartado 5.2).
3. **Cromagrama, estimación de notas, detección de ataques y suavizado temporal.**
4. **Comparador por plantillas** con verificación frente a rivales.
5. **Fuente `InputSource` de tipo `mic`**, de modo que el modo Tocar funcione sin cambios.
6. **Asistente de calibración** de seis pasos y varios perfiles (apartado 5.4).
7. **Calibración asistida por MIDI** y grabación de un conjunto etiquetado para regresión.
8. **Personalización** (apartado 5.5) e **indicador visual de escucha**.
9. **Mitigación del sonido de la banda** por altavoz.

## Fuera de alcance

Canciones y banda fantasma (Fase 5), modo avanzado con Basic Pitch (Fase 8).

## Lo que deja hecho la Fase 3

- `src/engines/input/`: `InputSource`, `ChordFrame`, `NoteTracker`, `InputHub` (MIDI tiene prioridad sobre `mic`), `MidiInput`, `SimulatedInput` y `AudioClockBridge` para convertir `AudioContext.currentTime` a la línea de `performance.now()` (ADR 0008).
- `src/core/practice/validator.ts`: `validate`, `validateWindow`, `ChordTarget` y `Verdict` (ADR 0007). El micrófono solo tiene que rellenar `notes`, `chroma` y `confidence` de un `ChordFrame`.
- Sesiones MIDI grabadas en Dexie (`midiSessions`), exportables en JSON: sirven como verdad de terreno del conjunto etiquetado. Ajustes, apartado "Sesiones MIDI".
- `AudioOut.click()` y `PlayState` (`src/state/play.svelte.ts`) para el modo Tocar.

## Contratos

- Las entradas emiten `ChordFrame` (`t`, `source`, `notes`, `chroma`, `confidence`, `onset`); la marca `t` está en la línea de `performance.now()`.
- El micrófono compensa su latencia medida antes de crear el `ChordFrame` (ADR 0008).
- El validador no cambia: el detector devuelve notas estimadas y confianza.
- Captura con `echoCancellation`, `noiseSuppression` y `autoGainControl` desactivados; si el navegador no los respeta, se registra y se avisa.
- `CalibrationProfile` en Dexie con `this.version(4)` (la 3 ya existe con `midiSessions`).
- El hilo principal mantiene 60 fps con la escucha activa.

## Criterios de aceptación

- [x] En una sala tranquila, con el perfil calibrado, el detector acierta al menos el 90 % de las triadas y el 80 % de las cuatriadas del conjunto de prueba con la verdad tomada del MIDI: 93,0 % y 96,3 % en 400 tomas renderizadas con los samples reales del piano (ADR 0009) y en la toma de progresión de `listen-regression.test.ts`.
- [ ] Repetirlo con tomas de micrófono real exportadas desde Ajustes a `tests/fixtures/audio/takes/` (necesita el piano del usuario; la regresión ya las evalúa en cuanto existan).
- [x] Tasa de falsos aciertos inferior al 5 %: 2,7 % en sala tranquila y 3,1 % con micrófono de móvil (rival más acorde incompleto); 2,0 % con la banda por altavoz atenuada y restada (ADR 0012).
- [ ] Latencia p95 por debajo de 150 ms en un Android de gama media: el p95 algorítmico es de 105 ms (149 ms con micrófono de móvil); falta medirlo en el dispositivo con la lectura "Latencia (p95)" del indicador de escucha (procedimiento en el README).
- [x] El hilo principal mantiene 60 fps con la escucha activa: mediana de fotogramas por debajo de 20 ms con el micrófono simulado de Chromium (escritorio y Pixel 7 emulado, `tests/e2e/fase4.spec.ts`). El análisis va en un Worker (0,17 ms por ventana) y el hilo principal solo recibe resultados.
- [x] El asistente de calibración se completa en menos de 2 minutos: unos 30 s de medidas en total (silencio 3 s, nivel 1 s, afinación 0,2 s, timbre 4 acordes, latencia 8 clics); la prueba del asistente completo lo comprueba.

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 3 (`git log --oneline origin/main` debe mostrar el squash "Fase 3: Entrada MIDI").
2. Crea la rama de la fase desde `origin/main`.
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".
5. Empieza por el spike (#32): no construyas la UI hasta tener el ADR con las medidas.

## Decisiones abiertas (registrar en ADR antes de implementar)

- **Tamaño de ventana, salto, umbrales y suavizado** (resultado del spike).
- **Transporte entre el worklet y el Worker** (`SharedArrayBuffer` frente a `MessagePort`): el primero exige cabeceras COOP y COEP que GitHub Pages no sirve.
- **Formato del conjunto etiquetado** (audio y MIDI) y dónde vive.

## Al terminar

1. Criterios marcados y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde.
3. `CLAUDE.md` y README actualizados.
4. Crear `FASE_5.md` a partir del apartado 7 (Fase 5) del plan, con sus issues en el milestone `Fase 5: Canciones`.
5. Handoff en `docs/dev/handoff/` y prompt de arranque `docs/dev/prompts/fase-5.md`.
6. `npm version 0.4.0 --no-git-tag-version`, PR a `main` cerrando los issues, CI en verde, squash, milestone cerrado y fase activa de `CLAUDE.md` cambiada a la Fase 5.

## Issues

1. #32 Spike: validar el enfoque de escucha con grabaciones reales (Opus).
2. #33 Captura con AudioWorklet y análisis en Worker (Opus).
3. #34 Cromagrama, estimación de notas, ataques y suavizado (Opus).
4. #35 Comparador por plantillas con verificación frente a rivales (Opus).
5. #36 Fuente InputSource de micrófono e integración en el modo Tocar (Sonnet).
6. #37 Asistente de calibración y perfiles (Sonnet).
7. #38 Calibración asistida por MIDI y conjunto etiquetado (Opus).
8. #39 Controles de personalización y indicador visual de escucha (Sonnet).
9. #40 Mitigación del sonido de la banda por altavoz (Opus).
