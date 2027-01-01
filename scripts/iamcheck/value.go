package main

import (
	"math/big"
	"strconv"
	"strings"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
	"github.com/zclconf/go-cty/cty"
)

// Topes de la lectura sin evaluar: con más alternativas o más niveles de locales, el valor no se analiza y se marca.
const (
	// maxAlternatives es el tope de valores que puede armar una expresión; pasado ese número, el valor se marca.
	maxAlternatives = 16
	// maxLocalDepth es cuántos niveles de locales seguidos se siguen antes de marcar el valor.
	maxLocalDepth = 8
	// maxValueSize es el tope de bytes de un valor (literales y pasos de referencias); pasado ese tamaño, el valor se
	// marca. Acota el costo de cada join aunque los locales se repitan unos a otros.
	maxValueSize = 4096
)

// part es un tramo de un valor: un literal (ref nil) o una referencia (ref con sus pasos: raíz, atributos e índices
// como "[0]"), nunca los dos. Así un `$${aws_x.y.arn}` escapado queda literal y nunca se confunde con la referencia.
type part struct {
	lit string
	ref []string
}

// value es un valor de Terraform leído sin evaluar: una secuencia de tramos con los literales contiguos ya fusionados,
// así dos valores iguales tienen los mismos tramos. alt dice que es una de varias alternativas (una rama de un
// condicional): vale para una regla que exige que todas pasen, nunca para una que busca un valor exacto.
type value struct {
	parts []part
	alt   bool
}

// literal arma un valor con un único tramo literal. Parámetros: s es el texto tal como está en el .tf.
// Retorno: el valor; si s es vacío, un valor sin tramos, que join trata como nada.
func literal(s string) value {
	if s == "" {
		return value{}
	}
	return value{parts: []part{{lit: s}}}
}

// reference arma un valor que es solo una referencia con esos pasos, por ejemplo reference("var", "region").
// Parámetros: steps son la raíz y los atributos o índices de la referencia, como los lee HCL.
func reference(steps ...string) value {
	return value{parts: []part{{ref: steps}}}
}

// join concatena a y b y fusiona los literales que quedan juntos. Retorno: un valor nuevo; alt queda prendido si lo era
// cualquiera de los dos. No modifica a ni b.
// Complejidad: O(|a| + |b|); tramos de cada valor.
func join(a, b value) value {
	out := value{parts: make([]part, 0, len(a.parts)+len(b.parts)), alt: a.alt || b.alt}
	out.parts = append(out.parts, a.parts...)
	for _, p := range b.parts {
		if n := len(out.parts); p.ref == nil && n > 0 && out.parts[n-1].ref == nil {
			out.parts[n-1].lit += p.lit
			continue
		}
		out.parts = append(out.parts, p)
	}
	return out
}

// text devuelve el texto de un valor solo literal. Retorno: el texto y true; "" y false si tiene alguna referencia.
// Un valor vacío es literal: devuelve "" y true. Efectos: ninguno.
func (v value) text() (string, bool) {
	switch {
	case len(v.parts) == 0:
		return "", true
	case len(v.parts) == 1 && v.parts[0].ref == nil:
		return v.parts[0].lit, true
	}
	return "", false
}

// same dice si v y w son el mismo valor tramo por tramo (un literal nunca es igual a una referencia). No mira alt:
// quien lo llama decide si una alternativa cuenta.
// Complejidad: O(t); t = tramos.
func (v value) same(w value) bool {
	if len(v.parts) != len(w.parts) {
		return false
	}
	for i, p := range v.parts {
		q := w.parts[i]
		if (p.ref == nil) != (q.ref == nil) || p.lit != q.lit || strings.Join(p.ref, ".") != strings.Join(q.ref, ".") {
			return false
		}
	}
	return true
}

