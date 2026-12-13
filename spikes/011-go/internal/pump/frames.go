package pump

import (
	"bufio"
	"encoding/binary"
	"io"
)

// Etiquetas de celda del marco de la ruta mixta.
const (
	tagNull  byte = 0
	tagText  byte = 1
	tagBytes byte = 2
	// frameHeader es el tamaño de la cabecera: longitud (4) + cantidad de filas (4).
	frameHeader = 8
	writerBuf   = 256 << 10
)

// EmitFrames escribe en w los lotes de in como marcos con prefijo de longitud.
//
// Formato de un marco (little-endian): u32 longitud del cuerpo | u32 filas |
// por fila y por columna: u8 etiqueta, y si no es NULL, u32 longitud + bytes.
// Devuelve la cantidad de filas escritas. Respeta ctx vía el cierre de in.
// Por qué este formato: es el mínimo que conserva NULL y binarios sin pasar por
// flotante; el protocolo real (Protobuf, NC-011.4) costará algo más.
func EmitFrames(w io.Writer, t Table, in <-chan Batch) (int64, error) {
	bw := bufio.NewWriterSize(w, writerBuf)
	var total int64
	var buf []byte
	for b := range in {
		buf = encodeBatch(buf[:0], t, b)
		if _, err := bw.Write(buf); err != nil {
			return total, err
		}
		total += int64(len(b.Rows))
	}
	return total, bw.Flush()
}

// encodeBatch serializa un lote como un marco completo y lo agrega a dst.
func encodeBatch(dst []byte, t Table, b Batch) []byte {
	start := len(dst)
	dst = append(dst, make([]byte, frameHeader)...)
	for _, row := range b.Rows {
		for i, c := range t.Cols {
			dst = appendCell(dst, c.Kind, row[i])
		}
	}
	binary.LittleEndian.PutUint32(dst[start:], uint32(len(dst)-start-4))
	binary.LittleEndian.PutUint32(dst[start+4:], uint32(len(b.Rows)))
	return dst
}

// appendCell agrega una celda con su etiqueta y longitud.
func appendCell(dst []byte, kind Kind, v any) []byte {
	if raw, ok := v.([]byte); ok && kind == KindBytes {
		return appendLen(append(dst, tagBytes), raw)
	}
	lenAt := len(dst) + 1
	dst = append(dst, tagText, 0, 0, 0, 0)
	out, ok := AppendText(dst, kind, v)
	if !ok {
		return append(dst[:lenAt-1], tagNull)
	}
	binary.LittleEndian.PutUint32(out[lenAt:], uint32(len(out)-lenAt-4))
	return out
}

// appendLen agrega u32 longitud y los bytes de raw.
func appendLen(dst, raw []byte) []byte {
	dst = binary.LittleEndian.AppendUint32(dst, uint32(len(raw)))
	return append(dst, raw...)
}
