# iamcheck

**Para quién**: quien cambie `infra/aws/` o las listas de este control.
**Qué supone**: leer archivos de Terraform (HCL) y saber qué es una política IAM. No hace falta una cuenta de AWS.

`iamcheck` hace análisis estático de las políticas IAM de `infra/aws/` (015 FR-028, T037). Lee los `.tf` con el parser oficial de HCL. No hace plan, no usa proveedores y no tiene credenciales.

## Qué controla

- **Rol de publicación**: solo las acciones de `roleActions` (sin borrado y sin comodines), y solo sobre ARN de recursos propios. Un `*` puede ir únicamente después de la última `/`.
- **Confianza del rol**: una sola acción (`sts:AssumeRoleWithWebIdentity`), un solo principal federado (el proveedor OIDC de GitHub propio), la audiencia de STS y el `sub` exacto `repo:${var.github_repository}:environment:production`.
- **Bucket de releases**: los Allow solo dejan leer con `s3:GetObject`, a principales de la lista. Tiene que haber una negación de escritura única (`s3:PutObject` sobre `releases/*`, sin `If-None-Match`) para todos. El bucket tiene una sola política.
- **Clave KMS**: los principales de cada Allow son la raíz de la cuenta propia, el rol declarado o un servicio de la lista limitado por `aws:SourceArn` o `aws:SourceAccount`. Los recursos son `*`. Todo principal que no sea la raíz de la cuenta solo puede usar una lista cerrada de acciones (ver `grants.go` y `rules.go`).
- **Forma de los recursos**: solo atributos y bloques de `resourceShapes` (`schema.go`), y `depends_on` en las formas cerradas (solo ordena la creación y no concede nada). Un recurso de IAM, S3, KMS o CloudFront que no esté en la lista falla. También fallan `dynamic`, `not_actions`, `source_policy_documents` y los aprovisionadores.
- **Entrada**: marca los `*.tf.json`, los bloques repetidos (como un `_override.tf`), los bloques de primer nivel fuera de la lista (`module`, `import`, `moved`) y los valores que no se pueden leer sin un plan. Nada que revisar no es un pase: sin bucket o sin rol de publicación, falla.

## Qué no controla

- Lo que hay dentro de CloudFront, WAF y la configuración de S3 (cifrado, versionado, bloqueo de acceso público). Esos tipos se aceptan sin revisar sus atributos. WAF no está en los prefijos que se revisan.
- Los bloques `provider`. Se aceptan sin mirar qué cuenta ni qué rol usan.
- Qué repositorio nombra `var.github_repository`. Cada entorno carga su valor (`terraform.tfvars` no se versiona), así que el control exige que la confianza use esa variable con el environment `production`, pero qué repositorio nombra lo comprueba una persona en la cuenta real.
- Los permisos de otros servicios. Un recurso que no toca IAM, S3, KMS ni CloudFront solo se mira por sus aprovisionadores.
- La cuenta real de AWS. La comprueba una persona (ver `documentation/ci-cd.md`). El emulador no evalúa IAM.

## Cómo correrlo

Desde la raíz, como lo hace `make verify` (que corre también `go test ./...` de este módulo):

```bash
make verify
```

Suelto, desde esta carpeta:

```bash
cd scripts/iamcheck && go run . ../../infra/aws
```

Cada incumplimiento sale en stderr con el formato `archivo:línea: CÓDIGO: motivo`, y al final el total. Si pasa, stdout dice que la política está dentro de lo permitido. Los códigos son `IAM-ACTION`, `IAM-WILDCARD`, `IAM-TRUST`, `IAM-TRUST-SUB`, `IAM-PRINCIPAL`, `IAM-IMMUTABLE`, `IAM-RESOURCE`, `IAM-UNSUPPORTED`, `IAM-UNANALYZABLE`, `IAM-DUPLICATE`, `IAM-BLOCK`, `IAM-SYNTAX`, `IAM-MISSING`, `IAM-SHAPE`, `IAM-EFFECT` e `IAM-CONDITION`.

## Códigos de salida

| Código | Significado |
|---|---|
| 0 | La configuración pasa. |
| 1 | Hay incumplimientos. Cada uno sale en stderr. |
| 2 | Uso incorrecto (no se pasa exactamente un directorio), el directorio no se puede leer o un `.tf` no parsea. |

## Cómo sumar un tipo de recurso o una acción

Las listas son datos. Cada alta va en el mismo cambio que su prueba:

1. **Tipo de recurso**: agregalo a `resourceShapes` en `schema.go`, con los atributos y bloques que permite. Usá `nil` solo si sus atributos no conceden permisos: así no se revisan, pero sí sus aprovisionadores. En una forma cerrada, `depends_on` va en `attrs` como los demás atributos. Para un `data`, usá `dataShapes`.
2. **Acción del rol**: agregala a `roleActions` en `rules.go`, en minúsculas. No agregues acciones de borrado: `documentation/ci-cd.md` exige que el rol no borre objetos.
3. **Servicio principal**: agregalo a `allowedServices` en `rules.go`. Además exige `aws:SourceArn` o `aws:SourceAccount`.
4. **Tipo que puede aparecer en un ARN**: las listas de `refs.go` (`roleResourceTypes`, `bucketTypes`, `distributionTypes`, `rolePrincipals` y `oidcTypes`).
5. **Prueba**: agregá en `allowlist_test.go` un caso legítimo que tiene que pasar, o una falla sembrada que tiene que fallar, sobre la política real. Después corré `make verify`.

La acción que acepta el bucket (`s3:GetObject`) está fija en `bucket.go`. Cambiarla es cambiar la regla, no una lista.
