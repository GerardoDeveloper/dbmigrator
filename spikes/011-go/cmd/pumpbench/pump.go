package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/dbmigrator/spikes-011-go/internal/pump"
)

// cmdPump corre una ruta de bombeo (lector en una goroutine, escritor en otra).
//
// Para `emit-frames` el escritor es stdout (marcos) y las métricas van por
// stderr; para las rutas directas el escritor es PostgreSQL y las métricas van
// por stdout. Mide con getrusage al terminar. Errores: lectura, escritura o
// métricas que no se pudieron escribir (sin ellas la corrida no sirve).
func cmdPump(ctx context.Context, route string, t pump.Table) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	db, err := openMSSQL()
	if err != nil {
		return err
	}
	defer db.Close()
	in := make(chan pump.Batch, 4)
	readErr := make(chan error, 1)
	start := time.Now()
	go func() { readErr <- pump.ReadBatches(ctx, db, t, in) }()
	rows, werr := write(ctx, route, t, in)
	if werr != nil {
		cancel()
	}
	rerr := <-readErr
	if werr == nil {
		werr = rerr
	}
	m := pump.SelfMetrics(time.Since(start))
	m.Proc, m.Route, m.Table, m.Rows = "go", route, t.Name, rows
	out := os.Stdout
	if route == "emit-frames" {
		out = os.Stderr
	}
	// Un error de escritura de métricas no tapa el de bombeo: el de bombeo es la causa primera.
	if err := pump.WriteMetrics(out, m); err != nil && werr == nil {
		werr = fmt.Errorf("escribir métricas: %w", err)
	}
	return werr
}

// write entrega los lotes de in a la ruta pedida y devuelve las filas escritas.
func write(ctx context.Context, route string, t pump.Table, in <-chan pump.Batch) (int64, error) {
	if route == "emit-frames" {
		return pump.EmitFrames(os.Stdout, t, in)
	}
	conn, err := pgx.Connect(ctx, os.Getenv("SPIKE_PG_URL"))
	if err != nil {
		go func() {
			for range in {
			}
		}()
		return 0, err
	}
	defer conn.Close(ctx)
	if route == "direct-text" {
		return pump.CopyText(ctx, conn, t, in)
	}
	return pump.CopyBinary(ctx, conn, t, in)
}
