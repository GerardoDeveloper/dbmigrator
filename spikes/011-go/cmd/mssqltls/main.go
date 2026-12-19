// Command mssqltls es el binario Go mínimo del spike T001: abre una conexión
// a SQL Server con go-mssqldb, registra qué versión de TLS y qué suite se
// negociaron y escribe una línea JSON (esquema «dbm-spike-t001/v1»).
//
// La contraseña se lee solo de la variable SPIKE_MSSQL_PASSWORD: nunca por
// argv, para respetar la regla de secretos (Art. V).
package main

import (
	"context"
	"database/sql"
	"flag"
	"fmt"
	"os"
	"time"

	mssql "github.com/microsoft/go-mssqldb"
	"github.com/microsoft/go-mssqldb/msdsn"

	"github.com/dbmigrator/spikes-011-go/internal/tlsresult"
)

const (
	passwordEnv    = "SPIKE_MSSQL_PASSWORD"
	defaultPort    = 1433
	defaultTimeout = 20 * time.Second
	exitUsage      = 2
	exitFailed     = 1
	exitReport     = 3 // no se pudo escribir el resultado: la medición se perdería
)

// options agrupa los parámetros de una corrida.
type options struct {
	caseName string
	host     string
	user     string
	tlsMin   string
	pinHex   string
	port     int
	encrypt  string
	ciphers  string
}

// parseOptions lee los flags de args.
//
// Devuelve las opciones o el error de uso. No toca el entorno salvo flag.
func parseOptions(args []string) (options, error) {
	var o options
	fs := flag.NewFlagSet("mssqltls", flag.ContinueOnError)
	fs.StringVar(&o.caseName, "case", "go-default", "nombre del caso en el resultado")
	fs.StringVar(&o.host, "host", "127.0.0.1", "servidor")
	fs.IntVar(&o.port, "port", defaultPort, "puerto TCP")
	fs.StringVar(&o.user, "user", "sa", "usuario SQL")
	fs.StringVar(&o.tlsMin, "tlsmin", "1.2", "TLS mínimo: 1.0, 1.1, 1.2 o 1.3")
	fs.StringVar(&o.encrypt, "encrypt", "true", "true, false, disable o strict")
	fs.StringVar(&o.ciphers, "ciphers", ciphersDefault, "default o explicit (suites RSA-kex y 3DES por conexión, sin GODEBUG)")
	fs.StringVar(&o.pinHex, "pin", "", "huella SHA-256 (hex) del certificado a fijar; vacío = confiar sin validar")
	if err := fs.Parse(args); err != nil {
		return o, err
	}
	return o, nil
}

// buildConfig arma la configuración del driver desde las opciones.
//
// El certificado no se valida por cadena: el spike mide el handshake, no la
// confianza (la huella fijada, NC-005.2, se verifica aparte con -pin).
func buildConfig(o options, password string) (msdsn.Config, error) {
	dsn := fmt.Sprintf(
		"sqlserver://%s:%s@%s:%d?encrypt=%s&TrustServerCertificate=true&tlsmin=%s&connection+timeout=15",
		o.user, password, o.host, o.port, o.encrypt, o.tlsMin,
	)
	return msdsn.Parse(dsn)
}

// run abre la conexión, consulta versión y TDS y completa res.
//
// Efectos: una conexión de red al servidor; se cierra al volver.
func run(ctx context.Context, cfg msdsn.Config, res *tlsresult.Result) error {
	db := sql.OpenDB(mssql.NewConnectorConfig(cfg))
	defer db.Close()
	if err := db.QueryRowContext(ctx, "SELECT @@VERSION").Scan(&res.ServerVersion); err != nil {
		return err
	}
	var tds string
	const q = "SELECT CONVERT(varchar(10), CONVERT(varbinary(4), protocol_version), 1) FROM sys.dm_exec_connections WHERE session_id = @@SPID"
	if err := db.QueryRowContext(ctx, q).Scan(&tds); err == nil {
		res.TDSVersion = tds
	}
	return nil
}

// main ejecuta un intento y sale con 0 si conectó, 1 si no, 2 por uso.
func main() {
	o, err := parseOptions(os.Args[1:])
	if err != nil {
		os.Exit(exitUsage)
	}
	res := tlsresult.NewGoResult(o.caseName)
	res.TLSMin = o.tlsMin
	res.Godebug = os.Getenv("GODEBUG")
	cfg, err := buildConfig(o, os.Getenv(passwordEnv))
	if err != nil {
		res.ErrorClass, res.Error = tlsresult.ClassOther, "dsn: "+err.Error()
		writeResult(res)
		os.Exit(exitUsage)
	}
	applyCiphers(&cfg, o.ciphers)
	observe(&cfg, o.pinHex, &res)
	ctx, cancel := context.WithTimeout(context.Background(), defaultTimeout)
	defer cancel()
	start := time.Now()
	err = run(ctx, cfg, &res)
	res.ElapsedMs = time.Since(start).Milliseconds()
	res.OK = err == nil
	if err != nil {
		res.ErrorClass, res.Error = tlsresult.ClassifyError(err), err.Error()
	}
	writeResult(res)
	if err != nil {
		os.Exit(exitFailed)
	}
}

// writeResult escribe res como una línea JSON en stdout.
//
// Errores: si la escritura falla, avisa por stderr y sale con exitReport,
// porque un intento sin su línea de resultado se confundiría con uno que no
// corrió (antes el error se descartaba con `_ =`).
func writeResult(res tlsresult.Result) {
	if err := tlsresult.Write(os.Stdout, res); err != nil {
		fmt.Fprintln(os.Stderr, "mssqltls: no pude escribir el resultado:", err)
		os.Exit(exitReport)
	}
}
