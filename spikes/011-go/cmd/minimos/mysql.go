package main

import (
	"context"
	"crypto/tls"
	"database/sql"
	"fmt"

	"github.com/go-sql-driver/mysql"

	"github.com/dbmigrator/spikes-011-go/internal/t003report"
)

const (
	mysqlModule     = "github.com/go-sql-driver/mysql"
	tlsLegacyName   = "dbm-legacy"
	mysqlTypesQuery = "SELECT CAST(18446744073709551615 AS UNSIGNED), CAST('12345678901234567890.123456789' AS DECIMAL(38,10))"
	// DATETIME(6) existe desde MySQL 5.6.4: se consulta aparte para no invalidar 5.5.
	mysqlFracQuery = "SELECT CAST('2026-12-13 10:20:30.123456' AS DATETIME(6))"
)

// mysqlCase es un caso de conexión: nombre y valor del parámetro `tls` del DSN.
type mysqlCase struct {
	name string
	tls  string
}

// runMySQL corre los casos de conexión y de fidelidad contra un MySQL 5.x.
//
// Devuelve una línea por caso. Registra un perfil TLS «legacy» (mínimo TLS 1.0,
// sin validar certificado) para medir la compatibilidad con 5.5/5.6.
// Efectos: abre y cierra conexiones; no modifica datos del servidor.
func runMySQL(ctx context.Context, t target) []t003report.Line {
	_ = mysql.RegisterTLSConfig(tlsLegacyName, &tls.Config{InsecureSkipVerify: true, MinVersion: tls.VersionTLS10})
	cases := []mysqlCase{{"plain", "false"}, {"tls-skip-verify", "skip-verify"}, {"tls-min10", tlsLegacyName}}
	var out []t003report.Line
	for _, c := range cases {
		out = append(out, mysqlProbe(ctx, t, c))
	}
	return out
}

// mysqlProbe abre una conexión con el caso c y comprueba versión, TLS y tipos.
//
// Errores: se devuelven dentro de la línea (OK=false), no como error Go.
// Por qué los tipos: BIGINT UNSIGNED, DECIMAL(38,10) y DATETIME(6) son los
// que se pierden si el driver pasa por float64 o por time.Time (Art. III).
func mysqlProbe(ctx context.Context, t target, c mysqlCase) t003report.Line {
	l := t003report.Line{Engine: "mysql", Driver: "go-sql-driver/mysql", DriverVersion: t003report.ModuleVersion(mysqlModule), Case: c.name}
	dsn := fmt.Sprintf("%s:%s@tcp(%s:%d)/?tls=%s&timeout=10s", t.user, t.password, t.host, t.port, c.tls)
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		l.Error = err.Error()
		return l
	}
	defer db.Close()
	if err = db.QueryRowContext(ctx, "SELECT VERSION()").Scan(&l.ServerVersion); err != nil {
		l.Error = err.Error()
		return l
	}
	l.Detail = mysqlDetail(ctx, db)
	l.OK = l.Detail["types_ok"] == "true"
	return l
}

// mysqlDetail reúne cifrado negociado y fidelidad de tipos de la conexión db.
//
// Devuelve un mapa de textos; cualquier consulta que falle se anota en el
// mapa y no aborta el caso (el spike registra, no decide).
func mysqlDetail(ctx context.Context, db *sql.DB) map[string]string {
	d := map[string]string{}
	var name, cipher string
	if err := db.QueryRowContext(ctx, "SHOW SESSION STATUS LIKE 'Ssl_cipher'").Scan(&name, &cipher); err == nil {
		d["ssl_cipher"] = cipher
	}
	var u, dec, dt string
	if err := db.QueryRowContext(ctx, mysqlTypesQuery).Scan(&u, &dec); err != nil {
		d["types_error"] = err.Error()
		return d
	}
	d["bigint_unsigned"], d["decimal"] = u, dec
	d["types_ok"] = fmt.Sprint(u == "18446744073709551615" && dec == "12345678901234567890.1234567890")
	if err := db.QueryRowContext(ctx, mysqlFracQuery).Scan(&dt); err != nil {
		d["datetime6_error"] = "sin DATETIME(6) en este servidor"
	} else {
		d["datetime6"] = dt
	}
	return d
}
