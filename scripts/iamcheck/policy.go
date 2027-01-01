package main

import (
	"fmt"
	"strings"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
)

// principal es un bloque `principals` de una declaración.
type principal struct {
	kind        string
	identifiers []string
}

// condition es un bloque `condition`. La variable se guarda en minúsculas: IAM compara las claves sin distinguir mayúsculas.
type condition struct {
	test     string
	variable string
	values   []string
}

// statement es una declaración ya leída. Las acciones van en minúsculas, por la misma razón que las claves de condición.
type statement struct {
	pos        hcl.Range
	sid        string
	effect     string
	actions    []string
	resources  []string
	principals []principal
	conditions []condition
}

// Listas de lo permitido en una política (L-020): `not_actions`, `not_resources`, `not_principals`, `dynamic`,
// `source_policy_documents` y `override_policy_documents` amplían o esconden permisos, así que no entran.
var (
	statementAttrs = map[string]bool{"sid": true, "effect": true, "actions": true, "resources": true}
	principalAttrs = map[string]bool{"type": true, "identifiers": true}
	conditionAttrs = map[string]bool{"test": true, "variable": true, "values": true}
)

// policy lee las declaraciones de un `data "aws_iam_policy_document"`. Lo que no puede leer sin evaluar lo marca y lo
// saltea; el llamador ya tiene la falla registrada, así que el resultado parcial nunca hace pasar el control.
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) policy(doc *hclsyntax.Block) []statement {
	for name, attr := range doc.Body.Attributes {
		c.add(attr.SrcRange, "IAM-UNSUPPORTED", fmt.Sprintf("atributo %q de la política no permitido", name))
	}
	var out []statement
	for _, b := range doc.Body.Blocks {
		if b.Type != "statement" {
			c.add(b.DefRange(), "IAM-UNSUPPORTED", fmt.Sprintf("bloque %q de la política no permitido", b.Type))
			continue
		}
		out = append(out, c.statement(b))
	}
	return out
}

// statement lee una declaración. El efecto ausente es "Allow", como en AWS.
func (c *config) statement(b *hclsyntax.Block) statement {
	attrs := c.attrs(b, statementAttrs)
	st := statement{pos: b.DefRange(), effect: "Allow"}
	st.sid = c.scalar(attrs, "sid")
	if e := c.scalar(attrs, "effect"); e != "" {
		st.effect = e
	}
	st.actions = lower(c.strings(attrs, "actions"))
	st.resources = c.strings(attrs, "resources")
	for _, inner := range b.Body.Blocks {
		switch inner.Type {
		case "principals":
			pa := c.attrs(inner, principalAttrs)
			st.principals = append(st.principals, principal{kind: c.scalar(pa, "type"), identifiers: c.strings(pa, "identifiers")})
		case "condition":
			ca := c.attrs(inner, conditionAttrs)
			st.conditions = append(st.conditions, condition{
				test: c.scalar(ca, "test"), variable: strings.ToLower(c.scalar(ca, "variable")), values: c.strings(ca, "values"),
			})
		default:
			c.add(inner.DefRange(), "IAM-UNSUPPORTED", fmt.Sprintf("bloque %q de la declaración no permitido", inner.Type))
		}
	}
	return st
}

// attrs devuelve los atributos del bloque y marca los que no están en la lista de lo permitido y los sub-bloques de un
// bloque hoja (principals y condition no llevan bloques).
func (c *config) attrs(b *hclsyntax.Block, allowed map[string]bool) hclsyntax.Attributes {
	for name, attr := range b.Body.Attributes {
		if !allowed[name] {
			c.add(attr.SrcRange, "IAM-UNSUPPORTED", fmt.Sprintf("atributo %q no permitido en %q", name, b.Type))
		}
	}
	if b.Type != "statement" {
		for _, inner := range b.Body.Blocks {
			c.add(inner.DefRange(), "IAM-UNSUPPORTED", fmt.Sprintf("bloque %q no permitido en %q", inner.Type, b.Type))
		}
	}
	return b.Body.Attributes
}

// scalar devuelve un atributo de texto; "" si falta. Si no se puede leer sin evaluar, lo marca.
func (c *config) scalar(attrs hclsyntax.Attributes, name string) string {
	attr, ok := attrs[name]
	if !ok {
		return ""
	}
	s, ok := c.text(attr.Expr)
	if !ok {
		c.add(attr.SrcRange, "IAM-UNANALYZABLE", fmt.Sprintf("%q no es un literal ni una referencia", name))
	}
	return s
}

// strings devuelve un atributo de lista literal; nil si falta. Si no es una lista literal, lo marca.
func (c *config) strings(attrs hclsyntax.Attributes, name string) []string {
	attr, ok := attrs[name]
	if !ok {
		return nil
	}
	items, ok := c.list(attr.Expr)
	if !ok {
		c.add(attr.SrcRange, "IAM-UNANALYZABLE", fmt.Sprintf("%q no es una lista literal", name))
	}
	return items
}

// lower pasa a minúsculas cada elemento, en el mismo arreglo. Complejidad: O(n); n = elementos.
func lower(items []string) []string {
	for i, s := range items {
		items[i] = strings.ToLower(s)
	}
	return items
}
