# ADR 0002: Persistencia local y caché del tema

- **Estado:** aceptada
- **Fecha:** 2026-10-21
- **Fase:** 0

## Contexto

Todos los datos (ajustes, canciones, sesiones, calibración) se guardan solo en el dispositivo. El tema debe aplicarse antes del primer pintado, pero IndexedDB es asíncrono.

## Decisión

- **IndexedDB vía Dexie** es la fuente de verdad. La base se llama `pianolab`; el esquema v1 solo contiene `settings` (registro único con `id: 'app'`). Cada fase añade sus tablas con una nueva versión de esquema.
- **localStorage** guarda únicamente una copia de la preferencia de tema (`pianolab:theme`) para que el script inline de `index.html` pinte el tema correcto sin parpadeo. Al arrancar, la app adopta lo que haya en IndexedDB y refresca la copia.
- Al iniciar se pide `navigator.storage.persist()`.
- El respaldo entre dispositivos será una exportación e importación de JSON (Fase 7).

## Consecuencias

- Las lecturas y escrituras de localStorage están protegidas con `try/catch`; si falla, la app sigue funcionando y solo puede haber un parpadeo de tema.
- Los identificadores de entidades futuras serán UUID en texto para poder fusionar importaciones sin colisiones.
