# ADR 0035: Repositorio público y licencia no comercial

- **Estado:** aceptada
- **Fecha:** 2026-12-13
- **Fase:** 7 (publicación)

## Contexto

La app ya está publicada (ADR 0034) y el autor quiere abrir el código. Pone dos condiciones: que nadie pueda vender el producto y que sí se pueda copiar, modificar y compartir. Además, quien entre en GitHub debe ver solo la versión actual, sin poder explorar versiones anteriores.

El repositorio, hasta ahora privado, tenía una licencia MIT que permite vender. Tiene historial completo, pull requests, issues y ramas de sesiones de trabajo anteriores.

## Decisión

- **Licencia:** [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). Permite usar, copiar, modificar, distribuir y crear obras derivadas para cualquier fin no comercial (personal, estudio, investigación, organizaciones sin ánimo de lucro, educación). Prohíbe el uso comercial, incluida la venta de copias o de versiones modificadas. El archivo `LICENSE` lleva la línea `Required Notice` con el titular. `package.json` declara `PolyForm-Noncommercial-1.0.0`.
- **Alcance:** cubre el código y la documentación. Los samples de audio mantienen su licencia (CC BY 3.0, ADR 0003 y 0021) y las dependencias la suya (todas MIT, Apache-2.0 o 0BSD en producción). Se auditó `package-lock.json`: lo único con copyleft (LGPL y MPL) son herramientas de desarrollo que no se distribuyen con la app.
- **Canciones:** el repositorio solo incluye tres piezas clásicas de dominio público (Pachelbel y Beethoven, fallecidos hace más de 70 años) con cifrados propios. El resto de canciones de ejemplo se retiró.
- **Historial:** el repositorio público nace con un único commit que contiene el estado actual. No se publica el repositorio privado ni se reescribe su historial: un `force-push` no basta, porque GitHub conserva los pull requests, los issues y los commits antiguos accesibles por su identificador. El repositorio privado anterior queda como archivo.

## Alternativas descartadas

- **MIT, Apache-2.0 o AGPL:** todas permiten vender el producto. La AGPL exige compartir el código de los servicios en red, pero no impide el uso comercial.
- **Creative Commons BY-NC-SA 4.0:** hace lo que se pide, pero Creative Commons desaconseja usarla para software porque no trata la distribución del código ni las patentes. Además, SA obligaría a quien modifique la app a usar la misma licencia, una restricción que el autor no pidió.
- **Licencia propia:** riesgo jurídico alto y los textos redactados sin abogado suelen tener huecos. PolyForm es un texto revisado por juristas y de uso extendido.
- **MIT con la Commons Clause:** añade una restricción a una licencia que no la contempla y su alcance ("vender") es ambiguo.
- **Cambiar la visibilidad del repositorio actual:** expondría todo el historial, los pull requests y las ramas de trabajo.

## Consecuencias

- PianoLab es **código visible** (source-available) y no cumple la definición de código abierto de la OSI, porque restringe el uso comercial. Los textos del proyecto no la llaman "open source".
- Quien quiera un uso comercial debe pedir permiso al titular.
- Las contribuciones se aceptan bajo la misma licencia (aviso en `CONTRIBUTING.md`).
- No se añaden dependencias ni assets con licencias incompatibles (GPL o copyleft fuerte en lo que se distribuye con la app) ni obras con derechos de autor.
- El flujo de entrega sigue en el repositorio público nuevo. El repositorio privado anterior conserva el historial y no recibe más cambios.
