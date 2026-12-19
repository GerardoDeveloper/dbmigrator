# [TIPO DE CHECKLIST] Checklist: [NOMBRE DE LA FEATURE]

**Propósito**: [Descripción breve de lo que cubre este checklist]
**Creado**: [FECHA]
**Feature**: [Enlace a spec.md o a la documentación relevante]

**Nota**: este checklist personalizado lo genera el comando `/speckit-checklist` a partir del contexto y los requisitos de la feature.
**Responsabilidad de la revisión**: este checklist es un artefacto de revisión de la calidad de los requisitos y es de quien revisa. Marcá un ítem con `[x]` solo cuando quien revisa determina que se cumple el criterio de calidad del requisito.
**Semántica del marcador**: `[x]` significa que el criterio fue revisado y que se cumple en cuanto a la calidad de los requisitos. No significa que el trabajo de implementación esté terminado.

<!--
  ============================================================================
  IMPORTANTE: los ítems del checklist de abajo son ÍTEMS DE EJEMPLO, solo para ilustrar.

  El comando /speckit-checklist DEBE reemplazarlos por ítems reales según:
  - El pedido concreto de checklist de la persona usuaria
  - Los requisitos de la feature en spec.md
  - El contexto técnico de plan.md
  - Los detalles de implementación de tasks.md

  NO dejes estos ítems de ejemplo en el checklist generado.
  ============================================================================
-->

## [Categoría 1]

- [ ] CHK001 Primer ítem del checklist, con una acción clara
- [ ] CHK002 Segundo ítem del checklist
- [ ] CHK003 Tercer ítem del checklist

## [Categoría 2]

- [ ] CHK004 Otro ítem de la categoría
- [ ] CHK005 Ítem con criterios específicos
- [ ] CHK006 Último ítem de esta categoría

## Notas

- Marcá los ítems con `[x]` solo después de que la revisión confirme que se cumple el criterio de calidad del requisito
- Dejá los ítems sin marcar cuando todavía necesiten aclaración, corrección o evaluación de quien revisa
- `/speckit-implement` lee el estado de las casillas del checklist como una puerta y no debe modificar los marcadores
- `checklists/requirements.md` tiene su propio ciclo de vida integrado, que mantienen `/speckit-specify` y `/speckit-clarify`
- Agregá comentarios o hallazgos en línea
- Enlazá los recursos o la documentación relevantes
- Los ítems se numeran en secuencia para referenciarlos fácil
