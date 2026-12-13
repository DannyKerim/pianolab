# ADR 0009: Detector del micrófono (resultado del spike)

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 4 (#32)

## Contexto

El apartado 5.2 del plan propone cromagrama más verificación de hipótesis frente a rivales y deja abiertos el tamaño de ventana, el salto, los umbrales y el suavizado. Los criterios de la fase piden, en sala tranquila y con perfil calibrado, al menos el 90 % de triadas y el 80 % de cuatriadas, menos del 5 % de falsos aciertos y latencia p95 por debajo de 150 ms.

## Conjunto del spike

No hay grabaciones de micrófono en el repositorio ni hardware en las sesiones cloud. El spike usa los samples reales del piano de la app (Salamander, ADR 0003), decodificados a 16 kHz en `tests/fixtures/audio/piano-16k.pcm` (17 notas de Do2 a Do6, 1,6 s cada una). `tests/helpers/piano-render.ts` toca con ellos acordes descritos como notas MIDI (la verdad) y simula la sala y el micrófono:

- **Sala tranquila:** reverberación 0,2, ruido rosa a −62 dBFS, paso alto a 90 Hz.
- **Móvil:** reverberación 0,35, ruido a −50 dBFS, paso alto a 220 Hz (micrófono de teléfono sin graves).
- Piano desafinado entre −15 y +15 cents (el perfil calibrado conoce la afinación), notas del acorde con hasta 20 ms de dispersión, velocidad variable, disposición cerrada en inversión al azar entre Do3 y Do5 y, en un 35 % de las tomas, la raíz doblada por la izquierda.
- 200 tomas de triadas (mayor, menor, disminuida, aumentada, sus2, sus4) y 200 de cuatriadas (7, maj7, m7, m7b5, dim7), con semillas fijas; un 15 % de cada grupo es **incompleto** (falta una clase de nota) y no debe aceptarse. Cada toma completa se prueba además contra tres rivales al azar (falsos aciertos si se aceptan).
- La calibración de timbre se simula ajustando los armónicos con otras 24 tomas (C, Am, F, G y sus séptimas en otras semillas).

Se repite con `npx jiti scripts/listen-spike.ts` (opciones `--room=phone`, `--windows`, `--hops`, `--smoothing`, `--margins`, `--partials`, `--fit=no`). La latencia se mide desde que empieza la última nota del acorde hasta la primera ventana aceptada, sin contar captura ni render.

## Medidas

Sala tranquila, piso de ruido y armónicos calibrados, umbral 0,8 y márgenes 0,01 (rival) y 0,04 (incompleto), 400 tomas:

| Ventana | Salto | Suavizado | Triadas | Cuatriadas | Falsos (rival) | Incompletos aceptados | Lat. p50 | Lat. p95 |
| ------- | ----- | --------- | ------- | ---------- | -------------- | --------------------- | -------- | -------- |
| 64 ms   | 8 ms  | 1         | 93,0 %  | 96,3 %     | 2,4 %          | 7,5 %                 | 43 ms    | 105 ms   |
| 64 ms   | 8 ms  | 2         | 90,1 %  | 93,2 %     | 0,6 %          | 4,5 %                 | 52 ms    | 190 ms   |
| 64 ms   | 16 ms | 1         | 93,0 %  | 95,0 %     | 1,4 %          | 6,0 %                 | 51 ms    | 182 ms   |
| 64 ms   | 16 ms | 2         | 86,0 %  | 88,2 %     | 0,3 %          | 4,5 %                 | 67 ms    | 322 ms   |
| 96 ms   | 8 ms  | 1         | 95,3 %  | 96,9 %     | 2,8 %          | 9,0 %                 | 51 ms    | 163 ms   |
| 96 ms   | 16 ms | 2         | 88,4 %  | 90,1 %     | 0,4 %          | 6,0 %                 | 82 ms    | 202 ms   |

Con la configuración elegida, el móvil da 96,5 % de triadas, 98,8 % de cuatriadas, 2,5 % de falsos con rival, 11,9 % de incompletos aceptados (la quinta y la raíz que faltan las rellenan los armónicos de las otras notas cuando el micrófono pierde los graves) y latencia p95 de 149 ms. Sin calibrar los armónicos, en sala tranquila: 94,2 %, 95,7 %, 2,9 % y 7,5 %, con latencia p95 de 163 ms.

Contando juntos los dos tipos de error (aceptar un rival y aceptar un acorde incompleto), la tasa de falsos aciertos es del 2,7 % en sala tranquila y del 3,1 % con el móvil. El error del instante de ataque refinado es menor que 16 ms en el p95, y el 99,5 % de las tomas da un único ataque. Una ventana cuesta 0,17 ms de CPU en el servidor de pruebas (2 % de un núcleo a 125 ventanas por segundo).

Variantes medidas y descartadas: compresión logarítmica, raíz cúbica o lineal del cromagrama (triadas por debajo del 80 %), cromagrama de las notas extraídas o mezclado (latencia p95 por encima de 400 ms), umbral de picos relativo a −35 dB, media móvil del cromagrama desde el ataque, comprobación de presencia de cada nota con NNLS o con las notas extraídas (no reduce los incompletos aceptados) y ventana asimétrica (más falsos sin ganar latencia).

## Decisión

- **Cadena:** diezmado a unos 16 kHz (factor entero), ventana Hann de **64 ms** con **salto de 8 ms**, picos del espectro con interpolación parabólica repartidos por semitonos con la referencia del La4 calibrado, resta del piso de ruido, cromagrama con la raíz cuadrada de la amplitud de los parciales (de la nota más grave del rango a tres octavas por encima de la más aguda), notas por supresión iterativa de armónicos y ataques por la fracción de energía nueva respecto a la ventana de 32 ms antes (con la energía total sin caer), afinados con la envolvente de energía en bloques de 2 ms.
- **Plantillas:** cada clase de nota del acorde aporta 8 armónicos con pesos `1, 0.6, 0.14, 0.14, 0.14, 0.08, 0.08, 0.05` (ajuste sobre los samples). El paso de timbre de la calibración los reajusta con mínimos cuadrados no negativos (`fitHarmonics`).
- **Verificación:** se acepta si la similitud coseno con el esperado es al menos **0,8**, supera al mejor rival completo por **0,01** y al propio acorde incompleto por **0,04** (escalado por 3/n en acordes de n notas). Rivales: misma raíz con otra calidad, acordes que comparten dos notas y subconjuntos del acorde.
- **Suavizado:** una ventana basta para aceptar (el solape del 87,5 % entre ventanas ya suaviza); el acierto se mantiene hasta un ataque nuevo o dos ventanas de silencio, y las notas que no se aceptan se entregan solo si aparecen en dos de las tres últimas ventanas. Exigir dos ventanas seguidas baja los falsos pero alarga la cola de latencia hasta casi 200 ms; queda como ajuste de sensibilidad.

## Consecuencias

- La latencia p95 algorítmica (105 ms en sala tranquila, 149 ms con el móvil) deja entre 0 y 45 ms para captura, transporte y render: el objetivo de 150 ms en el Android de gama media es justo y hay que medirlo en el dispositivo (procedimiento en el README).
- Estas medidas son sobre samples renderizados, no sobre un micrófono real. La calibración asistida por MIDI (#38) graba tomas reales con su verdad y el mismo banco las evalúa (`tests/unit/listen-regression.test.ts`); si las cifras reales bajan, se ajustan aquí los valores por defecto con un ADR nuevo.
- El caso débil es el acorde incompleto con un micrófono sin graves. La sensibilidad baja sube el margen frente al incompleto y el aviso de calibración recomienda acercar el móvil.
