// Command pumpbench es el binario Go del spike T024. Subcomandos:
//
//	seed          recrea y llena la tabla de prueba en SQL Server
//	prep-pg       recrea la tabla vacía en PostgreSQL
//	emit-frames   ruta MIXTA, lado Go: lee de SQL Server y emite marcos por stdout
//	direct-binary ruta DIRECTA: lee y escribe con pgx COPY binario
//	direct-text   ruta DIRECTA con COPY texto (aísla el efecto del formato)
//	verify        compara agregados origen/destino
//
// Conexiones por entorno: SPIKE_MSSQL_HOST/PORT/USER/PASSWORD y SPIKE_PG_URL.
// `stdout` es solo de resultados (y de marcos en emit-frames); las métricas de
// emit-frames van por stderr.
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/dbmigrator/spikes-011-go/internal/pump"
)

const (
	exitFailed     = 1
	exitUsage      = 2
	opTimeout      = 20 * time.Minute
	defaultRowsOpt = 100000
)

// args son los parámetros comunes de los subcomandos.
type args struct {
	cmd   string
	table string
	rows  int
}

// parseArgs lee el subcomando y sus flags desde argv.
//
// Devuelve el error de uso si falta el subcomando o un flag es inválido.
func parseArgs(argv []string) (args, error) {
	var a args
	if len(argv) < 1 {
		return a, fmt.Errorf("falta el subcomando")
	}
	a.cmd = argv[0]
	fs := flag.NewFlagSet(a.cmd, flag.ContinueOnError)
	fs.StringVar(&a.table, "table", pump.TableWide, "spike_wide o spike_lobs")
	fs.IntVar(&a.rows, "rows", defaultRowsOpt, "filas a sembrar (solo seed)")
	return a, fs.Parse(argv[1:])
}

// main despacha el subcomando y sale con 1 si falla.
func main() {
	a, err := parseArgs(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, "uso:", err)
		os.Exit(exitUsage)
	}
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	defer cancel()
	if err = dispatch(ctx, a); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(exitFailed)
	}
}
