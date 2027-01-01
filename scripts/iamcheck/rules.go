package main

import (
	"fmt"
	"sort"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
)

// Valores de la política que exige documentation/ci-cd.md (015 FR-028, T037).
const (
	// actionAssumeOIDC es la única acción que puede conceder la confianza del rol.
	actionAssumeOIDC = "sts:assumerolewithwebidentity"
	// oidcAudience es la clave de condición de la audiencia del token OIDC de GitHub.
	oidcAudience = "token.actions.githubusercontent.com:aud"
	// oidcSubject es la clave de condición del sub del token (repositorio y environment).
	oidcSubject = "token.actions.githubusercontent.com:sub"
	// stsAudience es el único valor de audiencia que STS acepta para esta federación.
	stsAudience = "sts.amazonaws.com"
	// oidcProviderPath es el recurso del proveedor de GitHub dentro de un ARN de IAM, sin la cuenta.
	oidcProviderPath = "oidc-provider/token.actions.githubusercontent.com"
	// ifNoneMatchKey es la clave de condición de la escritura única de S3 (cabecera If-None-Match).
	ifNoneMatchKey = "s3:if-none-match"
	// effectAllow es el efecto que concede permisos; IAM lo escribe con esta mayúscula.
	effectAllow = "Allow"
	// effectDeny es el efecto que quita permisos.
	effectDeny = "Deny"
)

// roleActions es todo lo que puede hacer el rol de publicación (en minúsculas). Borrar no está, tampoco un comodín.
var roleActions = set("s3:listbucket", "s3:putobject", "s3:getobject", "kms:generatedatakey", "kms:decrypt",
	"cloudfront:createinvalidation")

// allowedServices son los principales de servicio que una política de recurso puede nombrar. Cada uno además exige
// aws:SourceArn o aws:SourceAccount (ver checkPrincipal en grants.go).
var allowedServices = set("cloudfront.amazonaws.com")

// Referencias que tienen que ser los atributos que ligan la política a su bucket y a su rol.
var (
	bucketTarget = target{attr: "bucket", kind: "aws_s3_bucket", field: "id"}
	roleTarget   = target{attr: "role", kind: "aws_iam_role", field: "id"}
)

// scan es lo que junta el recorrido de los recursos: qué buckets tienen política, cuáles la negación de escritura única
// y si el rol de publicación tiene una política propia.
type scan struct {
	bucketPolicy map[string]bool
	protected    map[string]bool
	roleBound    bool
}

// checkDir analiza la configuración de dir y devuelve los incumplimientos ordenados por archivo y línea. Nada que
// revisar no es un pase: sin un bucket o sin el rol de publicación, falla.
//
// Parámetros: dir es la carpeta con la configuración de Terraform. Retorno: los incumplimientos, ordenados. Errores:
// error si loadConfig no puede leer la carpeta o un .tf no parsea. Efectos: solo lectura.
// Complejidad: O(b·log b + s + e); b = bloques de primer nivel, s = declaraciones, e = elementos de sus listas.
func checkDir(dir string) ([]finding, error) {
	c, err := loadConfig(dir)
	if err != nil {
		return nil, err
	}
	for _, k := range sortedKeys(c.data) {
		if s, ok := dataShapes[c.data[k].Labels[0]]; ok {
			c.checkShape(c.data[k], s)
		}
	}
	keys := sortedKeys(c.resources)
	sc := &scan{bucketPolicy: map[string]bool{}, protected: map[string]bool{}}
	for _, k := range keys {
		c.checkResource(c.resources[k], sc)
	}
	c.checkPresence(keys, sc)
	c.sortFindings()
	return c.findings, nil
}

