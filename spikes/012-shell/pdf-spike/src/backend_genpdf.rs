//! Backend con `genpdf` 0.2: maqueta por sí misma (tablas y paginación incluidas); no usa `layout`.

use crate::model::Report;
use crate::Fonts;
use genpdf::elements::{FrameCellDecorator, Paragraph, TableLayout};
use genpdf::fonts::{FontData, FontFamily};
use genpdf::style::Style;
use genpdf::{Document, Element, Margins, PaperSize, SimplePageDecorator};

const BODY_SIZE: u8 = 8;
const TITLE_SIZE: u8 = 16;
const MARGIN_MM: i32 = 15;

/// Genera el PDF con la maquetación propia de `genpdf`.
///
/// # Parámetros
/// - `report`: modelo del reporte.
/// - `fonts`: bytes de la tipografía normal y negrita (cursiva = normal).
///
/// # Errores
/// Cadena con el motivo si la fuente no parsea o el render falla.
pub fn render(report: &Report, fonts: &Fonts) -> Result<Vec<u8>, String> {
    let load = |bytes: &Vec<u8>| FontData::new(bytes.clone(), None).map_err(|e| e.to_string());
    let family = FontFamily { regular: load(&fonts.regular)?, bold: load(&fonts.bold)?,
                              italic: load(&fonts.regular)?, bold_italic: load(&fonts.bold)? };
    let mut doc = Document::new(family);
    doc.set_title(report.title.clone());
    doc.set_paper_size(PaperSize::A4);
    doc.set_font_size(BODY_SIZE);
    let mut decorator = SimplePageDecorator::new();
    decorator.set_margins(Margins::all(MARGIN_MM));
    decorator.set_header(|page| Paragraph::new(format!("DBMigrator · Informe de migración — Página {page}")).styled(Style::new().with_font_size(7)));
    doc.set_page_decorator(decorator);
    doc.push(Paragraph::new(report.title.clone()).styled(Style::new().bold().with_font_size(TITLE_SIZE)));
    doc.push(Paragraph::new(report.subtitle.clone()));
    for section in &report.sections {
        doc.push(Paragraph::new(section.title.clone()).styled(Style::new().bold().with_font_size(12)));
        let weights: Vec<usize> = section.columns.iter().map(|c| (c.weight * 10.0) as usize).collect();
        let mut table = TableLayout::new(weights);
        table.set_cell_decorator(FrameCellDecorator::new(true, true, false));
        let mut header = table.row();
        for column in &section.columns {
            header = header.element(Paragraph::new(column.label.clone()).styled(Style::new().bold()).padded(1));
        }
        header.push().map_err(|e| e.to_string())?;
        for row in &section.rows {
            let mut line = table.row();
            for cell in row {
                line = line.element(Paragraph::new(cell.clone()).padded(1));
            }
            line.push().map_err(|e| e.to_string())?;
        }
        doc.push(table);
    }
    let mut out = Vec::new();
    doc.render(&mut out).map_err(|e| e.to_string())?;
    Ok(out)
}
