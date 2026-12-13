package pump

import (
	"context"
	"database/sql"
)

// Límites de un lote: el primero que se cumpla lo cierra. Acotan la memoria
// (O(lote), Art. IV) sin importar el tamaño de la tabla.
const (
	batchMaxRows  = 1000
	batchMaxBytes = 4 << 20
	// channelDepth es la cantidad de lotes en vuelo entre lector y escritor:
	// da contrapresión y deja leer y escribir en paralelo.
	channelDepth = 4
)

// Batch es un grupo de filas leídas, listo para escribir.
type Batch struct {
	Rows  [][]any
	Bytes int
}

// ReadBatches lee todas las filas de t y las envía en lotes por out.
//
// Cierra out al terminar (con o sin error). Respeta ctx: al cancelarse corta la
// lectura y devuelve ctx.Err(). Memoria acotada por batchMaxBytes y channelDepth.
// Los valores son los tipos nativos de go-mssqldb: int64, []byte (decimales y
// binarios), string, time.Time, bool y float64.
func ReadBatches(ctx context.Context, db *sql.DB, t Table, out chan<- Batch) error {
	defer close(out)
	rows, err := db.QueryContext(ctx, t.SelectSQL())
	if err != nil {
		return err
	}
	defer rows.Close()
	cur := Batch{}
	for rows.Next() {
		row, size, err := scanRow(rows, len(t.Cols))
		if err != nil {
			return err
		}
		cur.Rows, cur.Bytes = append(cur.Rows, row), cur.Bytes+size
		if len(cur.Rows) >= batchMaxRows || cur.Bytes >= batchMaxBytes {
			if err = send(ctx, out, cur); err != nil {
				return err
			}
			cur = Batch{}
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if len(cur.Rows) > 0 {
		return send(ctx, out, cur)
	}
	return nil
}

// send entrega un lote o devuelve ctx.Err() si se canceló mientras esperaba.
func send(ctx context.Context, out chan<- Batch, b Batch) error {
	select {
	case out <- b:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// scanRow lee la fila actual de rows en un slice nuevo de n valores.
//
// Devuelve la fila y su tamaño aproximado en bytes (solo texto y binarios,
// que son lo que domina la memoria). Slice nuevo por fila: el lote lo retiene.
func scanRow(rows *sql.Rows, n int) ([]any, int, error) {
	vals := make([]any, n)
	ptrs := make([]any, n)
	for i := range vals {
		ptrs[i] = &vals[i]
	}
	if err := rows.Scan(ptrs...); err != nil {
		return nil, 0, err
	}
	size := 0
	for _, v := range vals {
		switch x := v.(type) {
		case []byte:
			size += len(x)
		case string:
			size += len(x)
		}
	}
	return vals, size, nil
}
