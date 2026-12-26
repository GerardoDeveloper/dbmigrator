//! Backend con `printpdf` 0.13 (modo manual por operaciones; sin la función `html`).

use crate::layout::{Op, PAGE_H, PAGE_W};
use crate::Fonts;
use printpdf::{
    Color, Mm, Op as PdfOp, PaintMode, ParsedFont, PdfDocument, PdfFontHandle, PdfPage, PdfSaveOptions,
    Point, Pt, Rect as PdfRect, Rgb, TextItem,
};

const MM_PER_PT: f32 = 25.4 / 72.0;

/// Color RGB de 0 a 1 para printpdf.
fn color(c: [u8; 3]) -> Color {
    Color::Rgb(Rgb::new(f32::from(c[0]) / 255.0, f32::from(c[1]) / 255.0, f32::from(c[2]) / 255.0, None))
}

/// Genera el PDF con printpdf.
///
/// # Parámetros
/// - `pages`: páginas ya maquetadas (origen arriba a la izquierda).
/// - `fonts`: bytes de la tipografía normal y negrita.
/// - `title`: título del documento.
///
/// # Errores
/// Cadena con el motivo si la fuente no parsea.
pub fn render(pages: &[Vec<Op>], fonts: &Fonts, title: &str) -> Result<Vec<u8>, String> {
    let mut doc = PdfDocument::new(title);
    let mut warnings = Vec::new();
    let regular = ParsedFont::from_bytes(&fonts.regular, 0, &mut warnings).ok_or("fuente normal inválida")?;
    let bold = ParsedFont::from_bytes(&fonts.bold, 0, &mut warnings).ok_or("fuente negrita inválida")?;
    let regular_id = doc.add_font(&regular);
    let bold_id = doc.add_font(&bold);
    let mut pdf_pages = Vec::with_capacity(pages.len());
    for ops in pages {
        let mut out: Vec<PdfOp> = Vec::with_capacity(ops.len() * 5);
        for op in ops {
            match op {
                Op::Rect { x, y, w, h, rgb } => {
                    out.push(PdfOp::SetFillColor { col: color(*rgb) });
                    out.push(PdfOp::DrawRectangle { rectangle: PdfRect {
                        x: Pt(*x), y: Pt(PAGE_H - y - h), width: Pt(*w), height: Pt(*h),
                        mode: Some(PaintMode::Fill), winding_order: None } });
                }
                Op::Text { x, y, size, bold: is_bold, rgb, text } => {
                    let id = if *is_bold { bold_id.clone() } else { regular_id.clone() };
                    out.push(PdfOp::SetFillColor { col: color(*rgb) });
                    out.push(PdfOp::StartTextSection);
                    out.push(PdfOp::SetFont { font: PdfFontHandle::External(id), size: Pt(*size) });
                    out.push(PdfOp::SetTextCursor { pos: Point { x: Pt(*x), y: Pt(PAGE_H - y) } });
                    out.push(PdfOp::ShowText { items: vec![TextItem::Text(text.clone())] });
                    out.push(PdfOp::EndTextSection);
                }
            }
        }
        pdf_pages.push(PdfPage::new(Mm(PAGE_W * MM_PER_PT), Mm(PAGE_H * MM_PER_PT), out));
    }
    Ok(doc.with_pages(pdf_pages).save(&PdfSaveOptions::default(), &mut Vec::new()))
}
