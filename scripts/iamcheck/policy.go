package main

import (
	"fmt"
	"strings"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
)

// principal es un bloque `principals` de una declaración.
type principal struct {
	kind string
	ids  []value
}

// condition es un bloque `condition`. La variable se guarda en minúsculas: IAM compara las claves sin distinguirlas.
type condition struct {
	test     string
	variable string
	values   []value
}

// statement es una declaración ya leída. Las acciones son literales en minúsculas, por la misma razón que las claves.
type statement struct {
	pos        hcl.Range
	effect     string
	actions    []string
	resources  []value
	principals []principal
	conditions []condition
}

// policyVersion es la única versión de lenguaje de política aceptada (la que el proveedor usa por omisión).
const policyVersion = "2012-10-17"

// Formas permitidas de una política (L-020): `not_actions`, `not_resources`, `not_principals`, `dynamic`,
// `source_policy_documents`, `override_policy_documents` y los metaargumentos amplían o esconden permisos.
var (
	documentShape  = shape{attrs: set("version"), blocks: set("statement")}
	statementShape = shape{attrs: set("sid", "effect", "actions", "resources"), blocks: set("principals", "condition")}
	principalShape = shape{attrs: set("type", "identifiers")}
	conditionShape = shape{attrs: set("test", "variable", "values")}
)

// policy lee las declaraciones de un `data "aws_iam_policy_document"`. Lo que no puede leer lo marca y lo saltea: la
// falla ya quedó registrada, así que el resultado parcial nunca hace pasar el control.
// Parámetros: doc es el bloque del data. Retorno: las declaraciones leídas, sin las que no se pudieron leer. Efectos:
// agrega incumplimientos a c.
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) policy(doc *hclsyntax.Block) []statement {
	c.checkShape(doc, documentShape)
	if attr, ok := doc.Body.Attributes["version"]; ok && c.word(doc.Body.Attributes, "version") != policyVersion {
		c.add(attr.SrcRange, "IAM-UNSUPPORTED", "version de la política distinta de "+policyVersion)
	}
	var out []statement
	for _, b := range doc.Body.Blocks {
		if b.Type == "statement" {
			out = append(out, c.statement(b))
		}
	}
	return out
}

// statement lee una declaración. El efecto ausente es "Allow", como en AWS. Dos condiciones con el mismo test y la
// misma variable se marcan: aws_iam_policy_document une sus valores con O y ampliaría el acceso.
// Parámetros: b es el bloque statement. Retorno: la declaración leída. Efectos: agrega a c.findings lo que no se puede leer.
// Complejidad: O(e + k); e = elementos de las listas, k = condiciones.
func (c *config) statement(b *hclsyntax.Block) statement {
	c.checkShape(b, statementShape)
	attrs := b.Body.Attributes
	st := statement{pos: b.DefRange(), effect: c.word(attrs, "effect"), resources: c.values(attrs, "resources")}
	c.word(attrs, "sid")
	if st.effect == "" {
		st.effect = effectAllow
	}
	st.actions = c.actions(attrs)
	seen := map[string]bool{}
	for _, inner := range b.Body.Blocks {
		switch inner.Type {
		case "principals":
			c.checkShape(inner, principalShape)
			pa := inner.Body.Attributes
			st.principals = append(st.principals, principal{kind: c.word(pa, "type"), ids: c.values(pa, "identifiers")})
		case "condition":
			cond := c.condition(inner)
			key := strings.ToLower(cond.test) + "\x00" + cond.variable
			if seen[key] {
				c.add(inner.DefRange(), "IAM-CONDITION", fmt.Sprintf("condición %s %s repetida: se uniría con O", cond.test, cond.variable))
			}
			seen[key] = true
			st.conditions = append(st.conditions, cond)
		}
	}
	return st
}

// condition lee un bloque `condition`: test, variable (en minúsculas) y values. Parámetros: b es el bloque. Retorno: la
// condición leída. Efectos: agrega a c.findings los atributos que no se pueden leer.
func (c *config) condition(b *hclsyntax.Block) condition {
	c.checkShape(b, conditionShape)
	attrs := b.Body.Attributes
	return condition{
		test: c.word(attrs, "test"), variable: strings.ToLower(c.word(attrs, "variable")), values: c.values(attrs, "values"),
	}
}

// actions lee las acciones: cada una tiene que ser un literal sin alternativas; las demás se marcan y se descartan.
// Complejidad: O(e); e = acciones.
func (c *config) actions(attrs hclsyntax.Attributes) []string {
	items := c.values(attrs, "actions")
	out := make([]string, 0, len(items))
	for _, v := range items {
		s, ok := v.text()
		if !ok || v.alt {
			c.add(attrs["actions"].SrcRange, "IAM-ACTION", fmt.Sprintf("acción %q no es un literal", v.String()))
			continue
		}
		out = append(out, strings.ToLower(s))
	}
	return out
}

// one lee un atributo de un solo valor, sin alternativas; false si falta. Si no se puede leer, lo marca.
func (c *config) one(attrs hclsyntax.Attributes, name string) (value, bool) {
	attr, ok := attrs[name]
	if !ok {
		return value{}, false
	}
	alts, ok := c.eval(attr.Expr, 0)
	if !ok || len(alts) != 1 {
		c.add(attr.SrcRange, "IAM-UNANALYZABLE", fmt.Sprintf("%q no es un valor único que se lea sin evaluar", name))
		return value{}, false
	}
	return alts[0], true
}

// word lee un atributo que tiene que ser un literal; "" si falta. Si es otra cosa, lo marca.
func (c *config) word(attrs hclsyntax.Attributes, name string) string {
	v, ok := c.one(attrs, name)
	if !ok {
		return ""
	}
	s, isText := v.text()
	if !isText {
		c.add(attrs[name].SrcRange, "IAM-UNANALYZABLE", fmt.Sprintf("%q tiene que ser un literal", name))
	}
	return s
}

// values lee un atributo de lista literal; nil si falta. Si no es una lista literal, lo marca.
func (c *config) values(attrs hclsyntax.Attributes, name string) []value {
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
