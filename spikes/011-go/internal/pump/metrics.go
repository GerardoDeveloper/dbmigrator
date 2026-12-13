package pump

import (
	"encoding/json"
	"io"
	"syscall"
	"time"
)

const (
	usecPerMs = 1000
)

// Metrics son las métricas de un proceso al terminar una corrida.
type Metrics struct {
	Proc      string  `json:"proc"`
	Route     string  `json:"route"`
	Table     string  `json:"table"`
	Rows      int64   `json:"rows"`
	WallMs    int64   `json:"wall_ms"`
	CPUUserMs int64   `json:"cpu_user_ms"`
	CPUSysMs  int64   `json:"cpu_sys_ms"`
	MaxRSSKB  int64   `json:"maxrss_kb"`
	RowsPerS  float64 `json:"rows_per_s,omitempty"`
}

// SelfMetrics toma CPU y memoria máxima de ESTE proceso desde que arrancó.
//
// wall es el tiempo de reloj de la corrida. Usa getrusage(RUSAGE_SELF):
// incluye todos los hilos del runtime de Go (recolector incluido).
func SelfMetrics(wall time.Duration) Metrics {
	var ru syscall.Rusage
	_ = syscall.Getrusage(syscall.RUSAGE_SELF, &ru)
	return Metrics{
		WallMs:    wall.Milliseconds(),
		CPUUserMs: ru.Utime.Sec*usecPerMs + int64(ru.Utime.Usec)/usecPerMs,
		CPUSysMs:  ru.Stime.Sec*usecPerMs + int64(ru.Stime.Usec)/usecPerMs,
		MaxRSSKB:  ru.Maxrss,
	}
}

// WriteMetrics escribe m como una línea JSON en w.
func WriteMetrics(w io.Writer, m Metrics) error {
	if m.WallMs > 0 {
		m.RowsPerS = float64(m.Rows) * usecPerMs / float64(m.WallMs)
	}
	return json.NewEncoder(w).Encode(m)
}
