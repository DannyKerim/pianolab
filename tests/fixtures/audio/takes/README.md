# Tomas etiquetadas del detector

Aquí van las tomas exportadas desde Ajustes, "Tomas de micrófono y MIDI", con el formato del ADR 0011 (`pianolab-tomas-AAAA-MM-DD.json`). `tests/unit/listen-regression.test.ts` evalúa cada archivo `.json` de esta carpeta con la verdad del MIDI y exige los criterios de la Fase 4.

Para añadir una toma:

1. En el móvil o el ordenador, activa el micrófono en el modo Tocar con el piano digital conectado por USB o Bluetooth.
2. En Ajustes, enciende "Grabar tomas para mejorar el detector" y toca acordes variados (triadas y cuatriadas, en varias octavas).
3. Pulsa "Exportar tomas" y copia el archivo aquí.

Cada minuto de toma ocupa unos 2,5 MB en JSON.
