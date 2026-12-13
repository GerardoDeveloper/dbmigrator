#!/usr/bin/env python3
"""Servidor HTTPS local de actualizaciones para el spike S6.

Sirve `latest.json` y `/files/<archivo>` desde un directorio. Si el archivo `mode` del directorio de
trabajo contiene `tamper`, cambia un byte de cada descarga (para probar que la firma propia del
updater detecta la alteración aunque el TLS esté bien). Registra cada pedido en `server.log`.

Uso: s6-server.py <dir-de-archivos> <cert.pem> <key.pem> <dir-de-trabajo> [puerto]
"""
import http.server
import os
import ssl
import sys

TAMPER_OFFSET = 100


class Handler(http.server.SimpleHTTPRequestHandler):
    """Entrega archivos y aplica la alteración si el modo lo pide."""

    work_dir = "."

    def do_GET(self):
        """Atiende GET; los archivos de `/files/` pueden salir alterados."""
        mode_file = os.path.join(self.work_dir, "mode")
        tamper = os.path.exists(mode_file) and open(mode_file).read().strip() == "tamper"
        if tamper and self.path.startswith("/files/"):
            path = self.translate_path(self.path)
            data = bytearray(open(path, "rb").read())
            data[TAMPER_OFFSET] ^= 0xFF
            self.send_response(200)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(bytes(data))
            return
        super().do_GET()

    def log_message(self, fmt, *args):
        """Escribe el pedido (cliente, línea) en server.log."""
        with open(os.path.join(self.work_dir, "server.log"), "a") as log:
            log.write("%s %s\n" % (self.client_address[0], fmt % args))


def main():
    """Arranca el servidor HTTPS en 127.0.0.1."""
    root, cert, key, work = sys.argv[1:5]
    port = int(sys.argv[5]) if len(sys.argv) > 5 else 8443
    Handler.work_dir = work
    os.chdir(root)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
