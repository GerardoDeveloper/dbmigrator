package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	_ "github.com/microsoft/go-mssqldb"

	"github.com/dbmigrator/spikes-011-go/internal/pump"
)

// openMSSQL abre el origen con los datos del entorno.
//
// TrustServerCertificate: el spike corre contra un contenedor local con
// certificado autofirmado; la confianza real se prueba en T001.
func openMSSQL() (*sql.DB, error) {
	host := envOr("SPIKE_MSSQL_HOST", "127.0.0.1")
	port := envOr("SPIKE_MSSQL_PORT", "14330")
	u := url.URL{
		Scheme: "sqlserver", User: url.UserPassword(envOr("SPIKE_MSSQL_USER", "sa"), os.Getenv("SPIKE_MSSQL_PASSWORD")),
		Host: host + ":" + port, RawQuery: "encrypt=true&TrustServerCertificate=true&database=master",
	}
	return sql.Open("sqlserver", u.String())
}

// envOr devuelve la variable de entorno key o def si está vacía.
func envOr(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// dispatch ejecuta el subcomando de a.
//
// Errores: de conexión, SQL o de uso (subcomando desconocido).
func dispatch(ctx context.Context, a args) error {
	t, err := pump.ByName(a.table)
	if err != nil {
		return err
	}
	switch a.cmd {
	case "seed":
		return cmdSeed(ctx, t, a.rows)
	case "prep-pg":
		return cmdPrepPG(ctx, t)
	case "emit-frames", "direct-binary", "direct-text":
		return cmdPump(ctx, a.cmd, t)
	case "verify":
		return cmdVerify(ctx, t)
	}
	return fmt.Errorf("subcomando desconocido: %s", a.cmd)
}

// cmdSeed siembra la tabla en SQL Server.
func cmdSeed(ctx context.Context, t pump.Table, rows int) error {
	db, err := openMSSQL()
	if err != nil {
		return err
	}
	defer db.Close()
	start := time.Now()
	if err = pump.SeedSQLServer(ctx, db, t, rows); err != nil {
		return err
	}
	fmt.Printf("{\"seeded\":%q,\"rows\":%d,\"ms\":%d}\n", t.Name, rows, time.Since(start).Milliseconds())
	return nil
}

// cmdPrepPG recrea la tabla vacía en PostgreSQL.
func cmdPrepPG(ctx context.Context, t pump.Table) error {
	conn, err := pgx.Connect(ctx, os.Getenv("SPIKE_PG_URL"))
	if err != nil {
		return err
	}
	defer conn.Close(ctx)
	for _, s := range []string{"DROP TABLE IF EXISTS " + t.Name, t.PGDDL()} {
		if _, err = conn.Exec(ctx, s); err != nil {
			return err
		}
	}
	return nil
}

// cmdVerify compara los agregados de origen y destino y falla si difieren.
func cmdVerify(ctx context.Context, t pump.Table) error {
	ms, err := openMSSQL()
	if err != nil {
		return err
	}
	defer ms.Close()
	pg, err := pgx.Connect(ctx, os.Getenv("SPIKE_PG_URL"))
	if err != nil {
		return err
	}
	defer pg.Close(ctx)
	same, summary, err := pump.Verify(ctx, ms, pg, t)
	fmt.Printf("{\"verify\":%q,\"same\":%t,\"summary\":%q}\n", t.Name, same, summary)
	if err == nil && !same {
		err = fmt.Errorf("los agregados difieren")
	}
	return err
}
