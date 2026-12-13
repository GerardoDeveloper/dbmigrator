package pump

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

// verifySQL guarda las consultas de agregados equivalentes en cada motor.
// Los agregados cubren cantidad de filas, enteros, decimales, textos, bits,
// fechas, UUID y bytes de los binarios: si una ruta altera un valor, cambia alguno.
var verifySQL = map[string][2]string{
	TableWide: {
		`SELECT CONCAT_WS('|', COUNT(*), SUM(id), SUM(b1), SUM(CAST(d1 AS DECIMAL(38,4))), SUM(CAST(dh1 AS DECIMAL(38,10))),
 SUM(CAST(LEN(v1) AS BIGINT)), SUM(CAST(LEN(n1) AS BIGINT)), SUM(CAST(bit1 AS BIGINT)), SUM(CAST(DATEDIFF(DAY,'2000-01-01',dt1) AS BIGINT)), COUNT(g1), COUNT(v4), SUM(CAST(f1 AS DECIMAL(38,6))),
 SUM(DATEDIFF_BIG(MILLISECOND,'2000-01-01',t2)), SUM(CAST(CONVERT(VARBINARY(4), LEFT(CONVERT(VARCHAR(36), g1), 8), 2) AS BIGINT)),
 SUM(CAST(UNICODE(n1) AS BIGINT)), SUM(CAST(CHARINDEX(N'ú', n1) AS BIGINT))) FROM dbo.spike_wide`,
		`SELECT concat_ws('|', count(*), sum(id), sum(b1), sum(d1), sum(dh1), sum(length(v1)), sum(length(n1)), sum(bit1::int),
 sum(dt1 - date '2000-01-01'), count(g1), count(v4), sum(f1::numeric(38,6)),
 sum((extract(epoch from (t2 - timestamp '2000-01-01')) * 1000)::bigint), sum(('x' || left(g1::text, 8))::bit(32)::bigint),
 sum(ascii(n1)), sum(strpos(n1, 'ú'))) FROM spike_wide`,
	},
	TableLobs: {
		`SELECT CONCAT_WS('|', COUNT(*), SUM(CAST(DATALENGTH(bin) AS BIGINT)), SUM(CAST(LEN(txt) AS BIGINT)), SUM(CAST(CAST(SUBSTRING(bin,1,1) AS INT) AS BIGINT)),
 SUM(CAST(CAST(SUBSTRING(bin,DATALENGTH(bin),1) AS INT) AS BIGINT)), SUM(CAST(CAST(SUBSTRING(bin,16000,1) AS INT) AS BIGINT)),
 SUM(CAST(UNICODE(SUBSTRING(txt,10000,1)) AS BIGINT)), SUM(CAST(meta AS BIGINT))) FROM dbo.spike_lobs`,
		`SELECT concat_ws('|', count(*), sum(length(bin)), sum(length(txt)), sum(get_byte(bin,0)), sum(get_byte(bin,length(bin)-1)),
 sum(get_byte(bin,15999)), sum(ascii(substr(txt,10000,1))), sum(meta)) FROM spike_lobs`,
	},
}

// Verify compara los agregados del origen y del destino de la tabla t.
//
// Devuelve (iguales, resumen origen, resumen destino). Errores: SQL fallido.
// Por qué agregados y no un digest L1: este spike mide rendimiento; la
// equivalencia byte a byte es de T026. Solo lee, no modifica nada.
func Verify(ctx context.Context, ms *sql.DB, pg *pgx.Conn, t Table) (bool, string, error) {
	q, ok := verifySQL[t.Name]
	if !ok {
		return false, "", fmt.Errorf("sin consulta de verificación para %s", t.Name)
	}
	var src, dst string
	if err := ms.QueryRowContext(ctx, q[0]).Scan(&src); err != nil {
		return false, "", fmt.Errorf("origen: %w", err)
	}
	if err := pg.QueryRow(ctx, q[1]).Scan(&dst); err != nil {
		return false, "", fmt.Errorf("destino: %w", err)
	}
	return normalize(src) == normalize(dst), src + " <> " + dst, nil
}

// normalize unifica diferencias de formato irrelevantes entre motores
// (espacios sobrantes) antes de comparar los resúmenes.
func normalize(s string) string { return strings.TrimSpace(s) }
