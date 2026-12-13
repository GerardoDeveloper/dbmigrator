// Package pump contiene el código compartido del spike T024: las tablas de
// prueba, el lector SQL Server y las tres rutas de escritura a PostgreSQL
// (marcos por stdout, COPY binario con pgx y COPY texto).
package pump

import (
	"fmt"
	"strings"
)

// Kind es la categoría lógica de una columna, común a origen y destino.
type Kind int

// Categorías de columna usadas por las tablas del spike.
const (
	KindSmall Kind = iota
	KindInt
	KindBig
	KindDecimal
	KindText
	KindTimestamp
	KindDate
	KindBool
	KindUUID
	KindFloat
	KindBytes
)

// Column describe una columna en SQL Server y su equivalente en PostgreSQL.
type Column struct {
	Name   string
	MSType string
	PGType string
	Kind   Kind
}

// Table es una tabla de prueba: nombre y columnas (la primera es la clave).
type Table struct {
	Name string
	Cols []Column
}

// Nombres de las tablas del spike.
const (
	TableWide = "spike_wide"
	TableLobs = "spike_lobs"
)

// repeat devuelve n columnas «<prefijo>1..n» con el mismo tipo.
func repeat(prefix string, n int, c Column) []Column {
	out := make([]Column, 0, n)
	for i := 1; i <= n; i++ {
		col := c
		col.Name = fmt.Sprintf("%s%d", prefix, i)
		out = append(out, col)
	}
	return out
}

// WideTable devuelve la tabla ancha: 44 columnas de tipos mixtos, sin LOBs.
//
// Por qué: es el caso de «muchas columnas chicas», donde pesa el costo por
// celda (conversión y enmarcado) y no el ancho de banda.
func WideTable() Table {
	cols := []Column{{"id", "BIGINT NOT NULL PRIMARY KEY", "bigint NOT NULL PRIMARY KEY", KindBig}}
	cols = append(cols, repeat("i", 6, Column{MSType: "INT", PGType: "integer", Kind: KindInt})...)
	cols = append(cols, repeat("si", 2, Column{MSType: "SMALLINT", PGType: "smallint", Kind: KindSmall})...)
	cols = append(cols, repeat("b", 4, Column{MSType: "BIGINT", PGType: "bigint", Kind: KindBig})...)
	cols = append(cols, repeat("d", 6, Column{MSType: "DECIMAL(18,4)", PGType: "numeric(18,4)", Kind: KindDecimal})...)
	cols = append(cols, repeat("dh", 2, Column{MSType: "DECIMAL(38,10)", PGType: "numeric(38,10)", Kind: KindDecimal})...)
	cols = append(cols, repeat("v", 6, Column{MSType: "VARCHAR(40)", PGType: "varchar(40)", Kind: KindText})...)
	cols = append(cols, repeat("n", 4, Column{MSType: "NVARCHAR(60)", PGType: "varchar(60)", Kind: KindText})...)
	cols = append(cols, repeat("t", 4, Column{MSType: "DATETIME2(3)", PGType: "timestamp(3)", Kind: KindTimestamp})...)
	cols = append(cols, repeat("dt", 2, Column{MSType: "DATE", PGType: "date", Kind: KindDate})...)
	cols = append(cols, repeat("bit", 3, Column{MSType: "BIT", PGType: "boolean", Kind: KindBool})...)
	cols = append(cols, Column{"g1", "UNIQUEIDENTIFIER", "uuid", KindUUID})
	cols = append(cols, repeat("f", 2, Column{MSType: "FLOAT", PGType: "double precision", Kind: KindFloat})...)
	cols = append(cols, Column{"c1", "CHAR(10)", "char(10)", KindText})
	return Table{Name: TableWide, Cols: cols}
}

// LobsTable devuelve la tabla con LOBs: un binario y un texto de decenas de KB.
//
// Por qué: es el caso de «pocas filas enormes», donde pesa copiar bytes y la
// codificación del `bytea` (hexadecimal en COPY texto).
func LobsTable() Table {
	return Table{Name: TableLobs, Cols: []Column{
		{"id", "BIGINT NOT NULL PRIMARY KEY", "bigint NOT NULL PRIMARY KEY", KindBig},
		{"name", "NVARCHAR(100)", "varchar(100)", KindText},
		{"bin", "VARBINARY(MAX)", "bytea", KindBytes},
		{"txt", "NVARCHAR(MAX)", "text", KindText},
		{"meta", "INT", "integer", KindInt},
	}}
}

// ByName devuelve la tabla de prueba con ese nombre.
//
// Devuelve un error si el nombre no es de las tablas del spike.
func ByName(name string) (Table, error) {
	switch name {
	case TableWide:
		return WideTable(), nil
	case TableLobs:
		return LobsTable(), nil
	}
	return Table{}, fmt.Errorf("tabla desconocida: %q", name)
}

// SelectSQL arma la consulta de lectura ordenada por clave.
//
// Los UNIQUEIDENTIFIER se convierten a texto en el origen: go-mssqldb los
// entrega en el orden de bytes de SQL Server (mixto), una trampa conocida.
func (t Table) SelectSQL() string {
	names := make([]string, len(t.Cols))
	for i, c := range t.Cols {
		names[i] = c.Name
		if c.Kind == KindUUID {
			names[i] = fmt.Sprintf("CONVERT(varchar(36), %s) AS %s", c.Name, c.Name)
		}
	}
	return fmt.Sprintf("SELECT %s FROM dbo.%s ORDER BY id", strings.Join(names, ", "), t.Name)
}

// PGDDL devuelve el CREATE TABLE de PostgreSQL de la tabla.
func (t Table) PGDDL() string {
	defs := make([]string, len(t.Cols))
	for i, c := range t.Cols {
		defs[i] = fmt.Sprintf("%s %s", c.Name, c.PGType)
	}
	return fmt.Sprintf("CREATE TABLE %s (%s)", t.Name, strings.Join(defs, ", "))
}

// ColumnNames devuelve los nombres de columna en orden.
func (t Table) ColumnNames() []string {
	out := make([]string, len(t.Cols))
	for i, c := range t.Cols {
		out[i] = c.Name
	}
	return out
}
