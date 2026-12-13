# ADR 0014: Modelo de la canción en Dexie

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 5 (#53)

## Contexto

El apartado 4.4 del plan dice que la canción guarda el texto original tal cual para poder reeditarlo, y el criterio de #49 pide que la versión transportada conserve ese texto reescrito con los acordes nuevos. Hay que decidir si la canción y sus versiones transportadas son un registro con variantes o registros independientes.

## Decisión

**Un registro por canción, sin variantes.** La tabla `songs` (Dexie versión 5, índices `id, title, artist, updatedAt`) guarda `StoredSong`: `id`, `title`, `artist`, `key`, `source` (el texto), `derivedFrom` (id de la canción original o `null`), `semitones` (cuánto se transportó) y fechas. Guardar una versión transportada crea un registro nuevo con el texto reescrito.

**Lo analizado no se guarda.** El `Song` con compases y acordes sale de `parseSong(source)` al abrirla: es una función pura y rápida, y así un cambio del parser mejora las canciones ya guardadas sin migrar datos.

**La búsqueda es en memoria.** La biblioteca carga los registros y filtra con `searchSongs` (título, artista y texto, sin acentos ni mayúsculas). Con cientos de canciones de unos pocos kilobytes no necesita un índice de texto y funciona sin conexión.

**Último abierto.** El id de la última canción abierta va en los ajustes (`lastSongId`), que no necesita versión de esquema porque `settings` es un único registro sin índices.

## Alternativas descartadas

- **Registro con variantes (`transposed: { 2: texto, -3: texto }`):** complica la edición (¿qué variante se edita?) y el borrado, y no aporta nada al usuario, que ve cada versión como otra canción.
- **Guardar también el `Song` analizado:** duplica datos y obliga a migrar cuando cambia el parser.
- **Índice multi-entrada de palabras en Dexie:** exige mantenerlo al editar y no encuentra subcadenas.

## Consecuencias

- Transportar sin guardar es una vista (estado de la sesión); guardar es copiar con el texto reescrito.
- Editar una canción guardada reescribe `source`, `title`, `artist` y `key` a partir del nuevo texto.
