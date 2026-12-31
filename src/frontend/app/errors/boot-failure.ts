// Aviso de arranque fallido (001 T014). Se dibuja con el DOM y sin Angular, porque cuando hace falta Angular no llegó a
// dibujar la raíz o la dejó a medias. Los textos salen del catálogo es-AR importado de forma estática: no dependen de
// que Transloco ni el trozo del catálogo hayan cargado. Los estilos son clases de styles.css, que el navegador carga
// aparte del JavaScript.
import catalog from '@shared/i18n/es-AR.json';

/** Clase del aviso: marca que ya se dibujó, para no dibujarlo dos veces. */
export const BOOT_FAILURE_CLASS = 'dbm-boot-failure';

/**
 * Reemplaza la página por el aviso de arranque fallido, con «Qué pasó / Por qué puede ser / Qué hacer».
 *
 * Por qué reemplaza en vez de sumar: una interfaz que arrancó a medias puede mostrar estados falsos; es más seguro
 * dejarla fuera de la vista y pedir que se vuelva a abrir. Idempotente: si el aviso ya está, no hace nada.
 *
 * @param doc - Documento de la ventana.
 * @returns `true` si lo dibujó ahora; `false` si ya estaba.
 */
export function showBootFailure(doc: Document): boolean {
  if (doc.querySelector(`.${BOOT_FAILURE_CLASS}`) !== null) {
    return false;
  }
  const text = catalog.errors.boot;
  const labels = catalog.errors.labels;
  const main = doc.createElement('main');
  const alert = doc.createElement('div');
  alert.className = BOOT_FAILURE_CLASS;
  alert.setAttribute('role', 'alert');
  const title = doc.createElement('h1');
  title.textContent = text.title;
  const parts = doc.createElement('dl');
  parts.append(
    ...term(doc, labels.what, text.what),
    ...term(doc, labels.why, text.why),
    ...term(doc, labels.action, text.action),
  );
  alert.append(title, parts);
  main.append(alert);
  doc.body.replaceChildren(main);
  return true;
}

/**
 * Crea un par término/descripción con `textContent` (nunca HTML).
 *
 * @param doc - Documento.
 * @param label - Término.
 * @param value - Descripción.
 * @returns Los dos elementos.
 */
function term(doc: Document, label: string, value: string): [HTMLElement, HTMLElement] {
  const dt = doc.createElement('dt');
  dt.textContent = label;
  const dd = doc.createElement('dd');
  dd.textContent = value;
  return [dt, dd];
}
