package pump

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// batchSource adapta el canal de lotes a pgx.CopyFromSource.
//
// Convierte cada celda al tipo Go que el codec binario de pgx espera. Es
// de un solo uso y no es seguro para concurrencia (pgx lo consume en un hilo).
type batchSource struct {
	table Table
	in    <-chan Batch
	cur   Batch
	idx   int
	vals  []any
	err   error
	count int64
}

// Next avanza a la siguiente fila, trayendo un lote nuevo cuando el actual se agota.
func (s *batchSource) Next() bool {
	for s.idx >= len(s.cur.Rows) {
		b, ok := <-s.in
		if !ok {
			return false
		}
		s.cur, s.idx = b, 0
	}
	s.vals, s.err = s.convert(s.cur.Rows[s.idx])
	s.idx++
	s.count++
	return s.err == nil
}

// Values devuelve la fila convertida actual.
func (s *batchSource) Values() ([]any, error) { return s.vals, s.err }

// Err devuelve el primer error de conversión, si hubo.
func (s *batchSource) Err() error { return s.err }

// convert pasa una fila de tipos de go-mssqldb a tipos que pgx codifica en binario.
//
// Errores: un decimal o UUID con texto inválido. Por qué: pgx exige
// pgtype.Numeric / pgtype.UUID; pasar texto crudo haría fallar el COPY binario.
func (s *batchSource) convert(row []any) ([]any, error) {
	out := make([]any, len(row))
	for i, v := range row {
		switch s.table.Cols[i].Kind {
		case KindDecimal:
			if b, ok := v.([]byte); ok {
				var n pgtype.Numeric
				if err := n.Scan(string(b)); err != nil {
					return nil, fmt.Errorf("columna %s: %w", s.table.Cols[i].Name, err)
				}
				v = n
			}
		case KindUUID:
			if str, ok := v.(string); ok {
				var u pgtype.UUID
				if err := u.Scan(str); err != nil {
					return nil, fmt.Errorf("columna %s: %w", s.table.Cols[i].Name, err)
				}
				v = u
			}
		}
		out[i] = v
	}
	return out, nil
}

// CopyBinary escribe los lotes de in en PostgreSQL con COPY binario de pgx.
//
// Devuelve las filas copiadas. Errores: conversión de celdas o fallo del
// servidor; ante un error el COPY entero se revierte (es una sola sentencia).
// Efecto: un COPY sobre la tabla destino, que debe existir y estar vacía.
func CopyBinary(ctx context.Context, conn *pgx.Conn, t Table, in <-chan Batch) (int64, error) {
	src := &batchSource{table: t, in: in}
	n, err := conn.CopyFrom(ctx, pgx.Identifier{t.Name}, t.ColumnNames(), src)
	if err != nil {
		drain(in)
	}
	return n, err
}

// drain vacía el canal para que el lector no quede bloqueado tras un error.
func drain(in <-chan Batch) {
	for range in {
	}
}
