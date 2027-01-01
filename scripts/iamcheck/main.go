// Comando iamcheck: análisis estático de las políticas IAM de una configuración de Terraform (015 FR-028, T037).
// Lee los .tf con el parser oficial de HCL, sin plan, sin proveedores y sin credenciales, y exige lo que
// documentation/ci-cd.md hace depender de IAM: el rol de publicación no borra ni usa comodines, solo lo asume el
// environment production del repositorio y el bucket niega PutObject en releases/* sin If-None-Match.
// Uso: iamcheck <directorio>. Salida: 0 si pasa; 1 con un incumplimiento por línea; 2 si no puede leer la configuración.
package main

import (
	"fmt"
	"io"
	"os"
)

// Códigos de salida del comando.
const (
	exitOK       = 0
	exitFindings = 1
	exitError    = 2
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

// run analiza el directorio de args y escribe el resultado; devuelve el código de salida.
func run(args []string, stdout, stderr io.Writer) int {
	if len(args) != 1 {
		_, _ = fmt.Fprintln(stderr, "uso: iamcheck <directorio con .tf>")
		return exitError
	}
	findings, err := checkDir(args[0])
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "iamcheck: no se pudo leer %s: %v\n", args[0], err)
		return exitError
	}
	for _, f := range findings {
		_, _ = fmt.Fprintln(stderr, f.String())
	}
	if len(findings) > 0 {
		_, _ = fmt.Fprintf(stderr, "iamcheck: %d incumplimiento(s) en %s\n", len(findings), args[0])
		return exitFindings
	}
	_, _ = fmt.Fprintf(stdout, "iamcheck: políticas IAM de %s dentro de lo permitido\n", args[0])
	return exitOK
}
