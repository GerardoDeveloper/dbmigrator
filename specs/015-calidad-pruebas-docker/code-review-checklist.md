# Lista de revisión de código

> Para el agente `code-reviewer` y cualquier persona que revise. Al implementarse la feature 015 se copia a `docs/code-review-checklist.md`. Complementa el Anexo D del texto fuente (§25.4).

## 1. Diseño y simplicidad
- ¿Resuelve el problema con el diseño más simple que funciona? ¿Hay abstracciones, capas o patrones sin un problema concreto detrás?
- ¿Respeta la arquitectura hexagonal y la matriz de imports (§4.2)?
- ¿Cada clase o módulo tiene una sola responsabilidad (S)? ¿Se extiende sin modificar lo existente (O)? ¿Las implementaciones son intercambiables (L)? ¿Las interfaces son chicas (I)? ¿Depende de abstracciones, inyectadas por constructor (D)?

## 2. Clean Code
- Nombres en inglés que revelan intención; sin abreviaturas crípticas.
- Límites: funciones ≤ 40 líneas y ≤ 3 parámetros, complejidad ≤ 10, archivos ≤ 300 líneas, anidamiento ≤ 3.
- Sin código muerto, duplicado ni comentado; sin `TODO` en una tarea cerrada.

## 3. Comentarios y documentación
- Español de Argentina (`es-AR`, con voseo), simple y claro; explican el porqué, no repiten el código.
- Cada función documentada (contrato, errores, efectos, invariantes).
- Escrita por Haiku o Sonnet (declarado en el PR).

## 4. Errores
- Errores esperados como `Result`/valores; nada de `catch` vacío; mensajes útiles sin secretos.
- Condiciones excepcionales manejadas (OWASP Top 10:2025 A10).

## 5. Seguridad
- Entradas validadas en el borde (Zod/Protobuf); consultas parametrizadas; rutas normalizadas.
- Secretos nunca en logs, trazas ni errores; credenciales solo donde la arquitectura lo permite.
- Dependencias nuevas justificadas, con licencia permitida (NC-001.13) y sin vulnerabilidades conocidas.

## 6. Pruebas
- Informe de `test-breaker` sin fallos abiertos; categorías de FR-011 cubiertas.
- Pruebas deterministas; ninguna debilitada o borrada sin justificación.
- Pruebas de migración en `test-hardened`.

## 7. Rendimiento y memoria
- Memoria acotada respecto del volumen (Art. IV); sin cargar tablas completas en memoria.
