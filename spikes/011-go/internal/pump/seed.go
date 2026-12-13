package pump

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

const seedWideSQL = `
INSERT INTO dbo.spike_wide
SELECT n.id,
  n.id %% 100000, n.id %% 7, n.id %% 90000, n.id %% 11, n.id %% 13, n.id %% 17,
  n.id %% 100, n.id %% 200,
  n.id * 1000003, n.id * 7, n.id * 11, n.id * 13,
  CAST(n.id %% 1000000 AS DECIMAL(18,4)) / 100, CAST(n.id %% 77777 AS DECIMAL(18,4)) / 7, CAST(n.id %% 555 AS DECIMAL(18,4)) / 3,
  CAST(n.id %% 99 AS DECIMAL(18,4)) / 9, CAST(n.id %% 12345 AS DECIMAL(18,4)) / 11, CAST(n.id AS DECIMAL(18,4)) / 13,
  CAST(n.id AS DECIMAL(38,10)) / 7, CAST(n.id %% 1000 AS DECIMAL(38,10)) / 3,
  'nombre_' + CAST(n.id %% 5000 AS VARCHAR(10)), 'ciudad_' + CAST(n.id %% 300 AS VARCHAR(10)), 'cod-' + CAST(n.id AS VARCHAR(12)),
  CASE WHEN n.id %% 10 = 0 THEN NULL ELSE 'valor ' + CAST(n.id %% 997 AS VARCHAR(10)) END, REPLICATE('x', n.id %% 30), 'fila ' + CAST(n.id AS VARCHAR(12)),
  N'ñandú_' + CAST(n.id %% 4000 AS NVARCHAR(10)), N'camión ' + CAST(n.id %% 800 AS NVARCHAR(10)),
  N'año ' + CAST(n.id %% 50 AS NVARCHAR(10)), CASE WHEN n.id %% 7 = 0 THEN NULL ELSE N'señal ' + CAST(n.id AS NVARCHAR(12)) END,
  DATEADD(SECOND, n.id, '2020-01-01'), DATEADD(MILLISECOND, n.id %% 90000000 * 37, '2019-06-01'), DATEADD(HOUR, n.id %% 5000, '2018-01-01'), CASE WHEN n.id %% 9 = 0 THEN NULL ELSE DATEADD(DAY, n.id %% 3000, '2015-01-01') END,
  DATEADD(DAY, n.id %% 4000, '2010-01-01'), DATEADD(DAY, n.id %% 400, '2025-01-01'),
  n.id %% 2, (n.id / 2) %% 2, CASE WHEN n.id %% 5 = 0 THEN NULL ELSE 1 END,
  CAST(CAST(HASHBYTES('MD5', CAST(n.id AS VARCHAR(12))) AS BINARY(16)) AS UNIQUEIDENTIFIER),
  n.id / 3.0, SQRT(n.id),
  'C' + RIGHT('000000000' + CAST(n.id %% 1000000 AS VARCHAR(10)), 9)
FROM (SELECT TOP (%d) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS id FROM sys.all_objects a CROSS JOIN sys.all_objects b CROSS JOIN sys.all_objects c) n`

const seedLobsSQL = `
INSERT INTO dbo.spike_lobs
SELECT n.id, N'documento ' + CAST(n.id AS NVARCHAR(12)),
  CAST(REPLICATE(CAST(CONVERT(VARCHAR(36), NEWID()) AS VARCHAR(MAX)), %d) AS VARBINARY(MAX)),
  REPLICATE(CAST(N'áéíóú lorem ipsum ' AS NVARCHAR(MAX)), %d) + CAST(n.id AS NVARCHAR(12)),
  n.id %% 1000
FROM (SELECT TOP (%d) ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS id FROM sys.all_objects a CROSS JOIN sys.all_objects b) n`

const (
	// binRepeat da 36 * 900 = 32.400 bytes por binario.
	binRepeat = 900
	// txtRepeat da 19 * 800 = 15.200 caracteres (30 KB en UTF-16) por texto.
	txtRepeat = 800
)

// SeedSQLServer recrea la tabla t en SQL Server y la llena con rows filas.
//
// Los datos son deterministas (derivados del id) salvo el binario de la tabla
// de LOBs, que usa NEWID() para que no sea una repetición idéntica por fila.
// Errores: cualquier fallo de SQL. Efecto: DROP + CREATE + INSERT de la tabla.
func SeedSQLServer(ctx context.Context, db *sql.DB, t Table, rows int) error {
	ddl := make([]string, len(t.Cols))
	for i, c := range t.Cols {
		ddl[i] = c.Name + " " + c.MSType
	}
	stmts := []string{
		fmt.Sprintf("IF OBJECT_ID('dbo.%s') IS NOT NULL DROP TABLE dbo.%s", t.Name, t.Name),
		fmt.Sprintf("CREATE TABLE dbo.%s (%s)", t.Name, strings.Join(ddl, ", ")),
		seedInsert(t, rows),
	}
	for _, s := range stmts {
		if _, err := db.ExecContext(ctx, s); err != nil {
			return fmt.Errorf("seed %s: %w", t.Name, err)
		}
	}
	return nil
}

// seedInsert devuelve el INSERT de datos sintéticos de la tabla t.
func seedInsert(t Table, rows int) string {
	if t.Name == TableLobs {
		return fmt.Sprintf(seedLobsSQL, binRepeat, txtRepeat, rows)
	}
	return fmt.Sprintf(seedWideSQL, rows)
}
