# Análisis de brechas del proyecto (2026-12-12)

> **Alcance**: este análisis cubre las features 001–012. Las brechas de las features 013–015 se siguen en sus propias `tasks.md` y no figuran acá.
>
> Revisión de lo que **falta** en el spec (features 001–012), no de lo que está mal escrito. Cada punto dice si se verificó que falta (búsqueda en todo el repositorio) y qué hacer. Nada de esto se construyó ni se probó.

## Estado

**N1 y N2 incorporadas al spec el 2026-12-12** (requisitos y tareas marcados «añadido: ANALISIS-DE-BRECHAS»). N3 no se aplicó (opcional).

**Estado de N0 al 2026-12-29** (fuente: `documentation/PROGRESS.md`, ADR-0005 a ADR-0015 y las casillas de cada `tasks.md`): las decisiones (0.1, 0.3, 0.4 en lo que decide, 0.5) están cerradas. Los spikes (0.2) se ejecutaron **solo en Linux x64 y en Docker**. Gerardo aceptó sus ADR para Linux x64 y decidió arrancar ahí con N0 abierto. **N0 sigue abierto, pero ya no impide empezar la Fase 1.** Cada pendiente frena solo lo que lo usa:

| Qué falta | Quién | Qué frena |
|---|---|---|
| Medir en Windows, ARM64, Debian y Fedora (scripts en cada `README.md` de `spikes/`) | Una persona | El cierre de 012 T001, T005, T008, T009 y T022, y de 001 T030 y T039, en esas plataformas. En Linux x64 no frena |
| Correr contra SQL Server 2008 R2 real | Una persona | 011 T001 y 005 T015 (Etapa 4) |
| Fijar el RPM de AWS Emulator por versión y *hash* (015 T021) | Una persona | `make test-aws` y los jobs de publicación |
| PC con Hyper-V y VM de SQL Server heredado (0.4, 015 T028) | Una persona | 005 T015 (Etapa 4) |

Una tarea no se marca hecha en una plataforma sin medirla ahí. Si S1 o 011 T001 fallan en una plataforma, cambian decisiones de fondo. Las compras y las claves siguen siendo de una persona y frenan solo la firma y la publicación.

La aceptación no decide el formato de Linux del updater (`deb`/`rpm` o AppImage), `Channel` en lugar de eventos globales, PAC y proxy autenticado, ni la revisión legal de `ojdbc`.

Además, `make verify` pasó en el CI de GitHub (contenedor `dev`) el 2026-12-29, en el commit `6f4122b`. Los controles de TS, Go, Java y Rust todavía no tienen manifiestos. En este entorno local no corrió entero (el build de `dev` no llega al proxy; PROGRESS, L-001) (ajustado 2026-12-29, revisión independiente).

| Brecha | Dónde quedó | Decisión pendiente |
|---|---|---|
| 1.1 Bloqueo de destino | 007 FR-014, T025; 004 FR-011, T019 | — |
| 1.2 Cambio de esquema a mitad de Run | 007 FR-015, T026 | — |
| 1.3 Certificados y claves | 012 T015 | Dueño y fecha |
| 1.4 Licencias | 001 FR-027, T053 | **NC-001.13** (licencia de la app y lista permitida) |
| 1.5 Metas de rendimiento | 007 FR-016, T027 | **NC-007.11** (metas legacy) y NC-007.9 (hardware) |
| 2.1 Ayuda y catálogo de errores | 010 FR-010, T014–T015 | — |
| 2.2 Runbook de corte | 009 FR-012, T020 | — |
| 2.3 Mapa de dependencias | 006 FR-010, T017; 004 FR-011, T020 | — |
| 2.4 Proxy y CA corporativos | 003 FR-014, T022; 012 FR-017, T016 | — |
| 2.5 Vectores dorados | 001 FR-028, T054; 011 T026 | — |

## Niveles

| Nivel | Significado |
|---|---|
| **N0 — Bloqueante** | Sin esto no conviene escribir código de la Fase 1 |
| **N1 — Crítico** | Sin esto no se puede usar con datos reales ni publicar |
| **N2 — Importante** | Hace falta para una v1 completa y mantenible; no bloquea empezar |
| **N3 — Opcional** | Valor agregado o v2; agregar solo si hay demanda |

## N0 — Bloqueante

