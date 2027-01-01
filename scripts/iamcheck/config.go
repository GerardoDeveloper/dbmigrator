package main

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
	"github.com/zclconf/go-cty/cty"
)

// finding es un incumplimiento con su posición en el .tf, su código estable y el motivo.
type finding struct {
	pos  hcl.Range
	code string
	msg  string
}

// String da el formato «archivo:línea: CÓDIGO: motivo», que se puede abrir desde la terminal.
func (f finding) String() string {
	return fmt.Sprintf("%s:%d: %s: %s", f.pos.Filename, f.pos.Start.Line, f.code, f.msg)
}

// config es la configuración de Terraform de un directorio, ya parseada con el parser oficial de HCL.
type config struct {
	src       map[string][]byte
	resources map[string]*hclsyntax.Block
	docs      map[string]*hclsyntax.Block
	findings  []finding
}

// topLevel es la lista de bloques de primer nivel permitidos. Un `module` podría crear IAM fuera de la vista del control.
var topLevel = map[string]bool{
	"terraform": true, "provider": true, "data": true, "resource": true, "locals": true, "variable": true, "output": true,
}

// loadConfig lee los *.tf de dir (no recursivo, como Terraform). Rechaza *.tf.json y bloques repetidos: Terraform fusiona
// los archivos *_override.tf y la sintaxis JSON no se analiza, así que ninguno puede cambiar una política sin ser visto.
func loadConfig(dir string) (*config, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		names = append(names, e.Name())
	}
	sort.Strings(names)
	c := &config{src: map[string][]byte{}, resources: map[string]*hclsyntax.Block{}, docs: map[string]*hclsyntax.Block{}}
	for _, name := range names {
		path := filepath.Join(dir, name)
		if strings.HasSuffix(name, ".tf.json") {
			c.add(hcl.Range{Filename: path, Start: hcl.Pos{Line: 1}}, "IAM-SYNTAX", "sintaxis JSON de Terraform no analizada")
		} else if strings.HasSuffix(name, ".tf") {
			if err := c.parseFile(path); err != nil {
				return nil, err
			}
		}
	}
	return c, nil
}

// parseFile parsea un .tf y registra sus bloques. Un error de sintaxis corta: no se analiza lo que no se entiende.
func (c *config) parseFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	file, diags := hclsyntax.ParseConfig(data, path, hcl.Pos{Line: 1, Column: 1})
	if diags.HasErrors() {
		return diags
	}
	c.src[path] = data
	for _, b := range file.Body.(*hclsyntax.Body).Blocks {
		c.register(b)
	}
	return nil
}

// register indexa un bloque de primer nivel por tipo y nombre, y marca los tipos no permitidos y las repeticiones.
func (c *config) register(b *hclsyntax.Block) {
	if !topLevel[b.Type] {
		c.add(b.DefRange(), "IAM-BLOCK", fmt.Sprintf("bloque %q no permitido en la configuración analizada", b.Type))
		return
	}
	if (b.Type != "resource" && b.Type != "data") || len(b.Labels) != 2 {
		return
	}
	index := c.resources
	if b.Type == "data" {
		if b.Labels[0] != "aws_iam_policy_document" {
			return
		}
		index = c.docs
	}
	key := b.Labels[1]
	if b.Type == "resource" {
		key = b.Labels[0] + "." + b.Labels[1]
	}
	if _, dup := index[key]; dup {
		c.add(b.DefRange(), "IAM-DUPLICATE", fmt.Sprintf("bloque %s %q repetido (¿archivo _override.tf?)", b.Type, key))
		return
	}
	index[key] = b
}

// add suma un incumplimiento.
func (c *config) add(pos hcl.Range, code, msg string) {
	c.findings = append(c.findings, finding{pos: pos, code: code, msg: msg})
}

// text devuelve una expresión como texto canónico: los literales tal cual y cada referencia como `${referencia}`, sin
// evaluarla. Solo acepta literales, plantillas y referencias; cualquier otra expresión (función, condicional, `for`) da
// false, porque su valor no se conoce sin un plan y el control no adivina.
func (c *config) text(e hclsyntax.Expression) (string, bool) {
	switch x := e.(type) {
	case *hclsyntax.LiteralValueExpr:
		if x.Val.Type() == cty.String && x.Val.IsKnown() && !x.Val.IsNull() {
			return x.Val.AsString(), true
		}
	case *hclsyntax.ScopeTraversalExpr:
		return "${" + c.source(x.SrcRange) + "}", true
	case *hclsyntax.TemplateWrapExpr:
		return c.text(x.Wrapped)
	case *hclsyntax.TemplateExpr:
		var sb strings.Builder
		for _, part := range x.Parts {
			s, ok := c.text(part)
			if !ok {
				return "", false
			}
			sb.WriteString(s)
		}
		return sb.String(), true
	}
	return "", false
}

// source devuelve el texto fuente de un rango sin espacios (una referencia no los necesita).
func (c *config) source(r hcl.Range) string {
	return strings.Join(strings.Fields(string(r.SliceBytes(c.src[r.Filename]))), "")
}

// list devuelve una lista literal `[...]` como textos canónicos; false si no es una lista literal o si un elemento no
// se puede leer sin evaluar.
func (c *config) list(e hclsyntax.Expression) ([]string, bool) {
	tuple, ok := e.(*hclsyntax.TupleConsExpr)
	if !ok {
		return nil, false
	}
	out := make([]string, 0, len(tuple.Exprs))
	for _, item := range tuple.Exprs {
		s, ok := c.text(item)
		if !ok {
			return nil, false
		}
		out = append(out, s)
	}
	return out, true
}

// docRef resuelve `data.aws_iam_policy_document.<nombre>.json` al bloque de esa política; nil si la expresión es otra
// cosa (un `jsonencode` en línea, por ejemplo), que el control no puede analizar.
func (c *config) docRef(e hclsyntax.Expression) *hclsyntax.Block {
	s, ok := c.text(e)
	if !ok || !strings.HasPrefix(s, "${") || !strings.HasSuffix(s, "}") {
		return nil
	}
	parts := strings.Split(s[2:len(s)-1], ".")
	if len(parts) != 4 || parts[0] != "data" || parts[1] != "aws_iam_policy_document" || parts[3] != "json" {
		return nil
	}
	return c.docs[parts[2]]
}
