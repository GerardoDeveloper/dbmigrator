//! Backend con `krilla` 0.8: traduce las operaciones de `layout` a un PDF con tipografías
//! incrustadas (subconjunto de glifos).

use crate::layout::{Op, PAGE_H, PAGE_W};
use crate::Fonts;
use krilla::color::rgb;
use krilla::geom::{PathBuilder, Point, Rect};
use krilla::metadata::Metadata;
use krilla::num::NormalizedF32;
use krilla::page::PageSettings;
use krilla::paint::{Fill, FillRule};
use krilla::text::{Font, TextDirection};
use krilla::Document;
use std::sync::Arc;

/// Relleno sólido RGB opaco.
fn solid(rgb_value: [u8; 3]) -> Fill {
    Fill {
        paint: rgb::Color::new(rgb_value[0], rgb_value[1], rgb_value[2]).into(),
        opacity: NormalizedF32::ONE,
        rule: FillRule::default(),
    }
}

/// Genera el PDF.
///
/// # Parámetros
/// - `pages`: páginas ya maquetadas.
/// - `fonts`: bytes de la tipografía normal y negrita.
/// - `title`: título del documento (metadatos).
///
/// # Errores
/// Cadena con el motivo si la fuente no parsea o `krilla` falla al serializar.
pub fn render(pages: &[Vec<Op>], fonts: &Fonts, title: &str) -> Result<Vec<u8>, String> {
    let regular = Font::new(Arc::new(fonts.regular.clone()).into(), 0).ok_or("fuente normal inválida")?;
    let bold = Font::new(Arc::new(fonts.bold.clone()).into(), 0).ok_or("fuente negrita inválida")?;
    let mut document = Document::new();
    document.set_metadata(Metadata::new().title(title.to_string()).creator("DBMigrator-spike/0.0".to_string()));
    for ops in pages {
        let mut page = document.start_page_with(PageSettings::from_wh(PAGE_W, PAGE_H).ok_or("tamaño inválido")?);
        let mut surface = page.surface();
        for op in ops {
            match op {
                Op::Rect { x, y, w, h, rgb: color } => {
                    let mut builder = PathBuilder::new();
                    builder.push_rect(Rect::from_xywh(*x, *y, *w, *h).ok_or("rectángulo inválido")?);
                    surface.set_fill(Some(solid(*color)));
                    surface.draw_path(&builder.finish().ok_or("trazo vacío")?);
                }
                Op::Text { x, y, size, bold: is_bold, rgb: color, text } => {
                    surface.set_fill(Some(solid(*color)));
                    let font = if *is_bold { bold.clone() } else { regular.clone() };
                    surface.draw_text(Point::from_xy(*x, *y), font, *size, text, false, TextDirection::Auto);
                }
            }
        }
        surface.finish();
        page.finish();
    }
    document.finish().map_err(|e| format!("{e:?}"))
}