// String muestra el valor para un mensaje: los literales tal cual y cada referencia como ${...}. Retorno: el texto.
// Efectos: ninguno. No es un formato para volver a leer: sirve solo para mensajes.
func (v value) String() string {
	var sb strings.Builder
	for _, p := range v.parts {
		if p.ref != nil {
			sb.WriteString("${" + strings.Join(p.ref, ".") + "}")
		} else {
			sb.WriteString(p.lit)
		}
	}
	return sb.String()
}

// size es el tamaño de v en bytes: sus literales más los pasos de sus referencias. No cuenta los `${`, `}` ni los
// puntos que agrega String: el tope maxValueSize mide el contenido. Por qué: concat lo compara con maxValueSize antes
// de armar cada combinación, así el costo queda acotado. Parámetros: v es el valor a medir. Retorno: la cantidad de
// bytes. Efectos: ninguno.
// Complejidad: O(t); t = tramos y pasos de v.
func (v value) size() int {
	n := 0
	for _, p := range v.parts {
		n += len(p.lit)
		for _, s := range p.ref {
			n += len(s)
		}
	}
	return n
}

// eval lee e sin evaluarla y devuelve sus alternativas. Acepta literales de texto, plantillas, referencias (los locales
// se reemplazan por su valor, leído una sola vez por local; ver local) y condicionales (cada rama es una alternativa, sin mirar la condición); cualquier otra
// cosa (función, `for`, splat) da false, porque su valor no se conoce sin un plan y el control no adivina.
// Parámetros: e es la expresión sin evaluar; depth cuenta los niveles de locales ya seguidos.
// Retorno: las alternativas y true; nil y false si la expresión es de un tipo que no se lee sin un plan o si un valor
// pasa maxValueSize. Efectos: guarda en c.localMemo el valor de cada local que lee por primera vez.
// Complejidad: O(x·A²·S) más, una sola vez por local y config, el costo de leer ese local; x = nodos de la expresión,
// A ≤ maxAlternatives, S ≤ maxValueSize. Con A y S constantes, lineal en los nodos de la expresión y de los locales.
func (c *config) eval(e hclsyntax.Expression, depth int) ([]value, bool) {
	switch x := e.(type) {
	case *hclsyntax.LiteralValueExpr:
		if x.Val.Type() == cty.String && x.Val.IsKnown() && !x.Val.IsNull() && len(x.Val.AsString()) <= maxValueSize {
			return []value{literal(x.Val.AsString())}, true
		}
	case *hclsyntax.TemplateWrapExpr:
		return c.eval(x.Wrapped, depth)
	case *hclsyntax.TemplateExpr:
		return c.concat(x.Parts, depth)
	case *hclsyntax.ScopeTraversalExpr:
		return c.traversal(x.Traversal, depth)
	case *hclsyntax.ConditionalExpr:
		return c.either(x, depth)
	}
	return nil, false
}

// concat lee los tramos de una plantilla: el producto de las alternativas de cada tramo, con tope.
// Parámetros: parts son los tramos de la plantilla; depth, los niveles de locales ya seguidos.
// Retorno: todas las combinaciones, o false si un tramo no se lee, si el producto pasa maxAlternatives o si una
// combinación pasa maxValueSize (así ni el número ni el tamaño de los valores crecen sin límite). Efectos: ninguno.
// Complejidad: O(p·A²·S) sin contar la lectura de cada tramo; p = tramos, A ≤ maxAlternatives, S ≤ maxValueSize.
func (c *config) concat(parts []hclsyntax.Expression, depth int) ([]value, bool) {
	acc := []value{{}}
	for _, e := range parts {
		alts, ok := c.eval(e, depth)
		if !ok || len(acc)*len(alts) > maxAlternatives {
			return nil, false
		}
		next := make([]value, 0, len(acc)*len(alts))
		for _, a := range acc {
			for _, b := range alts {
				if a.size()+b.size() > maxValueSize {
					return nil, false
				}
				next = append(next, join(a, b))
			}
		}
		acc = next
	}
	return acc, true
}

