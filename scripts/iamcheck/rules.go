package main

import (
	"fmt"
	"sort"
	"strings"

	"github.com/hashicorp/hcl/v2/hclsyntax"
)

// Valores de la política que exige documentation/ci-cd.md (015 FR-028, T037).
const (
	actionAssumeOIDC = "sts:assumerolewithwebidentity"
	oidcAudience     = "token.actions.githubusercontent.com:aud"
	oidcSubject      = "token.actions.githubusercontent.com:sub"
	stsAudience      = "sts.amazonaws.com"
	// El sub exacto: solo el environment production de este repositorio. StringEquals no expande comodines.
	productionSubject = "repo:${var.github_repository}:environment:production"
	ifNoneMatchKey    = "s3:if-none-match"
	effectAllow       = "Allow"
	effectDeny        = "Deny"
)

// roleActions es todo lo que puede hacer el rol de publicación (en minúsculas). Borrar no está, tampoco un comodín.
var roleActions = map[string]bool{
	"s3:listbucket": true, "s3:putobject": true, "s3:getobject": true,
	"kms:generatedatakey": true, "kms:decrypt": true, "cloudfront:createinvalidation": true,
}

// iamResources son los únicos recursos aws_iam_* permitidos: una adjunción de política gestionada o un usuario con
// claves quedaría fuera de lo que este control revisa.
var iamResources = map[string]bool{"aws_iam_role": true, "aws_iam_role_policy": true, "aws_iam_openid_connect_provider": true}

// roleAttrs son los atributos permitidos del rol: `managed_policy_arns` e `inline_policy` sumarían permisos sin revisar.
var roleAttrs = map[string]bool{"name": true, "assume_role_policy": true, "max_session_duration": true}

// checkDir analiza la configuración de dir y devuelve los incumplimientos ordenados por archivo y línea.
// Complejidad: O(b·log b + s + e); b = bloques de primer nivel, s = declaraciones, e = elementos de sus listas.
func checkDir(dir string) ([]finding, error) {
	c, err := loadConfig(dir)
	if err != nil {
		return nil, err
	}
	keys := make([]string, 0, len(c.resources))
	for k := range c.resources {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	protected := map[string]bool{}
	for _, k := range keys {
		c.checkResource(c.resources[k], protected)
	}
	for _, k := range keys {
		b := c.resources[k]
		if b.Labels[0] == "aws_s3_bucket" && !protected[b.Labels[1]] {
			c.add(b.DefRange(), "IAM-IMMUTABLE", "el bucket no tiene una política que niegue PutObject en releases/* sin If-None-Match")
		}
	}
	sort.SliceStable(c.findings, func(i, j int) bool {
		a, b := c.findings[i].pos, c.findings[j].pos
		if a.Filename != b.Filename {
			return a.Filename < b.Filename
		}
		return a.Start.Line < b.Start.Line
	})
	return c.findings, nil
}

// checkResource aplica la regla del tipo de recurso. protected recibe los buckets con la negación de escritura única.
func (c *config) checkResource(b *hclsyntax.Block, protected map[string]bool) {
	kind := b.Labels[0]
	if strings.HasPrefix(kind, "aws_iam_") && !iamResources[kind] {
		c.add(b.DefRange(), "IAM-RESOURCE", fmt.Sprintf("recurso %s fuera de la lista permitida", kind))
		return
	}
	switch kind {
	case "aws_iam_role":
		c.attrs(b, roleAttrs)
		c.checkTrust(c.policyOf(b, "assume_role_policy"))
	case "aws_iam_role_policy":
		c.checkRole(c.policyOf(b, "policy"))
	case "aws_s3_bucket_policy":
		if name, ok := c.bucketName(b); ok && c.checkBucket(c.policyOf(b, "policy"), name) {
			protected[name] = true
		}
	case "aws_kms_key_policy":
		c.checkGrants(c.policyOf(b, "policy"))
	default:
		for _, name := range []string{"policy", "assume_role_policy"} {
			if attr, ok := b.Body.Attributes[name]; ok {
				c.add(attr.SrcRange, "IAM-UNANALYZABLE", fmt.Sprintf("%q en %s no se analiza", name, kind))
			}
		}
	}
}

// policyOf lee la política que el atributo name toma de un aws_iam_policy_document; si es otra cosa, lo marca.
func (c *config) policyOf(b *hclsyntax.Block, name string) []statement {
	attr, ok := b.Body.Attributes[name]
	if !ok {
		c.add(b.DefRange(), "IAM-UNANALYZABLE", fmt.Sprintf("falta %q", name))
		return nil
	}
	doc := c.docRef(attr.Expr)
	if doc == nil {
		c.add(attr.SrcRange, "IAM-UNANALYZABLE", fmt.Sprintf("%q no es data.aws_iam_policy_document.<nombre>.json", name))
		return nil
	}
	return c.policy(doc)
}

// bucketName devuelve X de `bucket = aws_s3_bucket.X.id`; false y la marca si es otra cosa.
func (c *config) bucketName(b *hclsyntax.Block) (string, bool) {
	var s string
	if attr, ok := b.Body.Attributes["bucket"]; ok {
		s, _ = c.text(attr.Expr)
	}
	parts := strings.Split(strings.TrimSuffix(strings.TrimPrefix(s, "${"), "}"), ".")
	if len(parts) != 3 || parts[0] != "aws_s3_bucket" || parts[2] != "id" {
		c.add(b.DefRange(), "IAM-UNANALYZABLE", "bucket no es aws_s3_bucket.<nombre>.id")
		return "", false
	}
	return parts[1], true
}

// checkEffect marca un efecto que no sea Allow ni Deny y dice si la declaración concede permisos.
func (c *config) checkEffect(st statement) bool {
	if st.effect != effectAllow && st.effect != effectDeny {
		c.add(st.pos, "IAM-EFFECT", fmt.Sprintf("efecto %q no permitido", st.effect))
	}
	return st.effect != effectDeny
}

// checkRole exige que cada Allow del rol use solo acciones de roleActions y recursos propios sin comodines amplios.
// Una negación (Deny) solo quita permisos, así que no se limita.
func (c *config) checkRole(stmts []statement) {
	for _, st := range stmts {
		if !c.checkEffect(st) {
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
			if !ownResource(r) {
				c.add(st.pos, "IAM-WILDCARD", fmt.Sprintf("recurso %q: solo recursos de esta configuración, con * solo tras la última /", r))
			}
		}
	}
}

// ownResource dice si r es una sola referencia a un recurso de la configuración, al principio, con a lo sumo un `*`
// final tras una `/`. Una segunda interpolación (`${var.x}`) podría valer `*`, así que no entra.
func ownResource(r string) bool {
	if !strings.HasPrefix(r, "${aws_") || strings.Count(r, "${") != 1 {
		return false
	}
	star := strings.Index(r, "*")
	return star < 0 || (star == len(r)-1 && strings.HasSuffix(r, "/*"))
}
