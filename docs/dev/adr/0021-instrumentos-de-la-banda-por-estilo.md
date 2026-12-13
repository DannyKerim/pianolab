# ADR 0021: Instrumento propio del bajo y del acorde de la banda en cada estilo

- **Estado:** aceptada
- **Fecha:** 2026-10-23
- **Fase:** 5 (ampliación posterior)
- **Sustituye a:** [ADR 0020](0020-bajo-y-pad-con-muestras-de-piano.md)

## Contexto

El ADR 0020 hizo que el bajo y el pad de la banda sonaran con muestras de piano filtradas. En la práctica se confundían con los acordes que toca el usuario, que también son piano. La banda necesita timbres que se distingan del piano a la vez que encajen con el género de cada estilo.

## Decisión

Cada estilo de `src/content/band-styles.ts` declara su sonido (`BandStyle.sound`) con un instrumento para el bajo y otro para el acorde:

| Estilo    | Bajo           | Acorde            |
| --------- | -------------- | ----------------- |
| balada    | contrabajo     | violín (cuerdas)  |
| pop       | bajo eléctrico | órgano            |
| vals      | contrabajo     | guitarra acústica |
| reggaeton | sub sintético  | stab sintético    |
| clásico   | contrabajo     | violín (cuerdas)  |
| folk      | contrabajo     | guitarra acústica |
| blues     | bajo eléctrico | órgano            |

- **Muestras propias de la banda** en `public/samples/band/<instrumento>/`, recodificadas a mono, 80 kb/s y 5 s como máximo con un fundido de 1 s (unos 2 MB en total). Cada instrumento tiene pocas notas repartidas por su registro y `Sampler` rellena el resto por transposición.
- **Un `Sampler` por instrumento**, creado al pedirlo el estilo (`setBandSound`), con su volumen de nivelación (`gainDb`), ataque, cola y rango (`foldToRange` lleva cada nota a la octava donde el instrumento suena bien).
- **Sintetizadores de reserva y de género.** El sub y el stab del reggaeton siguen siendo síntesis, que es lo que su género pide. Para los demás, mientras las muestras no cargan, o si no cargan, suena el sintetizador de siempre y la banda no se corta.
- **Cambio de instrumento al parar** (`cancelScheduled` suelta también los samplers), no a mitad de una canción.
- Las muestras salen por los volúmenes por pista, por el bus que atenúa `AudioOut.duck` y avisan por `ReferenceTap`, igual que antes.
- La caché de samples del service worker abarca todo `/samples/` (100 entradas como máximo) y las muestras de la banda quedan fuera del precache, como las del piano.

## Alternativas descartadas

- **Seguir con piano filtrado (ADR 0020):** el usuario lo confundía con su propio piano.
- **Solo síntesis:** suena a sintetizador en la balada o el folk.
- **Un banco de General MIDI:** pesa decenas de MB.

## Consecuencias

- El micrófono ya no oye piano en la banda, lo que ayuda a la resta por referencia del ADR 0012, pero el órgano y las cuerdas tienen armónicos largos: la resta sigue siendo por el `ReferenceTap`.
- Origen y licencias: las muestras salen del repositorio [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) de Nicholas Brosowsky (CC BY 3.0). Sus fuentes originales son Versilian Studios Community Orchestra 2 (contrabajo, violín y órgano), Karoryfer Samples (bajo eléctrico) y la Universidad de Iowa (guitarra acústica). Los créditos están en el README.
- Los niveles se igualaron midiendo cada estilo contra el piano en Chromium. Son constantes en `band-instruments.ts` y `tone-audio-out.ts`.