| # | Brecha | Evidencia | Qué hacer |
|---|---|---|---|
| 0.1 | ✅ *Resuelta: 0 aclaraciones abiertas (2026-12-12; las últimas 30 con la opción recomendada)* **77 aclaraciones abiertas** (001: 12, 002: 11, 004: 10, 007: 10, 006: 6, 011: 6, 003: 5, 009: 5, 005: 4, 008: 4, 010: 4) | `README.md` → «Aclaraciones pendientes» | Ronda de aclaraciones en este orden: 001 → 004 (NC-004.1: puertos que faltan en `DialectPlugin`) → 007 → 002 → resto. Las de 001, 004 y 007 bloquean la arquitectura |
| 0.2 | 🟡 *Parcial (2026-12-13, PROGRESS «Spikes de la Etapa 0»): ejecutados en Linux x64 con ADR-0005 a ADR-0015 aceptados para esa plataforma (Gerardo, 2026-12-29); **pendiente de persona**: Windows, ARM64, Debian, Fedora y la VM de SQL Server 2008 R2. Casillas: 012 S1–S6 con nota «parcial», 011 T001 parcial, 011 T003(a) y T024 hechos.* **Spikes**: 012 S1–S4 (Tauri en las 5 distros y Windows, empaquetado de Node, procesos huérfanos, WebView) y 011 T001 (TLS 1.0 de SQL Server 2008 R2 desde el driver Go `go-mssqldb`, que es el de la matriz vigente, con el driver TS dentro del sidecar Node como comparación) | `tasks.md` de 012 y 011 | Medir lo que falta antes de cerrar la tarea que lo usa (en Linux x64 la Fase 1 ya puede empezar); si S1 o T001 fallan, cambian decisiones de fondo |
| 0.3 | ✅ *Resuelta (NC-011.6: mantenimiento por agentes de IA, con guía por lenguaje y gates de CI; una persona custodia claves y aprueba releases)* **Responsables de Rust y Go sin nombrar** | NC-011.6; riesgo R-6 de 012 | Nombrar responsable y suplente de cada lenguaje antes de S5 y T024 |
| 0.4 | 🟡 *Decidida (NC-005.3) pero **pendiente de persona**: el target `make test-legacy-sqlserver` existe (015 T002), falta el PC con Hyper-V y las VM (015 T028 parcial).* ✅ *Decidida (NC-005.3): runner Windows con Hyper-V y VM por scripts; la persona prepara su PC propio con Hyper-V, SQL Server Express y las ISOs de evaluación de Windows Server (sin costo, sin suscripción de Visual Studio)* **Infraestructura de pruebas para SQL Server 2008**: las imágenes oficiales de contenedor arrancan en 2017; 2008–2016 exigen máquinas virtuales Windows, con licencia y *runner* de CI propios | NC-005.3 abierta | Quién provee: una persona, con su PC propio. Licencias: ediciones Express (límites documentados en 005) y evaluación de Windows Server. Cómo entra al CI: runner `hyperv` solo en `nightly.yml`. Sin esto, la promesa principal (005) no se puede verificar |
| 0.5 | ✅ *Resuelta (NC-003.2: sí en v1, vía Go)* **Autenticación integrada de Windows** para SQL Server: en muchos entornos corporativos con 2008 es la única habilitada | NC-003.2 abierta (contradicción `kerberos` en la lista vs «no soportado en v1») | Decidir si entra en v1. Si entra, va en el sidecar Go (011 FR-015) |

## N1 — Crítico antes de usar con datos reales o publicar

