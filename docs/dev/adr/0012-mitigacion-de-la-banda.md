# ADR 0012: Mitigación del sonido de la app por altavoz

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 4 (#40)

## Contexto

Sin auriculares, el micrófono oye lo que la app hace sonar: hoy el metrónomo (clics de Do6 y Sol5, que caen en el cromagrama como un Do y un Sol) y las pistas del piano; desde la Fase 5, la banda fantasma, que toca justo el acorde que se pide. Si el usuario toca un acorde equivocado mientras la banda toca el correcto, el detector puede dar el acierto. El criterio de #40 pide que los falsos aciertos sigan por debajo del 5 % con la banda sonando por altavoz.

## Medidas

`bandBench` (`tests/helpers/listen-bench.ts`) simula un compás de entrada con clics y un acorde de la banda, y después la banda y el usuario a la vez, con un altavoz pequeño (paso alto a 250 Hz) y reverberación. 150 pruebas por fila, banda a −4,4 dB del piano del usuario (volumen normal) o a −14,4 dB (atenuada 10 dB):

| Banda     | Resta por referencia | Modo estricto | Falsos aciertos | Aciertos con la banda tocando lo mismo |
| --------- | -------------------- | ------------- | --------------- | -------------------------------------- |
| Sin banda | -                    | no            | 4,7 %           | 100 %                                  |
| Normal    | no                   | no            | 25,3 %          | 84,7 %                                 |
| Normal    | sí                   | no            | 11,3 %          | 76,7 %                                 |
| Normal    | sí                   | sí            | 6,7 %           | 69,3 %                                 |
| Atenuada  | no                   | no            | 8,7 %           | 85,3 %                                 |
| Atenuada  | sí                   | sí            | 2,0 %           | 84,7 %                                 |

## Decisión

Tres medidas a la vez, solo con el micrófono escuchando y el ajuste "Uso auriculares" apagado:

- **Atenuación en la ventana de validación.** `AudioOut.duck(on)` baja 12 dB el bus del piano (y de la banda de la Fase 5) en los primeros 600 ms de cada acorde de la progresión, que es cuando se espera el ataque. El metrónomo no se atenúa: el usuario lo necesita para ir a tempo.
- **Resta por referencia.** `ReferenceTap` envuelve el audio de salida y avisa de cada nota que manda al altavoz; el micrófono las pasa al Worker en el reloj de la captura, retrasadas con la latencia medida en la calibración (40 ms sin calibrar). `ReferenceCanceller` resta del espectro por semitonos la energía prevista de cada nota con seis armónicos, su caída y una ganancia del altavoz al micrófono que se mide sola en la primera ventana de cada nota (por registros de una octava, con la mediana de las últimas nueve medidas). Los clics del compás de entrada fijan esa ganancia antes de que el usuario toque.
- **Modo estricto mientras suena la app.** En las ventanas con referencia activa, el umbral sube 0,03 y los márgenes se multiplican por 3 (rival) y por 1,5 (acorde incompleto).

## Alternativas descartadas

- **Cancelación de eco en el dominio del tiempo** (filtro adaptativo con la señal de salida): exige llevar la salida de Tone.js al contexto de captura y un filtro largo en el Worker; el navegador ya ofrece `echoCancellation`, pero está pensado para voz y deforma la música (apartado 5.2).
- **Ignorar los semitonos que suenan por el altavoz:** si la banda toca el acorde pedido, borra justo las notas que el usuario debe tocar.
- **Aprender el espectro completo de cada acorde de la banda:** la banda y el usuario atacan a la vez y la medida se contamina con el piano del usuario.

## Consecuencias

- Con auriculares no se resta nada ni se atenúa.
- Con la banda tocando lo mismo que el usuario, el detector acierta menos (85 % atenuada frente a 97 % sin banda): la app recomienda auriculares en el asistente y en el ajuste.
- La banda de la Fase 5 debe sonar por el bus que atenúa `duck` y pasar por `ReferenceTap`, o avisar de sus notas con `subscribePlayed`.
