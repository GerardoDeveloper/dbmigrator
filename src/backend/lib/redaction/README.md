# `lib/redaction`

Redacción de secretos por nombre de clave, a cualquier profundidad (001 T045 y T046, 015 FR-042). Módulo genérico:
recibe los términos sensibles, el texto de reemplazo y la profundidad máxima. Lo usa `src/backend/infrastructure/logging/`.

API: `createRedactor(rules)` e `isRedactedRecord(value)`. Pruebas: `tests/unit/lib/redaction/`.

<!-- Borrador mínimo para que exista el README del módulo; lo completa doc-writer (Art. XVII). -->
