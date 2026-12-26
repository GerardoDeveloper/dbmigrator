// Command minimos es el binario del spike T003: prueba un driver Go fijado
// por versión contra un motor concreto (MySQL 5.x o MongoDB 4.0) y escribe
// una línea JSON por caso (esquema «dbm-spike-t003/v1»).
//
// La contraseña viaja solo por la variable SPIKE_DB_PASSWORD (nunca por argv).
//
// Uso: minimos mysql|mongo -host H -port P [-user U]
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/dbmigrator/spikes-011-go/internal/t003report"
)

const (
	exitFailed  = 1
	exitUsage   = 2
	exitReport  = 3 // no se pudo escribir el reporte: el resultado del caso se perdería
	caseTimeout = 30 * time.Second
)

// target describe el servidor contra el que se corre un spike.
type target struct {
	host     string
	user     string
	password string
	port     int
}

// parseTarget lee los flags y la contraseña del entorno.
//
// Devuelve el destino o el error de uso. Efecto: lee SPIKE_DB_PASSWORD.
func parseTarget(args []string) (target, error) {
	var t target
	fs := flag.NewFlagSet("minimos", flag.ContinueOnError)
	fs.StringVar(&t.host, "host", "127.0.0.1", "servidor")
	fs.IntVar(&t.port, "port", 0, "puerto TCP")
	fs.StringVar(&t.user, "user", "root", "usuario")
	if err := fs.Parse(args); err != nil {
		return t, err
	}
	t.password = os.Getenv("SPIKE_DB_PASSWORD")
	return t, nil
}

// main despacha al motor pedido y sale con 1 si algún caso falló.
func main() {
	if len(os.Args) < 2 {
		os.Exit(exitUsage)
	}
	t, err := parseTarget(os.Args[2:])
	if err != nil {
		os.Exit(exitUsage)
	}
	ctx, cancel := context.WithTimeout(context.Background(), caseTimeout)
	defer cancel()
	var lines []t003report.Line
	switch os.Args[1] {
	case "mysql":
		lines = runMySQL(ctx, t)
	case "mongo":
		lines = runMongo(ctx, t)
	default:
		os.Exit(exitUsage)
	}
	failed := false
	for _, l := range lines {
		l.Godebug = os.Getenv("GODEBUG")
		if err := t003report.Write(os.Stdout, l); err != nil {
			fmt.Fprintln(os.Stderr, "minimos: no pude escribir el reporte:", err)
			os.Exit(exitReport)
		}
		failed = failed || !l.OK
	}
	if failed {
		os.Exit(exitFailed)
	}
}
