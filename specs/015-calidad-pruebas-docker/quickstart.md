# Quickstart: validar la feature 015

1. En un equipo con solo Docker y Git: `docker compose run --rm dev make verify` → todo en verde (SC-001).
2. Introducir a propósito un error de límite en una función (p. ej. `<` en vez de `<=`): la suite de mutación o el agente `test-breaker` lo detecta.
3. Correr una migración PostgreSQL → SQL Server en `test-hardened`: TLS obligatorio con CA privada, usuario sin privilegios de administrador, Toxiproxy cortando la conexión a mitad. La migración se recupera o falla con un error claro, nunca con datos corruptos.
4. Abrir `docs/onboarding.md`: un desarrollador junior entiende cómo arrancar sin ayuda.
5. Revisar un PR: la plantilla pide aprobación del revisor, CI verde y el modelo que escribió la documentación (Haiku o Sonnet).