| # | Brecha | Evidencia | Qué hacer |
|---|---|---|---|
| 1.1 | **Dos instancias contra el mismo destino**: la instancia única es por equipo; dos equipos (o dos usuarios) pueden lanzar un Run sobre la misma base destino | No hay bloqueo del lado del destino en ningún spec | Bloqueo en el destino por Run (*advisory lock* en PostgreSQL, `sp_getapplock` en SQL Server, `GET_LOCK` en MySQL, tabla de control como respaldo) verificado en el preflight de 007 |
| 1.2 | **Cambios de esquema en el origen durante el Run**: se revalida el plan al arrancar (`PLAN_CHANGED`) y se contemplan cambios de **datos** concurrentes, pero no un `ALTER TABLE` a mitad de Run | *(Corregido: §9.2 ya calcula una huella en el Preflight, pero no dice cuándo se vuelve a comparar)* 007 FR-012 y casos límite | Huella del esquema por tabla, revisada antes de cada tabla y al reanudar; si cambió, la tabla se detiene con error claro (nunca se migra con el plan viejo) |
| 1.3 | **Certificados y claves de publicación**: certificado de firma de código de Windows, clave GPG del repositorio Linux, clave del updater con respaldo | 012 FR-014 y FR-016 los exigen; nadie los obtiene | Tarea de adquisición con dueño y plazo (algunos certificados tardan semanas en emitirse) |
| 1.4 | **Avisos de licencias de terceros y licencia propia**: Node, *crates*, módulos Go, paquetes npm, tipografías del PDF y, si aplica, Oracle Instant Client | Hay SBOM (001, 011), pero no `THIRD-PARTY-NOTICES` ni licencia/EULA de la app | Generar los avisos desde el SBOM en cada build e incluirlos en el instalador; decidir la licencia de la app |
| 1.5 | **Metas de rendimiento incompletas** *(corregido: §9.8 ya fija ≥ 50 k filas/s y memoria para PG→PG; falta el hardware de referencia, NC-007.9)*: no hay metas para la ruta SQL Server 2008 → PostgreSQL, tablas anchas ni LOB | 007 NC-007.9; `estrategia-de-testing.md` | Medir esas rutas en el mismo hardware y fijar metas; sin ellas, el spike de bombeo (011 T024) no tiene contra qué compararse |

## N2 — Importante para una v1 completa

| # | Brecha | Evidencia | Qué hacer |
|---|---|---|---|
| 2.1 | **Documentación para el usuario**: guía de uso, solución de problemas, significado de cada error | No hay ayuda ni manual en ningún spec (010 solo prueba con usuarios) | Ayuda contextual por pantalla y una guía por código de error, en español |
| 2.2 | **Guía operativa de corte (*cutover*)**: congelar escrituras, validación final, cambiar las aplicaciones, cuándo y cómo volver atrás | 007 tiene rollback por estrategia y 009 una checklist, pero no un procedimiento de corte de punta a punta | Plantilla de *runbook* exportable desde el reporte, con los datos del Run |
| 2.3 | **Mapa de dependencias de objetos programáticos**: qué procedimiento lee o escribe qué tabla, cadenas de llamadas | 006 detecta y clasifica objetos; 007 ordena tablas; no hay grafo de procedimientos | Usar el catálogo de dependencias del motor (en SQL Server 2008: `sys.sql_expression_dependencies`) y mostrarlo en Revisión y en el reporte. Muy útil para bases legacy sin documentación |
| 2.4 | **Proxy y CA corporativos** para el updater y para conexiones con inspección TLS | No especificado | Respetar el proxy del sistema y el almacén de certificados del SO; probarlo en S6 |
| 2.5 | **Vectores dorados compartidos entre lenguajes** como artefacto versionado (codificación canónica, plan de conversión, protocolo) | Nuevo por la asignación de lenguajes (011 FR-013) | Carpeta única `tests/golden/` consumida por las suites de TS, Go y Java |

## N3 — Opcional (v2 o según demanda)

| # | Idea | Comentario |
|---|---|---|
| 3.1 | **CLI / ejecución sin interfaz** | Ya prevista para v2 (§1.4). Sería Node/TS reutilizando `application`; el shell no participa |
| 3.2 | **Sincronización incremental / CDC** para cortes con ventana mínima | Prevista para v2 (§1.4). Candidata natural al sidecar Go |
| 3.3 | **Anonimización o enmascarado** al copiar producción a pruebas | Encaja como operación del plan de conversión declarativo |
| 3.4 | **Traducción asistida de procedimientos** (T-SQL → PL/pgSQL) con nivel de confianza y revisión obligatoria | El spec no garantiza traducción automática (§1.4). Podría apoyarse en un modelo de IA local, sin enviar código fuera del equipo |
| 3.5 | Interfaz en inglés | La base de i18n existe (010) |
| 3.6 | macOS | Tauri lo soporta, pero suma firma, notarización y un tercer entorno de pruebas |

## Lo que NO conviene agregar

- Reescribir el núcleo en Rust o Go: la asignación por fortaleza ya lleva cada lenguaje a su lugar (`documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`).
- Un sidecar Rust de drivers sin un gate fallido que lo justifique.
- Transporte por *socket* o TCP entre procesos (decidido en NC-012.6).
- Volver a Electron como plan B: si Tauri falla en S1, el problema se acota a una distribución, no al shell.

## Contradicciones encontradas

Ninguna abierta.
