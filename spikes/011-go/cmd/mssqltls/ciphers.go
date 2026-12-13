package main

import (
	"crypto/tls"

	"github.com/microsoft/go-mssqldb/msdsn"
)

// Modos del flag -ciphers.
const (
	ciphersDefault  = "default"
	ciphersExplicit = "explicit"
)

// applyCiphers fija, por conexión, la lista de suites ofrecidas en el handshake.
//
// En modo `explicit` ofrece las suites seguras de Go (que incluyen las de
// intercambio de clave RSA con AES-CBC-SHA) más 3DES, que un SQL Server 2008 R2
// sin parches puede ser lo único que acepte. Hipótesis del spike: fijar la lista
// evitaría el GODEBUG `tlsrsakex`. RESULTADO MEDIDO: NO alcanza (el servidor
// TLS 1.0 + AES128-SHA sigue cerrando con EOF); se conserva solo como caso
// negativo documentado en el ADR-0011. Efecto: muta cfg.TLSConfig.
func applyCiphers(cfg *msdsn.Config, mode string) {
	if cfg.TLSConfig == nil || mode != ciphersExplicit {
		return
	}
	var ids []uint16
	for _, s := range tls.CipherSuites() {
		ids = append(ids, s.ID)
	}
	ids = append(ids, tls.TLS_RSA_WITH_3DES_EDE_CBC_SHA)
	cfg.TLSConfig.CipherSuites = ids
}
