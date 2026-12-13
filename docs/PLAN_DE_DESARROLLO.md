# Plan de desarrollo: PWA de aprendizaje de piano

> **Nombre provisional:** PianoLab
> **Versión del documento:** 1.0 (21 de octubre de 2026)
> **Estado:** borrador para revisión
> **Plataformas objetivo:** Chrome en Android y navegadores de escritorio (Chrome, Edge, Firefox)

---

## Índice

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Principios didácticos](#2-principios-didácticos)
3. [Concepto de producto: tres superficies](#3-concepto-de-producto-tres-superficies)
4. [Arquitectura](#4-arquitectura)
5. [Arquitectura de escucha (micrófono y MIDI)](#5-arquitectura-de-escucha-micrófono-y-midi)
6. [UI/UX y sistema de diseño](#6-uiux-y-sistema-de-diseño)
7. [Fases de desarrollo](#7-fases-de-desarrollo)
8. [Orquestación de IA: qué modelo de Claude usar](#8-orquestación-de-ia-qué-modelo-de-claude-usar)
9. [Documentación para agentes de IA y limpieza final](#9-documentación-para-agentes-de-ia-y-limpieza-final)
10. [Estrategia de pruebas](#10-estrategia-de-pruebas)
11. [Riesgos y mitigaciones](#11-riesgos-y-mitigaciones)
12. [Definición de Hecho, métricas y glosario](#12-definición-de-hecho-métricas-y-glosario)

---

## 1. Resumen ejecutivo

PianoLab es una Progressive Web App personal para acompañar el estudio de piano con la metodología Musihacks. Su propuesta cabe en una frase: **ver el acorde, entender por qué suena como suena, tocarlo y que la app lo escuche**.

La app se instala desde el navegador en Android y en el ordenador, funciona sin conexión y guarda todo en el dispositivo. Escucha al usuario por el micrófono (piano acústico o digital) y, si hay un teclado digital conectado por USB o Bluetooth, también por Web MIDI, que da una lectura exacta de las notas.

En lugar de muchas secciones, la app concentra el aprendizaje en dos pantallas de trabajo muy interactivas y una hoja de ajustes:

| Superficie | Para qué sirve |
|---|---|
| **Laboratorio de Acordes** | Explorar, escuchar y tocar acordes, intervalos, inversiones y progresiones en una sola vista. |
| **Escenario** | Tocar una canción subida por el usuario (cifrado de acordes) con guía visual, banda de acompañamiento y validación en tiempo real. |
| **Ajustes** | Calibración del micrófono, MIDI, tema, notación y copias de seguridad. |

### Decisiones tomadas

| Tema | Decisión |
|---|---|
| Entrada | Micrófono como vía principal y Web MIDI como fuente exacta opcional (también sirve para calibrar el micrófono). |
| Canciones | Cifrado de acordes en texto, compatible con ChordPro y con una notación de compases simple. |
| Datos | Local y offline-first (IndexedDB), con exportación e importación de un archivo de respaldo. Sin servidor ni cuentas. |
| Repositorio | Se crea en GitHub como primer paso de la Fase 0. |
| Stack | TypeScript, Vite, Svelte 5, Tailwind CSS v4, Tonal.js, Tone.js, Web Audio API con AudioWorklet, Web MIDI API, Dexie. Detalle en el apartado 4.2. |

---

## 2. Principios didácticos

### 2.1 Qué tomamos de Musihacks

La investigación se basó en los temarios públicos de los cursos de Musihacks (Piano Básico, Melodías, Acompañamientos, Partituras y Armonía). Estos son los principios que la app traduce a funcionalidades concretas:

| Principio Musihacks | Cómo se materializa en PianoLab |
|---|---|
| Se empieza por los acordes visualizados en el teclado, sin memorizar nota a nota. | El teclado es el centro de las dos superficies. Cada acorde se pinta sobre las teclas con colores por intervalo (raíz, tercera, quinta, séptima). |
| Se toca música real desde la primera lección. | El Escenario acepta cualquier canción en cifrado desde la Fase 5, y el Laboratorio trae progresiones famosas listas para tocar desde la Fase 2. |
| Los acordes se entienden por su **función** (I, IV, V, vi...) y se asocian a colores y emociones. | Modo "contexto tonal": cada acorde muestra su grado en números romanos, un color por función y una descripción de su carácter emocional. |
| Progresiones canónicas: la de los 50, los 4 acordes del pop, cadencia andaluza, dominantes secundarias, acordes prestados. | Biblioteca de progresiones dentro del Laboratorio, reproducibles y transportables. |
| Orden: mayores y menores, luego aumentados y disminuidos, mano izquierda y dos manos, inversiones, séptimas, sus2/sus4/add. | Ruta sugerida de niveles dentro del Laboratorio (apartado 2.3). |
| "Banda de Músicos Fantasmas": un acompañamiento al que le falta el piano. | La banda fantasma del Escenario (bajo, batería y pad generados con Tone.js) que toca la canción y espera o sigue al usuario según el modo. |
| Práctica por fases: manos separadas y luego ensamblaje; subida progresiva del tempo con metrónomo. | Modos de práctica "solo bajo", "solo acorde", "ambas manos" y rampa de tempo automática. |
| Entender lo que se toca para minimizar la frustración; sesiones cortas (unos 20 minutos, 3 días por semana). | Retroalimentación explicada ("te faltó la tercera, Mi"), objetivos de sesión breves y recordatorio de frecuencia. |
| Transposición y lectura de acordes en notación inglesa. | Conmutador de notación americana (C, Dm) y latina (Do, Rem), y transposición en un toque. |

> **Nota de propiedad intelectual.** La app aplica los principios del método. No incluye ni reproduce vídeos, PDF, infografías, colores exactos ni textos de los cursos de pago. Las descripciones emocionales y la paleta de funciones son propias y editables.

### 2.2 Rutas comunes de aprendizaje que complementan el método

Además de Musihacks, el plan incorpora tres prácticas habituales en la enseñanza de piano moderno:

- **Repetición espaciada.** Cada acorde tiene un nivel de dominio que sube con aciertos y baja con fallos o con el paso del tiempo. El Laboratorio propone primero lo que más conviene repasar.
- **Entrenamiento auditivo.** Reconocer la calidad de un acorde (mayor, menor, disminuido, aumentado) sin mirar refuerza la asociación entre sonido y emoción.
- **Práctica deliberada con métricas.** Medir precisión y puntualidad por compás permite saber qué tramo de la canción practicar en lugar de repetirla entera.

### 2.3 Ruta sugerida dentro de la app

La ruta vive en el propio Laboratorio como una barra de niveles. No bloquea contenido: sugiere.

| Nivel | Contenido | Referencia Musihacks |
|---|---|---|
| 1 | Triadas mayores y menores con raíz en teclas blancas. Intervalos de tercera mayor y menor. | Piano Básico, bloque 2 |
| 2 | Triadas mayores y menores en las 12 raíces. | Piano Básico, bloque 2 |
| 3 | Aumentados y disminuidos. Sensación de tensión. | Piano Básico, bloque 4 |
| 4 | Tonalidad mayor: I, IV, V, vi. La progresión de los 50 y los 4 acordes del pop. Mano izquierda con bajo. | Piano Básico, bloque 3; Armonía, bloques 2 y 3 |
| 5 | ii, iii, vii°. Modo menor y cadencia andaluza. | Armonía, bloques 3 y 4 |
| 6 | Inversiones (primera y segunda) y conducción de voces. | Acompañamientos, bloque 3 |
| 7 | Séptimas, sus2, sus4, add2/add9. | Acompañamientos, bloque 4 |
| 8 | Dominantes secundarias y acordes prestados. Círculo de quintas. | Armonía Básica bloque 5, Avanzada bloque 5, Taller |

---

## 3. Concepto de producto: tres superficies

El objetivo de diseño es que el usuario no tenga que cambiar de pestaña para pasar de entender a tocar. Cada superficie combina varias funciones didácticas mediante **modos** que cambian el comportamiento de la misma interfaz.

### 3.1 Laboratorio de Acordes

Composición de la pantalla (de arriba abajo en móvil, en dos columnas en escritorio):

1. **Selector de acorde**: raíz (tocando una tecla o eligiendo en una rueda de 12 notas) y calidad (chips: mayor, menor, dis, aum, sus2, sus4, 7, maj7, m7, m7b5, dim7, add9).
2. **Teclado interactivo**: muestra las notas del acorde con color por intervalo. Las teclas responden al toque, al ratón, al teclado del ordenador, al MIDI y al micrófono.
3. **Panel contextual** con pestañas compactas:
   - *Estructura*: intervalos desde la raíz, semitonos entre notas, fórmula (1-3-5, 1-b3-5...).
   - *Sensación*: descripción emocional breve, ejemplos de canciones donde suena y un botón para comparar con la variante (mayor frente a menor, por ejemplo).
   - *Función*: con una tonalidad activa, muestra el grado, su función (reposo, tensión, preparación) y a qué acordes suele ir.
4. **Tira de tonalidad** (opcional): los siete acordes diatónicos de la tonalidad elegida en una fila con colores por función. Tocar uno lo carga en el teclado.
5. **Barra de acción** con tres modos:

| Modo | Qué hace |
|---|---|
| **Explorar** | El usuario manipula el acorde y la app lo reproduce y explica. Al cambiar de mayor a menor, la tercera se anima bajando un semitono, de forma que la diferencia se ve y se oye. Un control deslizante recorre inversiones. |
| **Escuchar** | Reto auditivo: la app toca un acorde o una progresión y el usuario elige la calidad o el grado. Alimenta la repetición espaciada. |
| **Tocar** | La app pide un acorde (o una progresión con metrónomo) y valida lo que el usuario toca por micrófono o MIDI, marcando notas correctas, faltantes y sobrantes sobre el mismo teclado. |

La biblioteca de progresiones (los 50, pop, andaluza, ii-V-I, canon, blues de 12 compases) se abre como un desplegable del propio Laboratorio y reutiliza los tres modos.

### 3.2 Escenario

Pantalla de práctica de canciones. Elementos:

- **Carril de acordes**: línea de tiempo horizontal que avanza con el tempo; el acorde actual se resalta y los siguientes se ven en cola. Cada acorde lleva su color de función y, si se activa, su número romano.
- **Letra sincronizada** (si el cifrado la incluye), con el acorde encima de la sílaba.
- **Teclado guía** que anticipa el siguiente acorde (las teclas se iluminan suavemente un pulso antes).
- **Banda fantasma y metrónomo**, con estilos (balada, pop, vals, reggaetón) y volumen por pista.
- **Controles de práctica**: modo de validación (estricto, fluido o personalizado), manos (bajo, acorde, ambas), tempo y rampa de tempo, bucle A-B sobre una sección.
- **Marcador en vivo**: precisión, racha y un indicador de puntualidad (adelantado o atrasado).
- **Resumen al terminar**: mapa de calor por compás, acordes problemáticos y un botón "practicar este acorde" que lleva el acorde al Laboratorio en modo Tocar.

La gestión de canciones (subir, pegar, editar, transportar) se abre como un panel lateral dentro del Escenario, sin pantalla propia.

### 3.3 Ajustes (hoja lateral)

Accesible desde ambas superficies con un icono de engranaje: perfil de calibración de audio, dispositivos MIDI, tema (claro, oscuro, sistema), notación (americana o latina), tamaño del teclado, latencia, exportar e importar datos, y la ruta sugerida (activar o reiniciar).

### 3.4 Navegación

Dos pestañas inferiores en móvil (Laboratorio, Escenario) y un riel lateral en escritorio. El progreso y las estadísticas aparecen en contexto (resúmenes de sesión, nivel de dominio en cada acorde) y no tienen sección propia.

---

## 4. Arquitectura

### 4.1 Vista por capas

```mermaid
flowchart TB
  subgraph UI["Capa de UI (Svelte 5)"]
    LAB[Laboratorio]
    STG[Escenario]
    SET[Ajustes]
    KB[Componente Teclado]
  end

  subgraph STATE["Estado de la app (runes y stores)"]
    APPSTATE[Sesión, tema, notación, tonalidad activa]
  end

  subgraph CORE["Núcleo puro (TypeScript sin DOM)"]
    THEORY[Motor teórico<br/>acordes, intervalos, funciones, emociones]
    SONG[Motor de canciones<br/>parser ChordPro, transposición, análisis]
    PRACTICE[Motor de práctica<br/>validador, alineador, puntuación]
  end

  subgraph ENGINES["Motores con E/S"]
    OUT[Audio de salida<br/>Tone.js: piano, banda, metrónomo]
    INPUT[Fuentes de entrada<br/>MIDI, micrófono, toque, teclado PC]
    LISTEN[Motor de escucha<br/>AudioWorklet + Worker DSP]
  end

  subgraph DATA["Persistencia (Dexie / IndexedDB)"]
    DB[(Canciones, sesiones,<br/>intentos, calibración,<br/>dominio, ajustes)]
  end

  UI --> STATE
  STATE --> CORE
  STATE --> OUT
  INPUT --> PRACTICE
  LISTEN --> INPUT
  PRACTICE --> STATE
  CORE --> DATA
  STATE --> DATA
```

La regla de dependencias es estricta: el **núcleo puro** no conoce el navegador, de modo que puede probarse con Vitest sin DOM y reutilizarse si algún día se hace una app nativa. Los motores con E/S implementan interfaces definidas por el núcleo.

### 4.2 Stack y justificación

| Pieza | Elección | Por qué |
|---|---|---|
| Lenguaje | TypeScript estricto | Tipos para el modelo musical (notas, intervalos, eventos) y mejor código generado por IA. |
| Build | Vite | Arranque rápido, soporte nativo de Workers y AudioWorklets. |
| UI | Svelte 5 | Reactividad fina y bundle pequeño; el teclado y el carril se actualizan decenas de veces por segundo sin el coste de un DOM virtual. |
| Estilos | Tailwind CSS v4 con tokens en variables CSS | Tema claro y oscuro a partir de los mismos tokens; diseño responsivo rápido. |
| PWA | vite-plugin-pwa (Workbox) | Manifest, service worker, precache y actualizaciones controladas. |
| Teoría musical | Tonal.js | Biblioteca madura para acordes, escalas, intervalos y transposición. Se envuelve en el motor teórico para no acoplar la app a ella. |
| Audio de salida | Tone.js con samples de piano (por ejemplo Salamander Grand, licencia libre) | Transporte con tempo, secuenciación de la banda y metrónomo preciso. |
| Captura | Web Audio API, `getUserMedia`, AudioWorklet | Procesado en un hilo de audio dedicado con baja latencia. |
| Análisis | Web Worker con FFT propia o una librería ligera; Basic Pitch (TF.js) como modo avanzado opcional | Mantiene el hilo principal libre. |
| MIDI | Web MIDI API | Disponible en Chrome Android, Chrome/Edge y Firefox de escritorio. |
| Datos | Dexie sobre IndexedDB | Consultas cómodas, migraciones de esquema y buen soporte offline. |
| Pruebas | Vitest, Testing Library, Playwright | Unitarias del núcleo, componentes y E2E con permisos simulados. |
| Calidad | ESLint, Prettier, svelte-check, Lighthouse CI | Revisión automática en cada PR. |
| Despliegue | Cloudflare Pages (o GitHub Pages si el repo es público) | HTTPS obligatorio para micrófono, service worker e instalación. |

### 4.3 Fuentes de entrada unificadas

Todas las entradas (toque en pantalla, teclado del ordenador, MIDI y micrófono) implementan una misma interfaz `InputSource` y emiten el mismo tipo de evento. Así el motor de práctica no sabe ni le importa de dónde viene el sonido, y las pruebas pueden inyectar secuencias simuladas.

| Campo del evento `ChordFrame` | Descripción |
|---|---|
| `t` | Marca de tiempo en milisegundos, en el reloj del AudioContext. |
| `source` | `touch`, `pc-keyboard`, `midi` o `mic`. |
| `notes` | Notas MIDI activas (exactas en MIDI, toque y teclado; estimadas en micrófono). |
| `chroma` | Vector de 12 energías por clase de nota (solo micrófono). |
| `confidence` | 0 a 1. Siempre 1 en MIDI. |
| `onset` | Indica si el frame contiene un ataque nuevo. |

El **validador** recibe un `ChordTarget` (acorde esperado, inversión opcional, ventana temporal) y una corriente de `ChordFrame`, y devuelve un `Verdict` (acierto, parcial o fallo, notas correctas, faltantes y sobrantes, desviación temporal).

Cuando hay MIDI y micrófono a la vez, MIDI tiene prioridad y el micrófono queda en modo "aprendizaje" para la calibración (apartado 5.4).

### 4.4 Modelo de datos

| Entidad | Campos principales | Notas |
|---|---|---|
| `Song` | id, título, artista, tonalidad, tempo, compás, fuente (texto original), secciones, fechas | El texto original se guarda tal cual para poder reeditarlo. |
| `Section` | nombre (verso, coro...), compases con sus acordes y duraciones, letra opcional | Generada por el parser. |
| `ChordEvent` | símbolo, raíz, calidad, bajo (slash), inicio y duración en pulsos, grado calculado | Unidad mínima del carril. |
| `PracticeSession` | id, canción o ejercicio, modo, tempo, inicio, duración, puntuación global | Una por cada vez que se pulsa "empezar". |
| `Attempt` | sesión, índice del acorde, veredicto, desviación en ms, notas faltantes y sobrantes, fuente | Base del mapa de calor y de las métricas. |
| `ChordMastery` | símbolo normalizado, nivel (0 a 5), próximo repaso, aciertos y fallos | Repetición espaciada (sistema Leitner). |
| `CalibrationProfile` | id, nombre, dispositivo de entrada, piso de ruido, ganancia, referencia La4, latencia, umbrales, plantillas aprendidas | Varios perfiles (piano de casa, teclado digital, otra sala). |
| `Settings` | tema, notación, tamaño del teclado, perfil activo, ruta sugerida | Un único registro. |

El esquema se versiona con las migraciones de Dexie desde el primer día. La app pide `navigator.storage.persist()` para que el navegador no borre los datos por falta de espacio.

### 4.5 Estructura de carpetas propuesta

```text
pianolab/
├── CLAUDE.md                 # Contexto para agentes (ver apartado 9)
├── AGENTS.md                 # Puntero neutral para otros agentes
├── README.md
├── CHANGELOG.md
├── LICENSE
├── .github/
│   ├── workflows/            # CI, despliegue
│   ├── ISSUE_TEMPLATE/
│   └── pull_request_template.md
├── docs/
│   ├── PLAN_DE_DESARROLLO.md
│   ├── usuario/              # Guía de uso (producto)
│   └── dev/                  # Documentación operativa para agentes
│       ├── fases/
│       ├── adr/
│       ├── handoff/
│       └── prompts/
├── public/
│   ├── icons/
│   └── samples/              # Samples de piano (carga diferida)
├── src/
│   ├── core/                 # Núcleo puro, sin DOM
│   │   ├── theory/
│   │   ├── song/
│   │   └── practice/
│   ├── engines/
│   │   ├── audio-out/
│   │   ├── input/
│   │   └── listen/           # worklet/ y worker/
│   ├── data/                 # Dexie, repositorios, migraciones, respaldo
│   ├── state/
│   ├── ui/
│   │   ├── components/       # Teclado, carril, chips, paneles
│   │   ├── surfaces/         # Laboratorio, Escenario, Ajustes
│   │   └── theme/            # Tokens y temas
│   └── content/              # Catálogos: emociones, progresiones, ruta
└── tests/
    ├── unit/
    ├── e2e/
    └── fixtures/audio/       # Grabaciones etiquetadas para el detector
```

### 4.6 Consideraciones de PWA

- **Instalación**: manifest con iconos maskable, `display: standalone`, colores de tema para claro y oscuro, capturas para el diálogo enriquecido de instalación en Android.
- **Offline**: precache del shell de la app; los samples de piano (varios MB) se cachean bajo demanda con una estrategia cache-first y un indicador de descarga en Ajustes.
- **Actualizaciones**: el service worker no se activa en mitad de una sesión de práctica; se muestra un aviso "nueva versión disponible" y se aplica al recargar.
- **Pantalla encendida**: Screen Wake Lock API mientras hay práctica activa.
- **Permisos**: el micrófono se pide solo al pulsar por primera vez una acción que lo necesita, con una pantalla previa que explica para qué se usa.

---

## 5. Arquitectura de escucha (micrófono y MIDI)

### 5.1 Planteamiento

Detectar cualquier acorde a partir de audio polifónico es un problema difícil. La app tiene una ventaja que conviene aprovechar: **casi siempre sabe qué acorde espera**. Verificar que suena un acorde concreto (y medir cuánto se parece a sus rivales cercanos) es bastante más fiable que reconocer un acorde desconocido. El diseño se apoya en esa idea y deja el reconocimiento libre para el modo Explorar, donde un error tiene poco coste.

### 5.2 Pipeline

```mermaid
flowchart LR
  MIC[getUserMedia<br/>sin AGC, sin supresión<br/>de ruido ni de eco] --> WL[AudioWorklet<br/>buffer circular<br/>y nivel RMS]
  WL -->|SharedArrayBuffer o<br/>MessagePort| WK[Worker DSP]
  subgraph WK[Worker DSP]
    direction TB
    F1[Ventana Hann + FFT<br/>4096 a 8192 muestras,<br/>salto 512 a 1024] --> F2[Espectro a escala<br/>logarítmica por semitono<br/>con referencia La4 calibrada]
    F2 --> F3[Supresión de armónicos<br/>HPS o NNLS simplificado]
    F3 --> F4[Cromagrama de 12 bins<br/>+ notas candidatas]
    F4 --> F5[Detección de ataques<br/>flujo espectral]
  end
  WK --> MT[Comparador de plantillas<br/>acorde esperado frente a rivales]
  MT --> SM[Suavizado temporal<br/>mediana o HMM ligero]
  SM --> CF[ChordFrame]
  MIDI[Web MIDI] --> CF
  CF --> VAL[Validador]
```

Detalles de diseño:

- **Restricciones de captura**: `echoCancellation`, `noiseSuppression` y `autoGainControl` desactivados, porque esos filtros están pensados para voz y deforman la música. Si el navegador no los respeta, se registra y se avisa en la calibración.
- **Ventana**: 4096 muestras a 48 kHz (unos 85 ms) da resolución suficiente desde el Do3 aproximadamente. Para bajos graves se ofrece una ventana de 8192 a cambio de más latencia. Es un parámetro del perfil.
- **Plantillas**: cada acorde se modela como un vector de 12 clases con pesos para sus armónicos. Las plantillas iniciales son teóricas; la calibración las ajusta al timbre del piano real.
- **Comparación**: similitud coseno entre el cromagrama y la plantilla esperada, comparada con las de los rivales más próximos (misma raíz con otra calidad, relativo mayor o menor, acorde que comparte dos notas). Se acepta si supera un umbral absoluto **y** un margen frente al mejor rival.
- **Notas individuales**: además del cromagrama, se estiman picos por semitono para poder decir "falta la tercera" o "sobra un Fa#".
- **Modo avanzado (Fase 8)**: transcripción polifónica con Basic Pitch en TF.js, activable en dispositivos potentes.

### 5.3 Latencia objetivo

| Tramo | Presupuesto |
|---|---|
| Captura y buffer del worklet | 10 a 20 ms |
| Ventana de análisis (mitad efectiva) | 40 a 45 ms |
| FFT, cromagrama, comparación | menos de 10 ms |
| Suavizado (2 a 3 frames) | 20 a 60 ms |
| Render de la retroalimentación | 16 ms |
| **Total objetivo** | **menos de 150 ms (p95) en un Android de gama media** |

La latencia medida se compensa al puntuar la puntualidad, de modo que el usuario no sea penalizado por el retraso del sistema.

### 5.4 Calibración

Asistente de seis pasos, repetible en cualquier momento desde Ajustes. Cada resultado se guarda en un `CalibrationProfile` con nombre.

| Paso | Qué pide | Qué mide |
|---|---|---|
| 1. Dispositivo | Elegir micrófono (interno, auriculares, USB) | Capacidades y si se respetan las restricciones de captura |
| 2. Silencio | 3 segundos sin tocar | Piso de ruido por banda de frecuencia |
| 3. Nivel | Tocar un acorde fuerte | Ganancia y margen antes de saturar |
| 4. Afinación | Tocar La4 | Desviación en cents respecto a 440 Hz (pianos acústicos desafinados) |
| 5. Timbre | Tocar 4 acordes guiados (por ejemplo C, Am, F, G en zonas distintas del teclado) | Ajuste de pesos armónicos de las plantillas |
| 6. Latencia | Tocar al compás de 8 clics del metrónomo | Retraso medio entre clic y ataque detectado |

**Calibración asistida por MIDI.** Si hay un piano digital conectado, el paso 5 se vuelve automático: mientras el usuario toca cualquier cosa, la app compara lo que dice el MIDI (la verdad) con lo que estima el micrófono y ajusta umbrales y plantillas. Esa misma captura alimenta el conjunto de pruebas del detector (apartado 10).

### 5.5 Personalización

Controles expuestos en Ajustes, con valores por defecto sensatos y un botón "restablecer":

- **Sensibilidad** (umbral de confianza).
- **Tolerancia de inversión**: aceptar cualquier inversión o exigir la indicada.
- **Tolerancia de octava** y de duplicaciones (tocar la raíz en ambas manos no es un error).
- **Ventana temporal** de aceptación en modo fluido (por ejemplo ±150 ms).
- **Rango de teclado** que se analiza (útil para ignorar el bajo de la banda si suena por altavoz).
- **Compensación de latencia** manual.
- **Uso de auriculares**: si la banda suena por altavoz, el micrófono la oye. Se recomienda usar auriculares y, si no, se resta la señal conocida de la banda del análisis (cancelación simple por referencia) y se baja el volumen de la banda durante la ventana de validación.

---

## 6. UI/UX y sistema de diseño

### 6.1 Principios visuales

- Interfaz limpia centrada en el teclado; el resto de elementos se repliega cuando no se usa.
- Retroalimentación inmediata con animaciones cortas (150 a 250 ms) y sin efectos que distraigan durante la práctica.
- Un único sistema de color con significado: color por intervalo dentro del acorde y color por función armónica dentro de la tonalidad. Nunca se mezclan los dos en la misma vista; el usuario elige cuál ver.

### 6.2 Tokens y temas

Los colores, espacios, radios, tipografías y sombras se definen como variables CSS en `:root` y se redefinen para el tema oscuro. El tema sigue a `prefers-color-scheme` por defecto y tiene un conmutador manual de tres estados (claro, oscuro, sistema) que se guarda en Ajustes y se aplica antes del primer pintado para evitar el parpadeo.

| Grupo de tokens | Ejemplos |
|---|---|
| Superficies | fondo, superficie elevada, borde, texto principal, texto secundario |
| Teclado | tecla blanca, tecla negra, tecla pulsada, tecla objetivo |
| Intervalos | raíz, tercera, quinta, séptima, extensiones |
| Funciones | tónica (reposo), subdominante (preparación), dominante (tensión), relativas, prestados |
| Estado | acierto, parcial, fallo, neutro |

En tema oscuro las teclas blancas no son blanco puro (para no deslumbrar) y los colores de función se ajustan para mantener un contraste mínimo de 3:1 contra la tecla y de 4.5:1 en el texto.

### 6.3 Diseño responsivo

| Contexto | Disposición |
|---|---|
| Móvil vertical | Teclado de 1,5 a 2 octavas, desplazable; panel contextual en hoja inferior. |
| Móvil horizontal | Modo recomendado para el Escenario: carril arriba, teclado de 2 a 3 octavas abajo. |
| Tableta | Teclado de 3 octavas y panel lateral. |
| Escritorio | Teclado de 4 o más octavas, panel contextual en columna, atajos de teclado. |

El teclado se centra automáticamente en las notas relevantes del acorde o de la canción.

### 6.4 Accesibilidad

- Aciertos y fallos se comunican con color **y** con icono o forma (contorno, marca, cruz), pensando en daltonismo.
- Todas las acciones son alcanzables por teclado; el teclado del ordenador funciona como piano (fila A-S-D-F para teclas blancas, fila Q-W-E-R para negras).
- Etiquetas ARIA y anuncios en vivo para los veredictos.
- Respeto de `prefers-reduced-motion`.
- Tamaños táctiles mínimos de 44 px.

---

## 7. Fases de desarrollo

### 7.0 Vista general

```mermaid
flowchart LR
  F0[F0 Cimientos<br/>y repo GitHub] --> F1[F1 Laboratorio I<br/>triadas e intervalos]
  F1 --> F2[F2 Armonía<br/>funcional]
  F1 --> F3[F3 MIDI y primer<br/>bucle de validación]
  F3 --> F4[F4 Escucha por<br/>micrófono y calibración]
  F2 --> F5[F5 Canciones<br/>y banda fantasma]
  F4 --> F6[F6 Práctica guiada<br/>y puntuación]
  F5 --> F6
  F6 --> F7[F7 Progreso<br/>y pulido]
  F7 --> F8[F8 Experimental]
```

Cada fase termina con una versión desplegada y usable (etiqueta `v0.N.0`). F2 y F3 pueden avanzar en paralelo.

| Fase | Tamaño relativo | Modelo principal | Valor que entrega |
|---|---|---|---|
| F0 | S | Sonnet 5.5 | Repo, PWA instalable vacía, tema, CI |
| F1 | M | Sonnet 5.5 (+ Haiku 5.5) | Ver, oír y entender triadas |
| F2 | M | Sonnet 5.5 | Funciones, progresiones, inversiones, séptimas |
| F3 | S | Sonnet 5.5 (+ Haiku 5.5) | Validación exacta con piano digital |
| F4 | L | Opus 5.5 | Validación por micrófono con calibración |
| F5 | M | Sonnet 5.5 | Subir y tocar canciones con banda |
| F6 | L | Opus 5.5 (+ Sonnet 5.5) | Modos estricto y fluido, métricas |
| F7 | M | Haiku 5.5 + Sonnet 5.5 | Progreso, retos, pulido y release 1.0 |
| F8 | L | Opus 5.5 | Funciones experimentales |

---

### Fase 0: Cimientos y repositorio

**Objetivo.** Tener el repositorio en GitHub, el proyecto configurado y una PWA vacía, instalable y desplegada, con tema claro y oscuro y la documentación para agentes en su sitio.

**Alcance.**

1. **Crear el repositorio en GitHub** (primer paso de todo el proyecto):
   - Nombre propuesto: `pianolab-pwa`. Visibilidad privada mientras dure el desarrollo (evita exponer contenido inspirado en un curso de pago); se puede hacer público al llegar a la 1.0.
   - Licencia MIT (o ninguna si se mantiene privado), `README.md` inicial, `.gitignore` para Node y Vite.
   - Rama `main` protegida: solo se entra por PR con CI en verde; merge por squash.
   - Estrategia de ramas: `fase-N/<tema-corto>` por tarea (por ejemplo `fase-1/teclado`), etiqueta `v0.N.0` al cerrar cada fase.
   - Convención de commits: Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`), base del `CHANGELOG`.
   - Plantillas: issue de funcionalidad, issue de bug y plantilla de PR con casillas de la Definición de Hecho.
   - Etiquetas: `fase:0` a `fase:8`, `tipo:feat`, `tipo:bug`, `tipo:docs`, `modelo:haiku`, `modelo:sonnet`, `modelo:opus` (permiten ver qué modelo implementó cada cosa y medir resultados).
   - Un **milestone por fase** con sus issues creados a partir de este documento.
   - GitHub Actions: lint, typecheck, pruebas unitarias y build en cada PR; E2E con Playwright en PR a `main`; despliegue automático al hacer merge.
   - Despliegue con HTTPS (Cloudflare Pages con repo privado, o GitHub Pages si el repo es público o la cuenta lo permite) y previsualización por PR.
   - Primer commit: este `docs/PLAN_DE_DESARROLLO.md`.
2. Proyecto Vite + Svelte 5 + TypeScript estricto, ESLint, Prettier, Vitest, Playwright.
3. Tailwind v4 con los tokens del apartado 6.2 y el conmutador de tema.
4. Manifest, iconos, service worker y aviso de actualización.
5. Esqueleto de navegación con las dos superficies vacías y la hoja de Ajustes.
6. Dexie con el esquema v1 vacío y migraciones preparadas.
7. `CLAUDE.md`, `AGENTS.md` y la estructura `docs/dev/` (apartado 9).

**Fuera de alcance.** Cualquier funcionalidad musical.

**Criterios de aceptación.**
- El repo existe en GitHub con `main` protegida, milestones y etiquetas creados.
- Un PR de prueba ejecuta el CI y se despliega una previsualización.
- La app se instala en un Android real y en Chrome de escritorio y abre sin conexión.
- El tema respeta el del sistema y el conmutador manual persiste tras recargar, sin parpadeo.
- Lighthouse: instalable como PWA, rendimiento y accesibilidad de 90 o más.

**Riesgos.** Configuración de GitHub Pages con repo privado (mitigación: Cloudflare Pages). Elección de iconos y colores definitiva (se puede iterar).

**Modelo recomendado: Sonnet 5.5.** Es configuración de herramientas muy documentada y con muchos archivos pequeños que deben encajar entre sí (Vite, PWA, Tailwind, CI). Sonnet maneja bien ese tipo de trabajo multiarchivo con rapidez y coste razonable. Opus no aporta ventaja en tareas sin diseño algorítmico, y Haiku tiende a fallar en los detalles de integración entre plugins y versiones.

---

### Fase 1: Laboratorio de Acordes I (triadas e intervalos)

**Objetivo.** El usuario elige cualquier triada, la ve en el teclado, la oye, entiende su estructura de intervalos y su sensación, y compara variantes mayor, menor, disminuida y aumentada.

**Alcance.**
- Componente **Teclado** reutilizable: rango configurable, entrada táctil, ratón y teclado del ordenador, resaltado por intervalo, animaciones de transición entre acordes.
- **Motor teórico** (núcleo puro): notas, intervalos, construcción de triadas, nombres en notación americana y latina, enarmonía correcta (La# frente a Sib según contexto).
- Selector de raíz y calidad (mayor, menor, disminuido, aumentado).
- Panel *Estructura*: fórmula, intervalos desde la raíz y semitonos entre notas consecutivas.
- Panel *Sensación*: catálogo propio de descripciones emocionales y referencias (archivo de contenido en `src/content/`).
- Animación didáctica de "morfosis": al cambiar de calidad, se ve qué nota se mueve y cuántos semitonos.
- **Audio de salida** con Tone.js: tocar en bloque o arpegiado, samples de piano con carga diferida y un sintetizador de reserva mientras cargan.
- Conmutador de notación en Ajustes.

**Criterios de aceptación.**
- Las 48 triadas (12 raíces por 4 calidades) se construyen, nombran y suenan correctamente; cubierto por pruebas unitarias.
- Cambiar de calidad anima la nota que cambia y lo explica en texto ("la tercera baja de Mi a Mib: de 4 a 3 semitonos").
- El teclado responde en menos de 50 ms al toque en Android.
- Funciona sin conexión una vez cargados los samples.

**Riesgos.** Latencia de audio en Android (mitigar con `latencyHint: "interactive"` y desbloqueo del AudioContext en el primer gesto). Tamaño de los samples (usar un subconjunto de notas y transponer).

**Modelo recomendado: Sonnet 5.5, con Haiku 5.5 para contenido.** El teclado y el motor teórico requieren un diseño de componentes y tipos bien pensado que Sonnet resuelve con solvencia. El catálogo de emociones, los textos de ayuda y las tablas de pruebas exhaustivas (48 acordes) son trabajo repetitivo con especificación clara, ideal para Haiku: rápido y barato, con revisión humana posterior del tono musical.

---

### Fase 2: Armonía funcional, progresiones e inversiones

**Objetivo.** Pasar del acorde aislado al acorde dentro de una tonalidad: grados, funciones con colores, progresiones famosas, inversiones y acordes de cuatro notas.

**Alcance.**
- Selector de tonalidad (mayor y menor) y **tira de tonalidad** con los siete acordes diatónicos, números romanos y color por función.
- Panel *Función*: papel del acorde, resoluciones habituales y "a dónde quiere ir".
- **Biblioteca de progresiones**: los 50 (I-vi-IV-V), 4 acordes del pop (I-V-vi-IV), cadencia andaluza, ii-V-I, canon, blues de 12 compases, con reproducción a tempo y resaltado del acorde activo.
- **Inversiones**: control deslizante (sin invertir, 1.ª, 2.ª y 3.ª para cuatriadas) con visualización de la nota que pasa arriba; sugerencia de inversión con menor movimiento de voces entre dos acordes.
- **Acordes ampliados**: 7, maj7, m7, m7b5, dim7, sus2, sus4, add9 y acordes con bajo (slash).
- **Círculo de quintas** como selector de tonalidad alternativo (se abre en un popover dentro del Laboratorio).
- **Transposición** de progresiones a cualquier tonalidad.
- Modo **Escuchar** (reto auditivo de calidad y de grado) con la primera versión de `ChordMastery`.
- Ruta sugerida (apartado 2.3) como barra de niveles.

**Criterios de aceptación.**
- Las funciones y grados son correctos en las 24 tonalidades (pruebas unitarias).
- Al tocar una progresión, el teclado muestra la conducción de voces con la inversión más cercana si está activada.
- El reto auditivo registra aciertos en IndexedDB y prioriza lo fallado.
- El usuario puede pasar de "explorar Am" a "Am como vi en Do mayor" a "tocar la progresión de los 50" sin salir del Laboratorio.

**Riesgos.** Sobrecarga visual del panel (mitigar con pestañas compactas y valores por defecto discretos). Ambigüedad en nombres de acordes (usar Tonal.js con reglas propias de normalización).

**Modelo recomendado: Sonnet 5.5.** Es lógica de dominio bien definida (teoría musical) más UI interactiva de complejidad media. Sonnet tiene buen conocimiento de teoría musical y de Svelte, y responde rápido en el ciclo de iteración de UI. Conviene pedir a Opus una revisión puntual del algoritmo de conducción de voces si los resultados no convencen.

---

### Fase 3: Entrada MIDI y primer bucle de validación

**Objetivo.** Validar acordes de forma exacta cuando hay un piano digital conectado, y dejar construido el validador que luego usará el micrófono.

**Alcance.**
- Interfaz `InputSource` y evento `ChordFrame` (apartado 4.3).
- Fuentes: toque, teclado del ordenador y **Web MIDI** (selección de dispositivo, reconexión automática, velocidad, pedal de sustain).
- **Validador** (núcleo puro): compara notas tocadas con el `ChordTarget` y devuelve notas correctas, faltantes y sobrantes, tolerando octavas y duplicaciones según la configuración.
- Modo **Tocar** del Laboratorio: la app pide un acorde o una progresión con metrónomo; el teclado pinta en verde lo correcto, en ámbar lo que falta y en rojo lo que sobra, con icono además del color.
- Grabación opcional de sesiones MIDI para usarlas como datos de prueba.
- Degradación en navegadores sin Web MIDI (Safari): el selector se oculta y se explica por qué.

**Criterios de aceptación.**
- Con un teclado MIDI, el veredicto aparece en menos de 30 ms.
- El validador tiene pruebas con secuencias simuladas que cubren inversiones, duplicaciones, notas extra y acordes incompletos.
- El modo Tocar funciona también con el teclado del ordenador (útil para probar sin piano).

**Riesgos.** Permisos de MIDI y diferencias entre navegadores. Teclados Bluetooth MIDI con emparejamiento irregular en Android (documentar el procedimiento).

**Modelo recomendado: Sonnet 5.5, con Haiku 5.5 para pruebas.** La API de Web MIDI es sencilla y está bien documentada; el validador tiene lógica clara. Sonnet lo diseña e implementa con fiabilidad. Haiku genera con eficacia la batería de casos de prueba del validador a partir de una tabla de especificación.

---

### Fase 4: Motor de escucha por micrófono y calibración

**Objetivo.** Validar acordes tocados en un piano acústico o digital usando solo el micrófono, con un asistente de calibración y perfiles personalizables.

**Alcance.**
- Captura con AudioWorklet y análisis en Worker (apartado 5.2).
- Cromagrama, estimación de notas, detección de ataques y suavizado temporal.
- Comparador por plantillas con verificación frente a rivales.
- **Asistente de calibración** de seis pasos y gestión de varios perfiles (apartado 5.4).
- **Calibración asistida por MIDI** y grabación de un conjunto etiquetado (audio + MIDI) para pruebas de regresión del detector.
- Controles de personalización (apartado 5.5).
- Indicador visual de escucha: nivel de entrada, nota dominante y confianza, útil para que el usuario entienda por qué la app duda.
- Mitigación del sonido de la banda por altavoz (atenuación durante la ventana de validación y cancelación simple por referencia).
- Integración como `InputSource` de tipo `mic`, de forma que el modo Tocar del Laboratorio funcione sin cambios.

**Criterios de aceptación.**
- En una sala tranquila, con el perfil calibrado, el detector acierta al menos el 90 % de las triadas del conjunto de prueba grabado (verdad tomada del MIDI) y al menos el 80 % de las cuatriadas.
- Tasa de falsos aciertos (aceptar un acorde incorrecto) inferior al 5 %.
- Latencia p95 por debajo de 150 ms en un Android de gama media.
- El hilo principal mantiene 60 fps con la escucha activa.
- El asistente de calibración se completa en menos de 2 minutos.

**Riesgos.** Es la fase con más incertidumbre técnica. Precisión con acordes graves, pianos desafinados, ruido ambiente y micrófonos de móvil con filtros que no se pueden desactivar. Mitigaciones: verificación de hipótesis en lugar de reconocimiento libre, calibración por timbre, perfiles por sala y la opción MIDI siempre disponible. Se reserva un *spike* técnico de una semana al inicio para validar el enfoque con grabaciones reales antes de construir la UI.

**Modelo recomendado: Opus 5.5.** Combina procesado digital de señal, concurrencia entre hilos de audio y Workers, presupuestos de latencia y decisiones con compromisos difíciles (tamaño de ventana, umbrales, suavizado). Opus es el modelo con razonamiento más profundo y el más adecuado para diseñar el algoritmo y depurar errores sutiles de tiempo real. Su mayor coste y lentitud se justifican aquí. Una vez fijado el diseño en un ADR, la UI del asistente de calibración puede delegarse a Sonnet.

---

### Fase 5: Canciones, banda fantasma y metrónomo

**Objetivo.** El usuario sube o pega una canción en cifrado de acordes y la ve en el Escenario con su carril, letra, análisis armónico y acompañamiento.

**Alcance.**
- **Parser** (núcleo puro) que acepta dos formatos:
  - ChordPro: directivas `{title}`, `{artist}`, `{key}`, `{tempo}`, `{time}`, secciones `{start_of_chorus}` y acordes entre corchetes dentro de la letra.
  - Rejilla simple de compases separados por barras, donde varios acordes en un compás se reparten el tiempo.
- Ejemplo del formato aceptado (texto de entrada para el parser):

  ```text
  {title: Ejemplo}
  {key: C}
  {tempo: 80}
  {time: 4/4}

  {start_of_verse}
  [C]Esta es la [Am]letra de
  [F]una canción de [G]prueba
  {end_of_verse}

  | C | Am | F | G |
  ```
- Importación desde archivo (`.cho`, `.chopro`, `.txt`), pegado de texto y editor con vista previa en vivo y errores señalados por línea.
- Detección automática de la tonalidad si no se indica, análisis de grados y colores de función en el carril.
- Transposición de la canción (con opción de guardar la versión transportada).
- **Escenario** con carril de acordes, letra sincronizada, teclado guía y anticipación del siguiente acorde.
- **Banda fantasma** con Tone.js: bajo que sigue la raíz, patrón de batería y pad, en estilos balada, pop, vals y reggaetón; volumen por pista.
- **Metrónomo** con acento en el primer tiempo, cuenta previa y rampa de tempo.
- Bucle A-B por sección o rango de compases.
- Biblioteca local de canciones con búsqueda.

**Criterios de aceptación.**
- El parser procesa correctamente un conjunto de al menos 20 canciones de prueba en ambos formatos (pruebas unitarias con ejemplos propios o de dominio público).
- La banda y el carril permanecen sincronizados durante 5 minutos sin deriva perceptible.
- Transportar actualiza carril, teclado y grados de forma coherente.
- El editor señala errores de sintaxis con número de línea y no pierde el texto.

**Riesgos.** Variedad de formatos de cifrado copiados de internet (mitigar con un parser tolerante y mensajes claros). Derechos de autor de las canciones: la app no incluye canciones con copyright; las que sube el usuario se quedan en su dispositivo.

**Modelo recomendado: Sonnet 5.5.** Un parser con gramática conocida, una UI con sincronización temporal y la secuenciación con Tone.js son trabajos de complejidad media en los que Sonnet ofrece la mejor relación entre calidad, velocidad y coste. Haiku puede generar el corpus de canciones de prueba en ambos formatos.

---

### Fase 6: Práctica guiada, validación y cuantificación

**Objetivo.** Tocar una canción completa con la guía de la app, elegir entre validación estricta o fluida, ver aciertos y fallos en tiempo real y obtener métricas útiles al terminar.

**Alcance.**
- **Modos de validación**, construidos sobre dos ejes (rigor armónico y rigor temporal) con dos preajustes y uno personalizado:

| | Estricto | Fluido |
|---|---|---|
| Avance | La canción **espera** en cada acorde hasta que se toca bien (la banda sostiene). | La canción **sigue** al tempo pase lo que pase. |
| Notas | Exactas, incluida la inversión si la canción la indica. | Acepta cualquier inversión, octava y duplicación; un acorde con 2 de 3 notas cuenta como parcial. |
| Tiempo | Sin presión de tiempo; se mide el tiempo de reacción. | Ventana de aceptación configurable (por ejemplo ±150 ms) con compensación de latencia. |
| Uso típico | Aprender una canción nueva. | Interpretarla y medir fluidez. |

- **Alineador** (núcleo puro) que empareja los acordes tocados con los esperados en tiempo real, tolerando acordes repetidos, adelantos y saltos, y que se recupera si el usuario se pierde.
- **Indicación visual de aciertos y fallos**: en el carril (marca por acorde), en el teclado (notas correctas, faltantes y sobrantes) y en un indicador de puntualidad.
- **Práctica por manos**: "solo bajo" (valida la raíz o el bajo indicado), "solo acorde", "ambas manos".
- **Rampa de tempo**: empieza al 60 % y sube un 5 % tras cada pasada con precisión superior a un umbral.
- **Cuantificación**:

| Métrica | Definición |
|---|---|
| Precisión | Porcentaje de acordes correctos (parciales cuentan la mitad). |
| Puntualidad | Desviación media y dispersión en ms respecto al tiempo esperado (modo fluido). |
| Tiempo de reacción | Tiempo medio hasta el acierto (modo estricto). |
| Limpieza | Notas sobrantes por acorde. |
| Racha | Máximo de aciertos consecutivos. |
| Puntuación | 0 a 100, combinación ponderada y documentada de las anteriores. |

- **Resumen de sesión**: mapa de calor por compás, los tres acordes más fallados con enlace a practicarlos en el Laboratorio, comparación con la sesión anterior.
- Persistencia de `PracticeSession` y `Attempt`, y actualización de `ChordMastery`.

**Criterios de aceptación.**
- El alineador supera un conjunto de pruebas con interpretaciones simuladas (perfectas, con retrasos, con acordes saltados, con acordes repetidos y con pérdida y recuperación).
- En modo estricto la banda espera sin cortes audibles.
- La puntuación de una sesión simulada coincide con el cálculo manual.
- Con MIDI y con micrófono calibrado se puede tocar una canción de 4 acordes de principio a fin y obtener un resumen coherente.

**Riesgos.** Un detector de micrófono imperfecto puede frustrar en modo estricto (mitigar: el modo estricto con micrófono permite "dar por bueno" manualmente y registra el caso para mejorar la calibración). Diseño de una puntuación que motive sin castigar.

**Modelo recomendado: Opus 5.5, con Sonnet 5.5 para la UI.** El alineador en tiempo real y el sistema de puntuación son problemas algorítmicos con muchos casos límite, donde la capacidad de razonamiento de Opus reduce errores sutiles y retrabajo. Opus diseña y escribe el núcleo (validador ampliado, alineador, métricas) con sus pruebas; Sonnet construye la UI del Escenario y del resumen sobre esos contratos.

---

### Fase 7: Progreso, retos y pulido para la 1.0

**Objetivo.** Cerrar el producto: progreso visible en contexto, motivación ligera, rendimiento, accesibilidad, respaldo de datos y una release limpia.

**Alcance.**
- Indicadores de dominio en el Laboratorio (nivel por acorde y por nivel de la ruta).
- Objetivo de sesión (por defecto 20 minutos) y racha de días de práctica, con recordatorio opcional mediante notificación local.
- Historial por canción (evolución de la puntuación) dentro del panel de la canción.
- **Exportar e importar** todos los datos en un archivo JSON versionado, con validación al importar y opción de fusionar o reemplazar.
- Revisión de accesibilidad (auditoría con axe y prueba manual con lector de pantalla).
- Optimización: división de código, carga diferida del motor de escucha y de los samples, presupuesto de bundle.
- Pantalla de bienvenida de primer uso (tres pasos: tema, notación, ¿tienes MIDI?).
- Guía de usuario en `docs/usuario/`.
- **Limpieza para release** (apartado 9.3) y publicación de la `v1.0.0`.

**Criterios de aceptación.**
- Lighthouse 90 o más en rendimiento, accesibilidad, buenas prácticas y PWA.
- Bundle inicial por debajo de 300 KB comprimido, sin contar samples.
- Exportar en un dispositivo e importar en otro restaura todo el estado.
- Checklist de release del apartado 9.3 completado.

**Riesgos.** Alcance que crece con ideas nuevas (mitigar: todo lo nuevo va a F8 o a issues sin milestone).

**Modelo recomendado: Haiku 5.5 para tareas acotadas y Sonnet 5.5 para integración.** Gran parte de esta fase son tareas bien especificadas y repetitivas (textos, notificaciones, esquema de exportación, ajustes de accesibilidad componente por componente, limpieza de TODO y logs) donde Haiku es rápido y económico. Sonnet se reserva para la optimización del bundle, la importación con fusión y la revisión final.

---

### Fase 8: Experimental (opcional)

**Objetivo.** Explorar funciones de mayor riesgo una vez la 1.0 es estable.

**Ideas candidatas.**
- Transcripción polifónica con Basic Pitch (TF.js) como modo de escucha avanzado.
- Patrones de mano izquierda del curso de Acompañamientos (bajo-acorde, arpegios, octavas) como guía visual en el Escenario.
- Melodía de mano derecha sobre los acordes (enlace con Piano Melodías).
- Extracción aproximada de acordes desde un archivo de audio para generar un cifrado editable.
- Sincronización opcional entre dispositivos si el respaldo manual se queda corto.

**Modelo recomendado: Opus 5.5.** Son problemas abiertos que necesitan investigación, evaluación de modelos de ML en el navegador y decisiones de arquitectura con poca documentación previa. Opus explora y documenta las opciones en un ADR antes de implementar.

---

## 8. Orquestación de IA: qué modelo de Claude usar

### 8.1 Comparativa

| Modelo | Fortalezas | Debilidades | Úsalo para |
|---|---|---|---|
| **Haiku 5.5** | El más rápido y barato. Fiable con especificaciones claras y tareas acotadas. | Pierde precisión en cambios multiarchivo y en algoritmos con casos límite. Necesita instrucciones muy concretas. | Catálogos de contenido, datos de prueba, pruebas unitarias a partir de tablas, textos, ajustes de estilo, limpieza de código, documentación rutinaria. |
| **Sonnet 5.5** | Equilibrio entre calidad, velocidad y coste. Muy competente en desarrollo web, componentes, refactors y trabajo multiarchivo. | En algoritmos de tiempo real o diseño con compromisos difíciles puede necesitar varias iteraciones. | Modelo por defecto del proyecto: funcionalidades, UI, integración de librerías, CI. |
| **Opus 5.5** | El razonamiento más profundo. Mejor para diseñar algoritmos, arquitectura, concurrencia y depurar fallos sutiles. | Más lento y caro; poco rentable para código repetitivo o de plantilla. | DSP y escucha (F4), alineador y puntuación (F6), ADRs de arquitectura, revisión de código crítica, investigación (F8). |

### 8.2 Patrón de trabajo recomendado

**Opus diseña, Sonnet implementa, Haiku completa.** En las fases críticas, Opus redacta primero un ADR con el diseño y las interfaces; Sonnet implementa siguiendo ese documento; Haiku produce datos de prueba, casos adicionales y documentación. Al cerrar cada fase, una revisión de código con Opus sobre los módulos del núcleo detecta problemas antes de que se acumulen.

### 8.3 Reglas de escalado

- **Subir de modelo** cuando el mismo error persiste tras dos intentos, cuando la tarea exige elegir entre varios diseños con compromisos, o cuando toca concurrencia, tiempo real o precisión numérica.
- **Bajar de modelo** cuando la tarea tiene una especificación cerrada y un patrón ya establecido en el código (por ejemplo, "añade estos 12 acordes al catálogo siguiendo el formato existente").
- Registrar el modelo usado con la etiqueta `modelo:*` en el issue o PR para comparar resultados a lo largo del proyecto.

### 8.4 Plantilla de prompt por tarea

Guardar en `docs/dev/prompts/plantilla-tarea.md` y rellenar en cada encargo:

```text
Contexto: Lee CLAUDE.md, docs/dev/fases/FASE_N.md y el último handoff en docs/dev/handoff/.
Tarea: <una frase con el resultado esperado>
Issue: <enlace al issue de GitHub>
Archivos relevantes: <rutas>
Restricciones: <no tocar X, respetar contrato Y, sin nuevas dependencias sin justificar>
Criterios de aceptación: <lista verificable>
Al terminar: pruebas en verde, docs actualizadas en el mismo PR, nota de handoff creada.
```

---

## 9. Documentación para agentes de IA y limpieza final

El proyecto se desarrollará en muchas sesiones con distintos modelos que no recuerdan las sesiones anteriores. La documentación es su memoria compartida. Al mismo tiempo, esa documentación operativa no debe ensuciar el producto final.

### 9.1 Dos tipos de documentación, dos ubicaciones

| Tipo | Ubicación | Público | Vida útil |
|---|---|---|---|
| Documentación de producto | `README.md`, `docs/usuario/`, `CHANGELOG.md`, `LICENSE`, `CONTRIBUTING.md` | Cualquiera que vea el repo o use la app | Permanente |
| Documentación operativa para agentes | `CLAUDE.md`, `AGENTS.md`, `CLAUDE.md` anidados, `docs/dev/` | Agentes de IA y el desarrollador | Parte permanente (convenciones, ADRs) y parte efímera (handoffs, borradores) |

### 9.2 Durante el desarrollo

**Archivos de contexto.**

- **`CLAUDE.md` en la raíz** (máximo unas 150 líneas): propósito de la app en dos frases, stack, comandos (instalar, desarrollar, probar, construir), mapa de carpetas, reglas de arquitectura (el núcleo no importa nada del navegador), convenciones de código y commits, Definición de Hecho y enlaces a los documentos de `docs/dev/`. Debe ser un índice, sin duplicar contenido de otros documentos.
- **`AGENTS.md`**: archivo corto que remite a `CLAUDE.md`, para que otros agentes o herramientas encuentren el mismo contexto.
- **`CLAUDE.md` anidados** en módulos con reglas propias, por ejemplo `src/engines/listen/CLAUDE.md` (presupuesto de latencia, prohibido asignar memoria en el worklet, cómo ejecutar las pruebas con grabaciones) o `src/core/theory/CLAUDE.md` (convenciones de enarmonía y normalización de nombres).

**Carpeta `docs/dev/`.**

| Carpeta | Contenido | Quién la escribe |
|---|---|---|
| `fases/FASE_N.md` | Especificación de entrada de cada fase, derivada de este plan: alcance, contratos, criterios de aceptación y estado. Se marca el progreso al cerrar issues. | Se crea al iniciar la fase (Opus o Sonnet). |
| `adr/NNNN-titulo.md` | Registros de decisiones de arquitectura numerados: contexto, decisión, alternativas descartadas, consecuencias. Inmutables; si cambia la decisión se crea uno nuevo que sustituye al anterior. | El modelo que toma la decisión, revisado por el desarrollador. |
| `handoff/AAAA-MM-DD-fase-N-tema.md` | Nota de traspaso al final de cada sesión de agente: qué se hizo, qué falta, decisiones tomadas, trampas encontradas, siguiente paso sugerido. Máximo una página. | El agente que termina la sesión. |
| `prompts/` | Plantillas de prompt por tipo de tarea y modelo (apartado 8.4). | El desarrollador. |

**Reglas.**

1. Una sola fuente de verdad por tema; los demás documentos se limitan a enlazarla.
2. El agente actualiza la documentación afectada **en el mismo PR** que el código. La plantilla de PR incluye la casilla "docs actualizadas".
3. Cada nota efímera lleva fecha y fase en el nombre del archivo.
4. Nada de secretos, tokens ni datos personales en ningún documento.
5. `CLAUDE.md` se revisa al cerrar cada fase para eliminar lo obsoleto y mantenerlo por debajo del límite de tamaño.
6. Las notas de handoff de más de dos fases de antigüedad se resumen en la especificación de la fase y se borran, para que los agentes no lean contexto caducado.
7. Las ideas que surgen durante el desarrollo se registran como issues de GitHub. Los comentarios TODO sueltos y los archivos de notas personales quedan prohibidos.

### 9.3 Limpieza para el producto final

Antes de la `v1.0.0` (y de forma ligera en cada release de fase) se ejecuta este checklist, que vive como plantilla de issue `release-checklist`:

**Documentación.**
- [ ] Crear la etiqueta `pre-limpieza-vX` para conservar el estado completo en el historial.
- [ ] Mover las notas de `docs/dev/handoff/` a la rama de archivo `archive/dev-notes` y eliminarlas de `main`.
- [ ] Revisar `docs/dev/fases/`: marcar como completadas, dejar solo lo que aporte contexto histórico útil o archivarlas.
- [ ] Conservar `docs/dev/adr/` (documentan el porqué de la arquitectura y dan imagen profesional).
- [ ] Depurar `CLAUDE.md` y los anidados: sin referencias a tareas pendientes ni a sesiones concretas.
- [ ] `README.md` profesional: descripción, capturas en claro y oscuro, enlace a la demo, instrucciones de instalación como PWA, funcionalidades, stack, cómo desarrollar, licencia y créditos (samples, librerías, inspiración en el método Musihacks sin uso de material propietario).
- [ ] `CHANGELOG.md` generado a partir de Conventional Commits y revisado a mano.
- [ ] `CONTRIBUTING.md` breve y guía de usuario en `docs/usuario/`.

**Código.**
- [ ] Cero `TODO`, `FIXME` o `HACK` sin issue asociado (los que queden, convertidos en issues y eliminados del código).
- [ ] Cero `console.log` de depuración (regla de ESLint que lo impide en `main`).
- [ ] Sin código muerto, exportaciones sin uso, dependencias sin uso ni assets huérfanos (herramientas tipo knip o depcheck).
- [ ] Sin archivos de prueba manual, grabaciones temporales ni configuraciones locales en el repo.
- [ ] Mensajes de error y textos de la UI revisados ortográficamente.

**Repositorio.**
- [ ] Historial limpio en `main` gracias al squash por PR.
- [ ] Versión semántica actualizada en `package.json` y en la pantalla de Ajustes.
- [ ] Release en GitHub con notas, etiqueta `vX.Y.Z` y enlace a la demo.
- [ ] Issues y milestones de la versión cerrados o movidos.
- [ ] Decidir visibilidad del repo (público o privado) y, si pasa a público, revisar que no haya contenido de terceros con derechos.

---

## 10. Estrategia de pruebas

| Nivel | Qué cubre | Herramienta | Cuándo |
|---|---|---|---|
| Unitarias del núcleo | Teoría (todas las raíces, calidades e inversiones), parser, transposición, validador, alineador, métricas | Vitest | Cada PR, cobertura del núcleo de 90 % o más |
| Componentes | Teclado, carril, paneles, conmutador de tema | Vitest + Testing Library | Cada PR |
| Detector de audio | Precisión, falsos aciertos y latencia frente a grabaciones etiquetadas | Vitest en Node con las grabaciones de `tests/fixtures/audio/` | Cada PR que toque `engines/listen` y cada noche |
| E2E | Flujos completos con MIDI simulado y micrófono simulado (archivo de audio inyectado como entrada) | Playwright con Chromium | PR a `main` |
| Manual en dispositivo | Instalación, latencia real, calibración en distintas salas, Bluetooth MIDI | Android real y escritorio | Cierre de cada fase |

**Conjunto de grabaciones propio.** Con un piano digital conectado por MIDI y el micrófono activo a la vez, la app graba audio y notas simultáneamente; el MIDI etiqueta el audio de forma automática. Así se construye un conjunto de pruebas del detector con el instrumento y la sala reales del usuario. Como complemento opcional se pueden usar conjuntos públicos de piano con audio y MIDI alineados (por ejemplo MAESTRO) respetando su licencia.

---

## 11. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Precisión insuficiente del micrófono con acordes polifónicos | Alta | Alto | Verificación de hipótesis, calibración por timbre, perfiles por sala, MIDI como alternativa exacta, spike técnico al inicio de F4. |
| Latencia de audio elevada en Android | Media | Alto | AudioWorklet, ventanas configurables, compensación medida en calibración, pruebas en dispositivo real desde F1. |
| Filtros de voz del micrófono que el navegador no permite desactivar | Media | Medio | Detección en la calibración y aviso; recomendación de micrófono externo o MIDI. |
| La banda por altavoz contamina la escucha | Alta | Medio | Recomendación de auriculares, atenuación en ventana de validación, cancelación por referencia, filtro de rango. |
| Safari sin Web MIDI | Segura | Bajo | Fuera de los objetivos principales; degradación documentada. |
| Navegador borra IndexedDB | Baja | Alto | `storage.persist()`, recordatorio periódico de exportar respaldo. |
| Crecimiento de alcance | Media | Medio | Fases cerradas, ideas nuevas a F8 o a issues sin milestone. |
| Deriva de la documentación de agentes (contexto caducado o contradictorio) | Media | Medio | Reglas del apartado 9.2, revisión de `CLAUDE.md` al cierre de fase, docs en el mismo PR. |
| Uso indebido de material del curso | Baja | Alto | Solo principios didácticos; contenido, textos y paleta propios. |

---

## 12. Definición de Hecho, métricas y glosario

### 12.1 Definición de Hecho (para cada PR)

- [ ] Cumple los criterios de aceptación del issue.
- [ ] Pruebas nuevas o actualizadas, todas en verde en el CI.
- [ ] Sin errores de lint ni de tipos.
- [ ] Funciona en tema claro y oscuro, en móvil y en escritorio.
- [ ] Accesible por teclado y sin depender solo del color.
- [ ] Documentación afectada actualizada en el mismo PR (incluidos `CLAUDE.md` y ADR si aplica).
- [ ] Etiquetas de fase, tipo y modelo asignadas.
- [ ] Nota de handoff creada si la sesión de agente termina con trabajo pendiente.

### 12.2 Métricas de éxito del producto

| Métrica | Objetivo |
|---|---|
| Precisión del detector (triadas, sala tranquila, perfil calibrado) | 90 % o más |
| Falsos aciertos del detector | Menos del 5 % |
| Latencia de retroalimentación por micrófono (p95, Android gama media) | Menos de 150 ms |
| Latencia de retroalimentación por MIDI | Menos de 30 ms |
| Lighthouse (todas las categorías) | 90 o más |
| Bundle inicial comprimido (sin samples) | Menos de 300 KB |
| Uso propio | Sesiones de práctica al menos 3 días por semana durante un mes |
| Aprendizaje | Tocar de principio a fin, en modo fluido y con precisión del 85 % o más, una canción subida por el usuario |

### 12.3 Glosario

| Término | Significado |
|---|---|
| ADR | Architecture Decision Record: documento breve que registra una decisión técnica y su porqué. |
| AudioWorklet | Mecanismo de Web Audio para procesar audio en un hilo dedicado con baja latencia. |
| Banda fantasma | Acompañamiento generado por la app (bajo, batería, pad) al que le falta el piano. |
| ChordPro | Formato de texto para canciones con acordes entre corchetes dentro de la letra. |
| Cromagrama | Vector de 12 valores con la energía de cada clase de nota (Do, Do#, Re...) sin importar la octava. |
| Grado | Posición de un acorde dentro de la tonalidad, escrito en números romanos (I, ii, V...). |
| Handoff | Nota de traspaso entre sesiones de agentes de IA. |
| Inversión | Disposición de un acorde en la que la nota más grave no es la raíz. |
| MIDI | Protocolo digital que envía qué teclas se pulsan, con qué fuerza y cuándo. |
| PWA | Progressive Web App: web instalable que funciona sin conexión. |
| Repetición espaciada | Técnica que programa los repasos justo cuando el recuerdo empieza a debilitarse. |
| Slash chord | Acorde con un bajo distinto de la raíz, por ejemplo C/E. |

---

### Fuentes consultadas

- [Musihacks: cursos de piano (temario de Básico, Melodías, Acompañamientos y Partituras)](https://www.musihacks.com/aprende-a-tocar-el-piano)
- [Musihacks: Armonía y Teoría Musical (temario y metodología)](https://www.musihacks.com/aprende-armonia)
- [Musihacks: Preguntas frecuentes (requisitos y recomendaciones de práctica)](https://www.musihacks.com/preguntas-frecuentes)
- [Musihacks: página principal](https://www.musihacks.com/)
