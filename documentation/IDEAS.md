# Ideas fuera de alcance

> Para quién: cualquier agente o persona que se cruce con una mejora que no está en la especificación. Supone haber leído el Art. X de la constitución.

Este archivo es documentación viva. Acá van las ideas que **no** se implementan ahora. La regla es del Art. X: se implementa exactamente lo especificado; una idea no se programa «de paso». Se anota acá, y si Gerardo la quiere, entra por `/speckit-specify` (SDD).

Una idea se anota en una línea, sin borrar las anteriores. Si se descarta o se implementa, se marca, no se borra.

## Formato

```
- **I-NNN** · <fecha> · <quién la anota> · Idea: <qué> · Por qué: <qué problema resuelve> · Toca: <módulo o feature> · Estado: propuesta | aceptada (feature NNN) | descartada (motivo)
```

## Lista

- **I-001** · 2026-12-19 · agente, por pedido de Gerardo · Idea: CLI headless (correr migraciones desde scripts o CI con el mismo plan guardado) · Por qué: automatizar y correr en servidores sin entorno gráfico · Toca: feature 016 · Estado: aceptada (feature 016)
- **I-002** · 2026-12-19 · agente, por pedido de Gerardo · Idea: migración incremental (cortes con poca caída, migrando solo los cambios después de la carga inicial) · Por qué: reducir la caída en el corte sin tocar el origen · Toca: feature 017 · Estado: aceptada (feature 017)
- **I-003** · 2026-12-19 · agente, por pedido de Gerardo · Idea: programación de corridas dentro de una ventana de mantenimiento · Por qué: dejar la corrida armada sin estar presente · Toca: feature 016 · Estado: aceptada (feature 016)
- **I-004** · 2026-12-19 · agente, por pedido de Gerardo · Idea: plantillas de plan reutilizables, exportables e importables entre equipos · Por qué: no rearmar el mismo plan en cada equipo · Toca: feature 016 · Estado: aceptada (feature 016)
- **I-005** · 2026-12-19 · agente, por pedido de Gerardo · Idea: comparador de esquemas y datos sin migrar (diff entre origen y destino) · Por qué: saber qué difiere sin ejecutar una migración · Toca: feature 018 · Estado: aceptada (feature 018)
- **I-006** · 2026-12-19 · agente, por pedido de Gerardo · Idea: estimador de tiempo y volumen calculado en el preflight · Por qué: decidir con datos antes de arrancar · Toca: feature 018 · Estado: aceptada (feature 018)
- **I-007** · 2026-12-19 · agente · Idea: CDC por log en PostgreSQL (slot lógico) · Por qué: cortes con poca caída también en PostgreSQL; hoy 017 usa `watermark` porque consumir un slot exige avanzarlo en el origen y un slot abandonado retiene WAL y puede llenar el disco de producción (ver ADR-0021) · Toca: feature 017 · Estado: propuesta, pendiente de decisión de Gerardo
- **I-008** · 2026-12-19 · agente · Idea: imagen Docker oficial de la CLI para CI · Por qué: correr `dbmigrator-cli` en pipelines sin instalar nada · Toca: feature 016, `documentation/ci-cd.md` · Estado: propuesta
- **I-009** · 2026-12-19 · agente · Idea: catálogo visual de `shared-ui/` con Storybook · Por qué: ver y probar cada átomo, molécula y organismo por separado; hoy lo cubren las pruebas aisladas de 015 FR-041 sin sumar una dependencia · Toca: features 010 y 015 · Estado: propuesta
- **I-010** · 2026-12-19 · agente, por pedido de Gerardo · Idea: transformaciones en el mapeo a un destino existente (unir o partir columnas, expresiones, tablas de origen que van a una sola tabla de destino) · Por qué: cuando el destino reorganizó los datos y el emparejamiento 1:1 no alcanza · Toca: feature 019 (ADR-0024), 006, 008 · Estado: propuesta
- **I-011** · 2026-12-31 · agente · Idea: un aviso cuando una página usa `dbm-tabs` con `dbmTabShortcuts` y olvida `[keyShortcuts]="TAB_KEY_SHORTCUTS"` · Por qué: el lector de pantalla no anunciaría `Ctrl+1`…`Ctrl+9` y hoy nada lo controla · Toca: 010 T019 y las pantallas de 002, 003 y 006 · Estado: propuesta
- **I-012** · 2026-12-31 · agente · Idea: un subconjunto de la fuente Material Symbols con solo los íconos usados · Por qué: el archivo pesa 495 kB y se carga desde el disco al dibujar el primer ícono; conviene decidirlo cuando se conozca la lista de íconos · Toca: 010 T001 · Estado: propuesta
