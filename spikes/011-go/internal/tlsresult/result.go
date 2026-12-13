// Package tlsresult define el formato de resultado común del spike T001
// (esquema «dbm-spike-t001/v1»): una línea JSON por intento de conexión,
// idéntica para el binario Go y para el script TypeScript, de modo que la
// persona que lo corra contra SQL Server 2008 R2 devuelva un solo archivo.
package tlsresult

import (
	"encoding/json"
	"io"
	"runtime"
	"strings"
)

// SchemaID identifica la versión del formato de resultado.
const SchemaID = "dbm-spike-t001/v1"

// Clases de error estables. Permiten comparar corridas sin depender del texto.
const (
	ClassNone      = "none"
	ClassTLS       = "tls_handshake"
	ClassLogin     = "login"
	ClassNetwork   = "network"
	ClassTimeout   = "timeout"
	ClassOther     = "other"
	runtimeGoLabel = "go"
)

// Result es el resultado de un intento de conexión.
//
// No contiene secretos: ni contraseña ni cadena de conexión completa.
type Result struct {
	Schema        string `json:"schema"`
	Runtime       string `json:"runtime"`
	Driver        string `json:"driver"`
	Case          string `json:"case"`
	RuntimeVer    string `json:"runtime_version"`
	OS            string `json:"os"`
	Arch          string `json:"arch"`
	TLSMin        string `json:"tls_min"`
	Godebug       string `json:"godebug,omitempty"`
	OK            bool   `json:"ok"`
	ServerVersion string `json:"server_version,omitempty"`
	TDSVersion    string `json:"tds_version,omitempty"`
	TLSVersion    string `json:"tls_version,omitempty"`
	CipherSuite   string `json:"cipher_suite,omitempty"`
	ErrorClass    string `json:"error_class"`
	Error         string `json:"error,omitempty"`
	ElapsedMs     int64  `json:"elapsed_ms"`
}

// NewGoResult crea un resultado con los campos fijos del runtime Go.
//
// Devuelve un valor listo para completar. No tiene efectos.
func NewGoResult(caseName string) Result {
	return Result{
		Schema:     SchemaID,
		Runtime:    runtimeGoLabel,
		Driver:     "go-mssqldb",
		Case:       caseName,
		RuntimeVer: runtime.Version(),
		OS:         runtime.GOOS,
		Arch:       runtime.GOARCH,
		ErrorClass: ClassNone,
	}
}

// Write serializa el resultado como una línea JSON en w.
//
// Devuelve el error de escritura. Efecto: E/S sobre w.
func Write(w io.Writer, r Result) error {
	return json.NewEncoder(w).Encode(r)
}

// ClassifyError traduce el texto de un error de conexión a una clase estable.
//
// Se clasifica por texto porque go-mssqldb y la pila TLS de Go no exponen
// tipos de error propios para estos casos.
func ClassifyError(err error) string {
	if err == nil {
		return ClassNone
	}
	msg := strings.ToLower(err.Error())
	switch {
	case strings.Contains(msg, "login failed"):
		return ClassLogin
	case strings.Contains(msg, "tls") || strings.Contains(msg, "handshake") || strings.Contains(msg, "certificate"):
		return ClassTLS
	case strings.Contains(msg, "deadline") || strings.Contains(msg, "timeout"):
		return ClassTimeout
	case strings.Contains(msg, "refused") || strings.Contains(msg, "no such host") || strings.Contains(msg, "reset"):
		return ClassNetwork
	default:
		return ClassOther
	}
}
