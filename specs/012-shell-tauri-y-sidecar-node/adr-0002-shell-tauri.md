# ADR-0002: Tauri 2 como shell, lógica TypeScript en sidecar Node

- **Fecha**: 2026-12-12 · **Estado**: propuesto (aceptado por el usuario como «opción 1»; pendiente de los spikes S1–S7)
- **Reemplaza** parcialmente: §2.1, §4.2, §4.6, §10.1, §10.9, §12 (ver `.specify/memory/supersede.md`)

## Contexto
El usuario descartó Electron. Requisitos: Windows 10 en adelante, distribuciones Linux conocidas, compatibilidad con Go y Rust. La lógica del producto (dominio, plugins, integridad, trazabilidad) está especificada y probada en TypeScript.

## Opciones consideradas
1. **Tauri 2 + sidecar Node (elegida).** Shell Rust mínimo; TS intacto; sidecars Go/Rust nativos con `externalBin`.
2. Tauri 2 con núcleo reescrito en Rust. Beneficios: un runtime menos, memoria predecible, borrado real de secretos. Costo: reescribir lo especificado sin beneficio medido. **Diferida**: se puede migrar por piezas (bóveda, hashing, traza) cuando la v1 funcione.
3. Wails v3 (Go). Estado de la versión no claro en las fuentes; WebKitGTK 6.0 por defecto en Linux; Rust quedaría solo como sidecar.

## Decisión
Opción 1. El shell no contiene lógica de negocio. Rust se limita a lo que Tauri exige y a la supervisión de procesos.

## Consecuencias
- (+) Se conserva el spec salvo lo que depende de Electron; el Node queda bajo nuestro control (banderas de OpenSSL, mismo Node para tests).
- (+) Los sidecars Go/Rust de la feature 011 encajan sin cambios de arquitectura.
- (−) Tres lenguajes y tres tipos de proceso; empaquetado de Node por plataforma.
- (−) Linux depende de WebKitGTK del sistema (versión y render variables).
- (−) Hay controles de Electron sin equivalente confirmado (PDF, almacén de claves, auto-update, *fuses*).

## Condición de revisión
Reabrir si S1 muestra que Angular no es viable en las distros mínimas aceptables, o si S2 muestra que empaquetar Node es inviable en alguna plataforma objetivo.
