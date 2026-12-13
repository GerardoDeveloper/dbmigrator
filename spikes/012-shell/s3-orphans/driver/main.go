// Command s3-driver es el driver Go mínimo del spike S3: no hace nada salvo vivir hasta que
// se cierra su stdin (regla FR-008). Representa a `dbm-driver-go` (feature 011), nieto del shell.
package main

import (
	"io"
	"os"
)

// main bloquea leyendo stdin y termina con código 0 cuando el padre lo cierra (EOF).
// Por qué: es la única regla común a todos los hijos de la feature; no depende del sistema operativo.
func main() {
	_, _ = io.Copy(io.Discard, os.Stdin)
}