// sortedKeys devuelve las claves de un índice de bloques en orden. Retorno: las claves ordenadas. Efectos: ninguno.
// Complejidad: O(b·log b); b = bloques.
func sortedKeys(index map[string]*hclsyntax.Block) []string {
	keys := make([]string, 0, len(index))
	for k := range index {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

// checkResource revisa la forma del recurso según su tipo y aplica la regla de los que llevan política. Un tipo que
// toca IAM, S3, KMS o CloudFront y no está en la lista se marca y no se revisa más. Efectos: agrega incumplimientos a c
// y actualiza sc.
func (c *config) checkResource(b *hclsyntax.Block, sc *scan) {
	kind := b.Labels[0]
	s, known := resourceShapes[kind]
	switch {
	case !known && restricted(kind):
		c.add(b.DefRange(), "IAM-RESOURCE", fmt.Sprintf("recurso %s fuera de la lista permitida", kind))
		return
	case s == nil:
		c.noProvisioners(b)
		return
	}
	c.checkShape(b, *s)
	switch kind {
	case "aws_iam_role":
		c.checkTrust(c.policyOf(b, "assume_role_policy"))
	case "aws_iam_role_policy":
		_, bound := c.refTo(b, roleTarget)
		sc.roleBound = sc.roleBound || bound
		c.checkRole(c.policyOf(b, "policy"))
	case "aws_s3_bucket_policy":
		c.checkBucketPolicy(b, sc)
	case "aws_kms_key_policy":
		c.checkGrants(c.policyOf(b, "policy"), func(v value) bool { s, ok := v.text(); return ok && s == "*" })
	}
}

// checkBucketPolicy revisa una política de bucket. Un bucket admite una sola: una segunda la pisa en AWS, así que se
// marca aunque las dos estén bien. Si el atributo bucket no es la referencia a un bucket declarado, se marca y no se sigue.
// Efectos: actualiza sc.bucketPolicy y sc.protected, y agrega incumplimientos a c.
func (c *config) checkBucketPolicy(b *hclsyntax.Block, sc *scan) {
	name, ok := c.refTo(b, bucketTarget)
	stmts := c.policyOf(b, "policy")
	if !ok {
		return
	}
	if sc.bucketPolicy[name] {
		c.add(b.DefRange(), "IAM-DUPLICATE", fmt.Sprintf("segunda política para el bucket %q: una pisa a la otra", name))
	}
	sc.bucketPolicy[name] = true
	if c.checkBucket(stmts, name) {
		sc.protected[name] = true
	}
}

// checkPresence exige que haya algo que revisar y que cada bucket tenga la negación de escritura única. Sin bucket o sin
// rol ligado, marca IAM-MISSING: nada que revisar no es un pase. Efectos: agrega IAM-IMMUTABLE e IAM-MISSING a c.
// Complejidad: O(b); b = recursos.
func (c *config) checkPresence(keys []string, sc *scan) {
	buckets := 0
	for _, k := range keys {
		b := c.resources[k]
		if b.Labels[0] != "aws_s3_bucket" {
			continue
		}
		buckets++
		if !sc.protected[b.Labels[1]] {
			c.add(b.DefRange(), "IAM-IMMUTABLE", "el bucket no tiene una política que niegue PutObject en releases/* sin If-None-Match")
		}
	}
	where := hcl.Range{Filename: c.dir}
	if buckets == 0 {
		c.add(where, "IAM-MISSING", "no hay ningún aws_s3_bucket que revisar")
	}
	if !sc.roleBound {
		c.add(where, "IAM-MISSING", "no hay rol de publicación: ningún aws_iam_role_policy ligado a un aws_iam_role declarado")
	}
}

// grants marca un efecto que no sea Allow ni Deny. Retorno: false solo si es Deny, porque una negación quita permisos y
// no hace falta limitarla. Cualquier otro efecto cuenta como concesión, además de marcarse, para que un efecto raro no
// se salte la revisión. Efectos: agrega IAM-EFFECT a c.findings.
func (c *config) grants(st statement) bool {
	if st.effect != effectAllow && st.effect != effectDeny {
		c.add(st.pos, "IAM-EFFECT", fmt.Sprintf("efecto %q no permitido", st.effect))
	}
	return st.effect != effectDeny
}

// checkRole exige que cada Allow del rol use solo acciones de roleActions sobre ARN de recursos propios, sin comodines
// salvo un `*` final tras la última `/`. Una negación (Deny) solo quita permisos, así que no se limita.
// Parámetros: stmts son las declaraciones de la política del rol. Efectos: agrega IAM-SHAPE, IAM-ACTION e IAM-WILDCARD a c.
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) checkRole(stmts []statement) {
	for _, st := range stmts {
		if !c.grants(st) {
			continue
		}
		if len(st.principals) > 0 || len(st.actions) == 0 || len(st.resources) == 0 {
			c.add(st.pos, "IAM-SHAPE", "una declaración del rol lleva acciones y recursos, y no lleva principals")
		}
		for _, a := range st.actions {
			if !roleActions[a] {
				c.add(st.pos, "IAM-ACTION", fmt.Sprintf("acción %q fuera de la lista permitida del rol", a))
			}
		}
		for _, r := range st.resources {
			if _, suffix, ok := c.arnOf(r, roleResourceTypes); !ok || !suffixOK(suffix) {
				c.add(st.pos, "IAM-WILDCARD", fmt.Sprintf("recurso %q: solo ARN de recursos propios, con * solo tras la última /", r))
			}
		}
	}
}
