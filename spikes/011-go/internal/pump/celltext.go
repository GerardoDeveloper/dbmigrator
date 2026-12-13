package pump

import (
	"strconv"
	"time"
)

// Formatos de fecha que PostgreSQL acepta como texto, con la precisión del origen.
const (
	layoutTimestamp = "2006-01-02 15:04:05.000"
	layoutDate      = "2006-01-02"
)

// AppendText agrega a dst la forma textual canónica de v según su categoría.
//
// Devuelve dst extendido y false si v es NULL. Por qué texto: enteros como
// decimal, decimales tal cual los entrega el driver y fechas sin zona evitan
// pasar por flotante o por zona horaria (Art. III). Los binarios no pasan por
// acá (viajan crudos). Sin efectos más que escribir en dst.
func AppendText(dst []byte, kind Kind, v any) ([]byte, bool) {
	switch x := v.(type) {
	case nil:
		return dst, false
	case int64:
		return strconv.AppendInt(dst, x, 10), true
	case float64:
		return strconv.AppendFloat(dst, x, 'g', -1, 64), true
	case bool:
		return strconv.AppendBool(dst, x), true
	case string:
		return append(dst, x...), true
	case []byte:
		return append(dst, x...), true
	case time.Time:
		if kind == KindDate {
			return x.AppendFormat(dst, layoutDate), true
		}
		return x.AppendFormat(dst, layoutTimestamp), true
	}
	return dst, false
}

// AppendCopyEscaped agrega s a dst escapado para el formato texto de COPY.
//
// Escapa barra invertida, tabulación, salto de línea y retorno de carro: los
// únicos bytes que rompen el formato de columnas/filas. No toca el resto.
func AppendCopyEscaped(dst, s []byte) []byte {
	for _, b := range s {
		switch b {
		case '\\':
			dst = append(dst, '\\', '\\')
		case '\t':
			dst = append(dst, '\\', 't')
		case '\n':
			dst = append(dst, '\\', 'n')
		case '\r':
			dst = append(dst, '\\', 'r')
		default:
			dst = append(dst, b)
		}
	}
	return dst
}
