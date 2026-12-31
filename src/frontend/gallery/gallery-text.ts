// Textos de la galería de componentes (010 T016). Los propios salen de gallery.es-AR.json, que vive con la galería para
// no sumar al catálogo de la app textos que la app no muestra; las etiquetas de «Qué pasó / Por qué puede ser / Qué
// hacer» y las del layout salen del catálogo de la app, que es donde las va a leer una página. Se importan de forma
// estática, como STATIC_PROBLEM de app.ts: la galería es solo es-AR y no depende de que Transloco cargue nada.
import appCatalog from '@shared/i18n/es-AR.json';

import type { ProblemText } from '../shared-ui/molecules/problem-message/problem-message';
import galleryCatalog from './gallery.es-AR.json';

/**
 * Textos propios de la galería, del catálogo `gallery.es-AR.json`. Son solo de la galería: no se suman al catálogo de la
 * app porque la app no los muestra.
 */
export const GALLERY_TEXT = galleryCatalog;

/** Textos del layout base, del catálogo de la app. */
export const SHELL_TEXT = appCatalog.shell;

/** Problema de ejemplo con las etiquetas de §27.4 del catálogo de la app. */
export const GALLERY_PROBLEM: ProblemText = {
  title: galleryCatalog.problem.title,
  whatLabel: appCatalog.errors.labels.what,
  what: galleryCatalog.problem.what,
  whyLabel: appCatalog.errors.labels.why,
  why: galleryCatalog.problem.why,
  actionLabel: appCatalog.errors.labels.action,
  action: galleryCatalog.problem.action,
};
