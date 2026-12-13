package main

import (
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"errors"
	"strings"

	"github.com/microsoft/go-mssqldb/msdsn"

	"github.com/dbmigrator/spikes-011-go/internal/tlsresult"
)

var errPinMismatch = errors.New("la huella SHA-256 del certificado no coincide con la fijada")

// observe engancha en cfg.TLSConfig un observador del handshake y, si pinHex
// no está vacío, la verificación por huella SHA-256 del certificado hoja.
//
// Por qué: go-mssqldb no expone la versión TLS negociada; el callback
// VerifyConnection sí la recibe, y registrarla es el dato central del spike.
// La huella reemplaza la validación de cadena porque un 2008 R2 usa
// certificados SHA-1 que Go rechaza (NC-005.2). Efecto: muta cfg y res.
func observe(cfg *msdsn.Config, pinHex string, res *tlsresult.Result) {
	if cfg.TLSConfig == nil {
		return
	}
	cfg.TLSConfig.VerifyConnection = func(cs tls.ConnectionState) error {
		res.TLSVersion = tls.VersionName(cs.Version)
		res.CipherSuite = tls.CipherSuiteName(cs.CipherSuite)
		return checkPin(cs.PeerCertificates, pinHex)
	}
}

// checkPin compara el SHA-256 del certificado hoja con pinHex.
//
// Devuelve nil si pinHex está vacío (sin fijado) o coincide; errPinMismatch
// en otro caso. No tiene efectos.
func checkPin(chain []*x509.Certificate, pinHex string) error {
	if pinHex == "" {
		return nil
	}
	if len(chain) == 0 {
		return errPinMismatch
	}
	sum := sha256.Sum256(chain[0].Raw)
	if !strings.EqualFold(hex.EncodeToString(sum[:]), pinHex) {
		return errPinMismatch
	}
	return nil
}
