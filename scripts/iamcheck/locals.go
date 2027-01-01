package main

import "github.com/hashicorp/hcl/v2/hclsyntax"

// localValue es el valor memorizado de un local: sus alternativas, si se pudo leer y su altura (cuántos niveles de
// locales ocupa, contándose a sí mismo). Mientras se lee ya está en c.localMemo con ok en false: así un ciclo que
// vuelve a pedirlo lo recibe como no leído.
type localValue struct {
	vals   []value
	ok     bool
	height int
}

// local devuelve el valor del local name, leído una sola vez por config. El valor no depende de quién lo pide: se lee
// desde el nivel cero y traversal compara la altura con su propia profundidad. Un local que no existe, que forma parte
// de un ciclo (se lo pide mientras se lee) o que no se lee queda con ok en false, también memorizado.
// Parámetros: name es el nombre del local, sin `local.`. Retorno: el valor memorizado; nunca nil.
// Efectos: crea c.localMemo si hace falta y guarda en él cada local que lee.
// Complejidad: amortizada O(x·A²·S) una sola vez por local (ver eval) y O(1) las siguientes; x = nodos de su expresión.
// Memoria: O(L·A·S); L = locales de la config.
func (c *config) local(name string) *localValue {
	if c.localMemo == nil {
		c.localMemo = map[string]*localValue{}
	}
	if m, seen := c.localMemo[name]; seen {
		return m
	}
	m := &localValue{}
	c.localMemo[name] = m
	attr, known := c.locals[name]
	if !known {
		return m
	}
	vals, ok := c.eval(attr.Expr, 0)
	m.height = 1 + c.innerHeight(attr.Expr)
	m.vals, m.ok = vals, ok && m.height <= maxLocalDepth
	return m
}

// innerHeight es la mayor altura entre los locales que nombra e (también en la condición de un condicional, que eval
// no lee: así la altura nunca es menor que la real). Un local que se está leyendo (un ciclo) aporta 0, pero su valor
// ya quedó como no leído. Parámetros: e es la expresión sin evaluar de un local. Retorno: la altura, 0 si e no nombra
// locales. Efectos: los de local (lee y memoriza los locales que nombra e).
// Complejidad: O(x) más la lectura de cada local la primera vez; x = nodos de e.
func (c *config) innerHeight(e hclsyntax.Expression) int {
	h := 0
	for _, t := range e.Variables() {
		s, ok := steps(t)
		if !ok || len(s) != 2 || s[0] != "local" {
			continue
		}
		h = max(h, c.local(s[1]).height)
	}
	return h
}
