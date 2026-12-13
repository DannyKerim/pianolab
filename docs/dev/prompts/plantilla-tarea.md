# Plantilla de prompt por tarea

Rellena los campos entre `< >` y pégala como primer mensaje de la sesión del agente. El modelo recomendado para cada fase está en el apartado 7 del plan y en la etiqueta `modelo:*` del issue.

```text
Contexto: Lee CLAUDE.md, el apartado del plan que afecte a la tarea y, si existe, el último handoff en docs/dev/handoff/.
Tarea: <una frase con el resultado esperado>
Issue: <enlace al issue de GitHub>
Archivos relevantes: <rutas>
Restricciones: <no tocar X, respetar contrato Y, sin nuevas dependencias sin justificar>
Criterios de aceptación: <lista verificable>
Al terminar: lint, check, test, build, budget y test:e2e en verde en local (no hay CI ni GitHub Actions);
docs actualizadas en el mismo PR;
nota de handoff en docs/dev/handoff/ si queda trabajo pendiente.
```

## Variantes por modelo

- **Opus 5.5 (diseño):** añade "Antes de implementar, redacta un ADR en `docs/dev/adr/` con el diseño, las alternativas y los compromisos, y espera mi revisión."
- **Sonnet 5.5 (implementación):** añade "Sigue el ADR `<NNNN>` y los contratos de la especificación de la fase."
- **Haiku 5.5 (tareas acotadas):** da el formato exacto esperado con un ejemplo ya existente en el código y limita la tarea a los archivos indicados.
