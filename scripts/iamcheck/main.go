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

// Códigos de salida del comando: cada uno le dice a quien lo llama (make verify o una persona) qué pasó.
const (
	// exitOK: la configuración cumple todos los controles.
	exitOK = 0
	// exitFindings: hay al menos un incumplimiento; cada uno sale en stderr.
	exitFindings = 1
	// exitError: el uso es incorrecto o la configuración no se puede leer.
	exitError = 2
)

// main ejecuta run con los argumentos de la línea de comandos y termina el proceso con su código de salida.
func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

// run revisa el único directorio de args y devuelve el código de salida (exitOK, exitFindings o exitError).
//
// Parámetros: args tiene que traer exactamente una carpeta con archivos .tf. stdout recibe el resultado de un pase;
// stderr recibe cada incumplimiento (archivo, línea, código y motivo) y el total.
// Retorno: exitOK si no hay incumplimientos; exitFindings si hay alguno; exitError si el uso es incorrecto o si
// checkDir no puede leer la configuración. En ese último caso no se imprime ningún incumplimiento.
// Efectos: lee la carpeta y escribe en stdout y stderr; no modifica archivos. No devuelve error de Go: cada falla
// sale como código de salida y mensaje en stderr.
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
