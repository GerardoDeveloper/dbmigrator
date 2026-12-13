// Package t003report define el formato de resultado del spike T003
// (esquema «dbm-spike-t003/v1»): una línea JSON por caso de compatibilidad
// de un driver Go contra una versión concreta de un motor.
package t003report

import (
	"encoding/json"
	"io"
	"runtime/debug"
)

// SchemaID identifica la versión del formato de resultado.
const SchemaID = "dbm-spike-t003/v1"

// Line es el resultado de un caso. No contiene secretos.
type Line struct {
	Schema        string            `json:"schema"`
	Engine        string            `json:"engine"`
	Driver        string            `json:"driver"`
	DriverVersion string            `json:"driver_version"`
	Godebug       string            `json:"godebug,omitempty"`
	ServerVersion string            `json:"server_version,omitempty"`
	Case          string            `json:"case"`
	OK            bool              `json:"ok"`
	Detail        map[string]string `json:"detail,omitempty"`
	Error         string            `json:"error,omitempty"`
}

// Write serializa l como una línea JSON en w.
//
// Devuelve el error de escritura. Efecto: E/S sobre w. Completa Schema si
// está vacío para que ningún llamador lo olvide.
func Write(w io.Writer, l Line) error {
	if l.Schema == "" {
		l.Schema = SchemaID
	}
	return json.NewEncoder(w).Encode(l)
}

// ModuleVersion devuelve la versión con la que se compiló el módulo path.
//
// Se lee de la información de compilación para que el resultado diga la
// versión REAL del `go.mod` y no una constante que se pueda desactualizar.
// Devuelve «desconocida» si el módulo no está en el binario. Sin efectos.
func ModuleVersion(path string) string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "desconocida"
	}
	for _, dep := range info.Deps {
		if dep.Path == path {
			return dep.Version
		}
	}
	return "desconocida"
}
