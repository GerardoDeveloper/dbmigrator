package pump

import (
	"context"
	"encoding/hex"
	"fmt"
	"io"
	"strings"

	"github.com/jackc/pgx/v5"
)

// copyChunk es el tamaño aproximado de cada escritura al COPY texto.
const copyChunk = 256 << 10

// CopyText escribe los lotes de in con COPY ... FROM STDIN en formato texto.
//
// Es la misma codificación que usaría un escritor TypeScript con
// pg-copy-streams, pero hecha en Go: sirve para separar cuánto de la
// diferencia entre rutas viene del formato (texto vs. binario) y cuánto del lenguaje.
// Devuelve las filas copiadas. Efecto: un COPY sobre la tabla destino vacía.
func CopyText(ctx context.Context, conn *pgx.Conn, t Table, in <-chan Batch) (int64, error) {
	pr, pw := io.Pipe()
	go func() { pw.CloseWithError(encodeText(pw, t, in)) }()
	sql := fmt.Sprintf("COPY %s (%s) FROM STDIN", t.Name, strings.Join(t.ColumnNames(), ", "))
	tag, err := conn.PgConn().CopyFrom(ctx, pr, sql)
	if err != nil {
		pr.CloseWithError(err)
		drain(in)
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// encodeText escribe en w las filas de in como líneas de COPY texto.
//
// Devuelve el primer error de escritura. Nulos como \N; binarios como \x<hex>.
func encodeText(w io.Writer, t Table, in <-chan Batch) error {
	buf := make([]byte, 0, copyChunk*2)
	scratch := make([]byte, 0, 1024)
	for b := range in {
		for _, row := range b.Rows {
			buf, scratch = appendCopyRow(buf, scratch, t, row)
			if len(buf) >= copyChunk {
				if _, err := w.Write(buf); err != nil {
					return err
				}
				buf = buf[:0]
			}
		}
	}
	_, err := w.Write(buf)
	return err
}

// appendCopyRow agrega una fila como línea de COPY texto; scratch es memoria reutilizable.
func appendCopyRow(dst, scratch []byte, t Table, row []any) ([]byte, []byte) {
	for i, c := range t.Cols {
		if i > 0 {
			dst = append(dst, '\t')
		}
		if c.Kind == KindBytes {
			raw, _ := row[i].([]byte)
			dst = append(dst, '\\', '\\', 'x')
			dst = hex.AppendEncode(dst, raw)
			continue
		}
		var ok bool
		scratch, ok = AppendText(scratch[:0], c.Kind, row[i])
		if !ok {
			dst = append(dst, '\\', 'N')
			continue
		}
		dst = AppendCopyEscaped(dst, scratch)
	}
	return append(dst, '\n'), scratch
}
