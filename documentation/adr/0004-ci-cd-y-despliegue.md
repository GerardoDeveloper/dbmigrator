# ADR-0004: CI/CD en GitHub Actions y distribución en AWS S3 + CloudFront

**Estado**: Aceptado (2026-12-13) · **Decisor**: el usuario pidió CI/CD con despliegue automático a una nube elegida y todas las buenas prácticas; la nube la eligió el agente y se puede cambiar.

## Contexto
DBMigrator es una aplicación de escritorio: «desplegar» significa publicar instaladores firmados y el manifiesto del updater de Tauri en un lugar público, rápido y confiable. No hay servidor de aplicación que mantener.

## Opciones
1. **AWS S3 + CloudFront** con rol por OIDC.
2. Azure Blob Storage + Front Door con federación de identidad.
3. Google Cloud Storage + Cloud CDN con Workload Identity Federation.
4. Solo GitHub Releases.

## Decisión
Opción 1. Es la más madura con OIDC de GitHub (`aws-actions/configure-aws-credentials`), tiene puntos de presencia en Sudamérica (São Paulo y Buenos Aires) y permite separar artefactos inmutables (caché larga) del manifiesto del updater (sin caché). GitHub Releases se publica además, como copia.

## Consecuencias
- Sin claves de nube guardadas en GitHub: el rol solo lo puede asumir el environment `production` de este repositorio.
- La infraestructura está en `infra/aws/` (Terraform); cambiar de nube implica reescribir esa carpeta y `scripts/ci/publish-aws.sh`, no los workflows de build.
- El costo es por transferencia: conviene revisarlo cuando haya usuarios.
