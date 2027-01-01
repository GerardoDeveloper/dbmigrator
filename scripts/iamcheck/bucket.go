package main

import "fmt"

// checkBucket revisa la política del bucket name: los Allow solo dejan leer (s3:GetObject) a principales de la lista y
// solo sobre objetos de ese bucket, y tiene que haber una negación de PutObject sobre releases/* para todos sin
// If-None-Match. Devuelve si la negación está. Parámetros: stmts son las declaraciones de la política; name, el bucket
// que las recibe. Efectos: agrega a c.findings IAM-PRINCIPAL, IAM-WILDCARD e IAM-ACTION (los Allow solo dejan leer).
// Complejidad: O(s + e); s = declaraciones, e = elementos de sus listas.
func (c *config) checkBucket(stmts []statement, name string) bool {
	c.checkGrants(stmts, func(v value) bool {
		n, suffix, ok := c.arnOf(v, bucketTypes)
		return ok && n == name && suffixOK(suffix)
	})
	found := false
	for _, st := range stmts {
		if st.effect == effectDeny {
			found = found || immutability(st, name)
			continue
		}
		for _, a := range st.actions {
			if a != "s3:getobject" {
				c.add(st.pos, "IAM-ACTION", fmt.Sprintf("acción %q fuera de la lista permitida del bucket", a))
			}
		}
	}
	return found
}

// immutability dice si st es la negación de escritura única: niega s3:PutObject (o más) sobre releases/* (o todo el
// bucket) de este bucket a cualquier principal, con la única condición Null de s3:if-none-match. Con otra condición la
// negación valdría solo a veces, y con otro principal dejaría afuera a alguien. Un valor que es una alternativa de un
// condicional no cuenta: podría tomar la otra rama.
func immutability(st statement, name string) bool {
	arn := reference("aws_s3_bucket", name, "arn")
	return anyOf(st.actions, "s3:putobject", "s3:*", "*") &&
		anyValue(st.resources, join(arn, literal("/releases/*")), join(arn, literal("/*"))) &&
		len(st.principals) == 1 && openPrincipal(st.principals[0]) &&
		len(st.conditions) == 1 && exact(st.conditions[0], nullIfNoneMatch)
}

// openPrincipal dice si p es «todos»: tipo `*` o AWS con el único identificador literal `*`.
func openPrincipal(p principal) bool {
	if (p.kind != "*" && p.kind != "AWS") || len(p.ids) != 1 || p.ids[0].alt {
		return false
	}
	s, ok := p.ids[0].text()
	return ok && s == "*"
}

// anyOf dice si items contiene alguno de want. Complejidad: O(n·w); n = items, w = want (w ≤ 3, constante).
func anyOf(items []string, want ...string) bool {
	for _, it := range items {
		for _, w := range want {
			if it == w {
				return true
			}
		}
	}
	return false
}

// anyValue dice si items contiene, sin alternativas, alguno de want. Complejidad: O(n·w·t); n = items, w = want (w ≤ 2),
// t = tramos de cada valor (constante).
func anyValue(items []value, want ...value) bool {
	for _, it := range items {
		for _, w := range want {
			if !it.alt && it.same(w) {
				return true
			}
		}
	}
	return false
}
