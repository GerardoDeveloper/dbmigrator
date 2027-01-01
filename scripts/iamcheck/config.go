package main

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/hashicorp/hcl/v2"
	"github.com/hashicorp/hcl/v2/hclsyntax"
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

// config es la configuración de Terraform de un directorio, ya parseada con el parser oficial de HCL. Los recursos y
// los data se indexan por «tipo.nombre»; los locales, por nombre, para resolverlos al leer un valor, y localMemo
// guarda el valor ya leído de cada local (ver local).
type config struct {
	dir       string
	resources map[string]*hclsyntax.Block
	data      map[string]*hclsyntax.Block
	locals    map[string]*hclsyntax.Attribute
	localMemo map[string]*localValue
	findings  []finding
}

// topLevel es la lista de bloques de primer nivel permitidos. Un `module`, un `import` o un `moved` podrían crear o
// adoptar IAM fuera de la vista del control.
var topLevel = map[string]bool{
	"terraform": true, "provider": true, "data": true, "resource": true, "locals": true, "variable": true, "output": true,
}

// loadConfig lee los .tf de dir, en orden de nombre, y devuelve la configuración indexada para revisarla.
//
// Parámetros: dir es la carpeta de la configuración. No se lee en forma recursiva, igual que Terraform.
// Retorno: la configuración con los incumplimientos de lectura ya marcados, o error si un archivo no se puede leer o
// no parsea como HCL. Un .tf.json se marca como IAM-SYNTAX: Terraform lo fusiona con el resto y no se analiza, así que
// podría cambiar una política sin que el control la vea. Los bloques repetidos (por ejemplo, en un _override.tf) también
// se marcan, al registrarlos. Efectos: lee la carpeta; no escribe nada.
// Complejidad: O(f·log f + t); f = archivos del directorio, t = bytes de los .tf.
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
	c := &config{dir: dir, resources: map[string]*hclsyntax.Block{}, data: map[string]*hclsyntax.Block{},
		locals: map[string]*hclsyntax.Attribute{}}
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

// parseFile parsea el .tf de path y registra sus bloques de primer nivel.
//
// Retorno: error si el archivo no se puede leer o si HCL lo rechaza. Un error de sintaxis corta toda la lectura: un
// bloque que no se entiende podría esconder una política. Efectos: lee el archivo y modifica c.
func (c *config) parseFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	file, diags := hclsyntax.ParseConfig(data, path, hcl.Pos{Line: 1, Column: 1})
	if diags.HasErrors() {
		return diags
	}
	for _, b := range file.Body.(*hclsyntax.Body).Blocks {
		c.register(b)
	}
	return nil
}

// register indexa un bloque de primer nivel. Marca como incumplimiento los tipos que no están en topLevel, los resource
// y data con una cantidad de etiquetas distinta de dos (sin ellas no tienen clave y escaparían a las reglas) y las
// repeticiones. Efectos: modifica c.resources, c.data, c.locals y c.findings.
func (c *config) register(b *hclsyntax.Block) {
	switch {
	case !topLevel[b.Type]:
		c.add(b.DefRange(), "IAM-BLOCK", fmt.Sprintf("bloque %q no permitido en la configuración analizada", b.Type))
	case b.Type == "locals":
		c.registerLocals(b)
	case b.Type == "resource" || b.Type == "data":
		if len(b.Labels) != 2 {
			c.add(b.DefRange(), "IAM-BLOCK", fmt.Sprintf("bloque %s con %d etiquetas", b.Type, len(b.Labels)))
			return
		}
		index := c.resources
		if b.Type == "data" {
			index = c.data
		}
		c.index(index, b.Labels[0]+"."+b.Labels[1], b)
	}
}

// index guarda b en into con la clave key. Si la clave ya existe, marca IAM-DUPLICATE y conserva el primero: el control
// no ve la versión final de un archivo _override.tf, así que la repetición tiene que quedar a la vista. Efectos: modifica
// into y c.findings.
func (c *config) index(into map[string]*hclsyntax.Block, key string, b *hclsyntax.Block) {
	if _, dup := into[key]; dup {
		c.add(b.DefRange(), "IAM-DUPLICATE", fmt.Sprintf("bloque %s %q repetido (¿archivo _override.tf?)", b.Type, key))
		return
	}
	into[key] = b
}

// registerLocals indexa los atributos de un bloque locals por nombre. Un local repetido entre bloques se marca y se
// descarta: queda el primero. Efectos: modifica c.locals y c.findings.
func (c *config) registerLocals(b *hclsyntax.Block) {
	for name, attr := range b.Body.Attributes {
		if _, dup := c.locals[name]; dup {
			c.add(attr.SrcRange, "IAM-DUPLICATE", fmt.Sprintf("local %q repetido", name))
			continue
		}
		c.locals[name] = attr
	}
}

// add suma un incumplimiento a c. Efectos: agrega a c.findings. No corta la revisión: así se muestran todos juntos.
func (c *config) add(pos hcl.Range, code, msg string) {
	c.findings = append(c.findings, finding{pos: pos, code: code, msg: msg})
}

// sortFindings ordena los incumplimientos por archivo, línea, código y motivo, para una salida estable aunque los
// atributos de HCL se recorran en un mapa. Efectos: reordena c.findings en el lugar.
// Complejidad: O(k·log k); k = incumplimientos.
func (c *config) sortFindings() {
	sort.SliceStable(c.findings, func(i, j int) bool {
		a, b := c.findings[i], c.findings[j]
		switch {
		case a.pos.Filename != b.pos.Filename:
			return a.pos.Filename < b.pos.Filename
		case a.pos.Start.Line != b.pos.Start.Line:
			return a.pos.Start.Line < b.pos.Start.Line
		case a.code != b.code:
			return a.code < b.code
		}
		return a.msg < b.msg
	})
}
