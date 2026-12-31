// Traductor de mensajes ICU para Transloco (010 T002, NC-010.4). Reemplaza al complemento de MessageFormat de Transloco
// (`@jsverse/transloco-messageformat`), que compila cada mensaje con `new Function` (`@messageformat/core` 3.4.1,
// `MessageFormat.compile`) y por eso exige `unsafe-eval` en la CSP. `intl-messageformat`, el formateador que NC-010.4
// fija para `core`, interpreta el árbol del mensaje sin evaluar código: misma sintaxis ICU y el mismo resultado en la UI
// y en los reportes.
import { Injectable, inject } from '@angular/core';
import { TRANSLOCO_CONFIG, type TranslocoTranspiler, type TranspileParams } from '@jsverse/transloco';
import { IntlMessageFormat, type PrimitiveType } from 'intl-messageformat';

/**
 * Convierte los parámetros de Transloco en valores de un mensaje ICU.
 *
 * @param params - Parámetros recibidos (pueden faltar).
 * @returns Los mismos valores, ya comprobados.
 * @throws {TypeError} Si un parámetro no es primitivo (texto, número, `bigint`, booleano, `null`, `undefined` o `Date`):
 *   un objeto se mostraría como «[object Object]» y esconde un error del que llama.
 * Complejidad: O(p); p = parámetros.
 */
export function toMessageValues(params: Readonly<Record<string, unknown>> | undefined): Record<string, PrimitiveType> {
  // Sin prototipo: intl-messageformat busca cada argumento con `in`, así que un objeto común haría que un faltante
  // llamado `constructor` tomara la función de Object.prototype y que `__proto__` cambiara el prototipo en vez de
  // guardarse como valor.
  const values: Record<string, PrimitiveType> = Object.create(null) as Record<string, PrimitiveType>;
  for (const [name, value] of Object.entries(params ?? {})) {
    if (!isPrimitive(value)) {
      throw new TypeError(`El parámetro ${name} del mensaje no es un valor primitivo`);
    }
    values[name] = value;
  }
  return values;
}

/**
 * Indica si un valor se puede pasar a un mensaje ICU.
 *
 * @param value - Valor a revisar.
 * @returns `true` si es primitivo o una fecha.
 */
function isPrimitive(value: unknown): value is PrimitiveType {
  return value === null || value instanceof Date || (typeof value !== 'object' && typeof value !== 'function');
}

/**
 * Traductor ICU de Transloco sobre `intl-messageformat`.
 *
 * Patrón: Adapter, porque adapta `intl-messageformat` al puerto `TranslocoTranspiler` de Transloco.
 * Contrato: un valor de texto se formatea como mensaje ICU con el idioma activo; cualquier otro valor (un objeto de
 * claves anidadas) vuelve sin cambios. Las etiquetas tipo XML se tratan como texto (`ignoreTag`): el catálogo no lleva
 * HTML. Un mensaje mal escrito o un parámetro faltante lanzan el error de `intl-messageformat`, sin tragarlo.
 * Memoria: cachea un formateador por mensaje del idioma activo; el tope es la cantidad de mensajes del catálogo, y la
 * caché se vacía al cambiar de idioma.
 */
@Injectable()
export class IcuTranspiler implements TranslocoTranspiler {
  private locale = inject(TRANSLOCO_CONFIG).defaultLang;
  private readonly cache = new Map<string, IntlMessageFormat>();

  /**
   * Formatea un valor del catálogo.
   *
   * Contrato: un valor que no es texto (un objeto de claves anidadas) vuelve sin cambios.
   * Porqué se unen las partes: con valores primitivos, todas las partes son texto y el resultado es el mensaje sin
   * conversiones forzadas.
   *
   * @param transpileParams - Valor y parámetros que pasa Transloco.
   * @returns El texto formateado, o el valor original si no es texto.
   * @throws {Error} Si el mensaje está mal escrito (lo lanza `formatterFor`) o si falta un parámetro del mensaje. No
   *   se traga el error: un mensaje roto falla a la vista, en vez de mostrar texto a medias.
   * Complejidad: O(m + p); m = largo del mensaje, p = parámetros.
   */
  transpile({ value, params }: TranspileParams): unknown {
    if (typeof value !== 'string') {
      return value;
    }
    // Con valores primitivos todas las partes son texto: unirlas da el mensaje sin convertir tipos a la fuerza.
    const parts = this.formatterFor(value).formatToParts<never>(toMessageValues(params));
    return parts.map((part) => part.value).join('');
  }

  /**
   * Cambia el idioma de formato y vacía la caché.
   *
   * Porqué vaciar: cada formateador guarda el idioma con el que se creó. Sin vaciar, un mensaje en caché daría el
   * formato del idioma viejo (por ejemplo, separadores de miles).
   * Efectos: cambia `locale` y borra la caché; el próximo `transpile` crea los formateadores de nuevo.
   *
   * @param lang - Idioma nuevo (etiqueta BCP 47, como `es-AR`).
   */
  onLangChanged(lang: string): void {
    this.locale = lang;
    this.cache.clear();
  }

  /**
   * Devuelve el formateador de un mensaje, creándolo la primera vez.
   *
   * Porqué caché: crear el formateador analiza el mensaje, y la pantalla lo pide en cada dibujo. La clave es
   * el texto del mensaje, así que el tope es la cantidad de mensajes distintos del catálogo, no de llamadas.
   * Efectos: escribe en la caché si el mensaje es nuevo. No hace E/S.
   *
   * @param message - Mensaje ICU.
   * @returns El formateador para el idioma activo.
   * @throws {Error} Si el mensaje ICU está mal escrito: `intl-messageformat` lo rechaza al crear el formateador, y no se
   *   guarda en la caché.
   * Complejidad: O(1) promedio por búsqueda; memoria O(m); m = mensajes distintos usados del catálogo.
   */
  private formatterFor(message: string): IntlMessageFormat {
    let formatter = this.cache.get(message);
    if (formatter === undefined) {
      formatter = new IntlMessageFormat(message, this.locale, undefined, { ignoreTag: true });
      this.cache.set(message, formatter);
    }
    return formatter;
  }
}