// either lee un condicional: las dos ramas, marcadas como alternativas. No mira la condición: cualquiera de las dos
// puede ser la que se use. Retorno: las alternativas de las dos ramas, o false si una no se lee o si juntas pasan
// maxAlternatives.
func (c *config) either(x *hclsyntax.ConditionalExpr, depth int) ([]value, bool) {
	t, okT := c.eval(x.TrueResult, depth)
	f, okF := c.eval(x.FalseResult, depth)
	if !okT || !okF || len(t)+len(f) > maxAlternatives {
		return nil, false
	}
	out := append(append(make([]value, 0, len(t)+len(f)), t...), f...)
	for i := range out {
		out[i].alt = true
	}
	return out, true
}

// traversal lee una referencia. `local.<nombre>` se reemplaza por el valor memorizado del local, hasta maxLocalDepth
// niveles contando los que el local sigue por dentro (un ciclo o un local desconocido no se analiza); el resto queda
// como referencia con sus pasos. Un `local.<nombre>.<algo>` (más de un paso después de local) no se analiza.
// Parámetros: t es la referencia sin evaluar; depth, los niveles de locales ya seguidos.
// Retorno: la referencia como valor, o las alternativas del local (compartidas: quien llama no las modifica); false si
// el local no existe o no se lee, si hay un ciclo, si se pasa maxLocalDepth o si la referencia tiene un splat o un
// índice que no es literal. Efectos: los de local.
// Complejidad: O(p) para leer los pasos, más la lectura del local la primera vez; p = pasos de t.
func (c *config) traversal(t hcl.Traversal, depth int) ([]value, bool) {
	s, ok := steps(t)
	if !ok {
		return nil, false
	}
	if s[0] != "local" {
		return []value{reference(s...)}, true
	}
	if len(s) != 2 {
		return nil, false
	}
	m := c.local(s[1])
	if !m.ok || depth+m.height > maxLocalDepth {
		return nil, false
	}
	return m.vals, true
}

// steps pasa una referencia a sus pasos; false si lleva un splat o un índice que no es un literal.
// Retorno: los pasos como texto y true; false también si la referencia no tiene pasos. Efectos: ninguno.
// Complejidad: O(p); p = pasos.
func steps(t hcl.Traversal) ([]string, bool) {
	out := make([]string, 0, len(t))
	for _, s := range t {
		switch x := s.(type) {
		case hcl.TraverseRoot:
			out = append(out, x.Name)
		case hcl.TraverseAttr:
			out = append(out, x.Name)
		case hcl.TraverseIndex:
			k, ok := indexKey(x.Key)
			if !ok {
				return nil, false
			}
			out = append(out, k)
		default:
			return nil, false
		}
	}
	return out, len(out) > 0
}

// indexKey da el paso de un índice literal: "[n]" para un entero y "[\"k\"]" para un texto. Retorno: el paso y true;
// "" y false si el valor es nulo o desconocido, o si es un número sin entero exacto. Efectos: ninguno.
func indexKey(k cty.Value) (string, bool) {
	if !k.IsKnown() || k.IsNull() {
		return "", false
	}
	switch k.Type() {
	case cty.Number:
		if i, acc := k.AsBigFloat().Int64(); acc == big.Exact {
			return "[" + strconv.FormatInt(i, 10) + "]", true
		}
	case cty.String:
		return "[" + strconv.Quote(k.AsString()) + "]", true
	}
	return "", false
}

// list lee una lista literal `[...]`; cada elemento aporta todas sus alternativas. false si no es una lista literal o
// si un elemento no se puede leer. Parámetros: e es la expresión del atributo. Efectos: ninguno.
// Complejidad: O(e·A); e = elementos.
func (c *config) list(e hclsyntax.Expression) ([]value, bool) {
	tuple, ok := e.(*hclsyntax.TupleConsExpr)
	if !ok {
		return nil, false
	}
	var out []value
	for _, item := range tuple.Exprs {
		alts, ok := c.eval(item, 0)
		if !ok {
			return nil, false
		}
		out = append(out, alts...)
	}
	return out, true
}
