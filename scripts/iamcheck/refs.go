package main

import (
	"fmt"
	"strings"

	"github.com/hashicorp/hcl/v2/hclsyntax"
)

// Tipos cuyos ARN acepta cada lugar de una política. Ningún otro atributo ni referencia entra: ni `var.`, ni un local
// que no se resuelva a un literal, ni el atributo de un recurso cualquiera (un parámetro de SSM podría valer `*`).
var (
	roleResourceTypes = set("aws_s3_bucket", "aws_kms_key", "aws_cloudfront_distribution")
	bucketTypes       = set("aws_s3_bucket")
	distributionTypes = set("aws_cloudfront_distribution")
	rolePrincipals    = set("aws_iam_role")
	oidcTypes         = set("aws_iam_openid_connect_provider")
)

// target es una referencia que un atributo tiene que ser: `<kind>.<nombre>.<field>` de un recurso declarado.
type target struct {
	attr, kind, field string
}

// Los literales que rodean la cuenta propia en un ARN de IAM: arn:aws:iam::<cuenta>:<resto>.
const (
	// iamArnPrefix es el inicio de un ARN de IAM, antes de la cuenta.
	iamArnPrefix = "arn:aws:iam::"
	// accountSep separa la cuenta del resto del ARN.
	accountSep = ":"
)

// arnOf dice si v es el ARN de un recurso declarado de uno de types (`T.N.arn` o `T.N[i].arn`), solo o seguido de un
// único tramo literal. Un segundo tramo que es otra referencia no entra: su valor no se conoce (`var.x` puede valer
// `*`) y dejaría el sufijo vacío como si no hubiera nada. Parámetros: v es el valor; types, los tipos de recurso
// aceptados en ese lugar. Retorno: el nombre del recurso, el sufijo y true; vacío y false si no es un ARN de esos tipos,
// si lo sigue una referencia o si el recurso no está declarado. Efectos: ninguno.
// Por qué: el sufijo sale aparte para que quien llama lo valide con suffixOK, y el recurso tiene que estar declarado
// para no confiar en un ARN inventado.
// Complejidad: O(1); la referencia tiene a lo sumo cuatro pasos y el recurso se busca una vez en el mapa.
func (c *config) arnOf(v value, types map[string]bool) (name, suffix string, ok bool) {
	if len(v.parts) == 0 || len(v.parts) > 2 || v.parts[0].ref == nil {
		return "", "", false
	}
	if len(v.parts) == 2 && v.parts[1].ref != nil {
		return "", "", false
	}
	s := v.parts[0].ref
	if len(s) == 4 && strings.HasPrefix(s[2], "[") {
		s = []string{s[0], s[1], s[3]}
	}
	if len(s) != 3 || s[2] != "arn" || !types[s[0]] || c.resources[s[0]+"."+s[1]] == nil {
		return "", "", false
	}
	if len(v.parts) == 2 {
		suffix = v.parts[1].lit
	}
	return s[1], suffix, true
}

// suffixOK dice si un sufijo de ARN de recurso es vacío o un camino `/...` sin comodines (`*` ni `?`) ni variables de
// política (`$`), salvo un `*` final tras la última `/`.
func suffixOK(s string) bool {
	if s == "" {
		return true
	}
	if !strings.HasPrefix(s, "/") || strings.Contains(s, "$") {
		return false
	}
	return !strings.ContainsAny(strings.TrimSuffix(s, "/*"), "*?")
}

// closedText dice si s no tiene comodines ni variables de política.
func closedText(s string) bool {
	return s != "" && !strings.ContainsAny(s, "*?$")
}

// accountRef dice si p es `data.aws_caller_identity.<nombre>.account_id` de un data declarado: la cuenta propia.
func (c *config) accountRef(p part) bool {
	s := p.ref
	return len(s) == 4 && s[0] == "data" && s[1] == "aws_caller_identity" && s[3] == "account_id" &&
		c.data["aws_caller_identity."+s[2]] != nil
}

// ownAccount dice si v es un ARN de IAM de la cuenta propia, `arn:aws:iam::${cuenta}:<resto>`, con un resto literal
// sin comodines; devuelve el resto. Una cuenta literal (ajena o no) no entra.
func (c *config) ownAccount(v value) (string, bool) {
	p := v.parts
	if len(p) != 3 || p[0].ref != nil || p[0].lit != iamArnPrefix || !c.accountRef(p[1]) || p[2].ref != nil {
		return "", false
	}
	rest, ok := strings.CutPrefix(p[2].lit, accountSep)
	return rest, ok && closedText(rest)
}

// all dice si hay al menos un valor y todos cumplen ok. Una lista vacía da false: sin valores no hay nada que probar.
// Complejidad: O(n); n = valores.
func all(items []value, ok func(value) bool) bool {
	for _, v := range items {
		if !ok(v) {
			return false
		}
	}
	return len(items) > 0
}

// plainRef devuelve los pasos del atributo name de b si es una sola referencia, sin alternativas; si es otra cosa, lo
// marca con el formato esperado (IAM-UNANALYZABLE). Retorno: los pasos de la referencia, o nil si no lo es. Efectos:
// agrega a c.findings cuando no lo es.
func (c *config) plainRef(b *hclsyntax.Block, name, want string) []string {
	v, ok := c.one(b.Body.Attributes, name)
	if ok && !v.alt && len(v.parts) == 1 && v.parts[0].ref != nil {
		return v.parts[0].ref
	}
	c.add(b.DefRange(), "IAM-UNANALYZABLE", fmt.Sprintf("%q no es %s", name, want))
	return nil
}

// refTo devuelve el nombre N si el atributo t.attr de b es `<t.kind>.N.<t.field>` de un recurso declarado; false y la
// marca si es otra cosa (un literal, un `$${...}` escapado, otro recurso).
func (c *config) refTo(b *hclsyntax.Block, t target) (string, bool) {
	want := t.kind + ".<nombre>." + t.field + " de un recurso declarado"
	s := c.plainRef(b, t.attr, want)
	if s == nil {
		return "", false
	}
	if len(s) != 3 || s[0] != t.kind || s[2] != t.field || c.resources[s[0]+"."+s[1]] == nil {
		c.add(b.DefRange(), "IAM-UNANALYZABLE", fmt.Sprintf("%q no es %s", t.attr, want))
		return "", false
	}
	return s[1], true
}

// policyOf lee la política que el atributo name de b toma de `data.aws_iam_policy_document.<nombre>.json`; si es otra
// cosa (un `jsonencode` en línea, por ejemplo), lo marca y no devuelve declaraciones.
func (c *config) policyOf(b *hclsyntax.Block, name string) []statement {
	const want = "data.aws_iam_policy_document.<nombre>.json"
	s := c.plainRef(b, name, want)
	if s == nil {
		return nil
	}
	if len(s) != 4 || s[0] != "data" || s[1] != "aws_iam_policy_document" || s[3] != "json" ||
		c.data["aws_iam_policy_document."+s[2]] == nil {
		c.add(b.DefRange(), "IAM-UNANALYZABLE", fmt.Sprintf("%q no es %s", name, want))
		return nil
	}
	return c.policy(c.data["aws_iam_policy_document."+s[2]])
}
