//! Maquetación independiente de la crate de PDF: convierte el reporte en páginas A4 de operaciones
//! de dibujo simples (texto, rectángulos). Cada backend solo traduce esas operaciones.
//!
//! Coordenadas en puntos, origen arriba a la izquierda, `y` hacia abajo (línea base para el texto).

use crate::model::{Column, Report, Section};
use std::collections::HashMap;

pub const PAGE_W: f32 = 595.276;
pub const PAGE_H: f32 = 841.89;
const MARGIN: f32 = 42.0;
const BODY_SIZE: f32 = 8.0;
const LINE_H: f32 = 10.5;
const PAD: f32 = 3.0;
const TITLE_SIZE: f32 = 16.0;
const HEADER_FOOTER_SIZE: f32 = 7.5;
const GRAY_HEADER: [u8; 3] = [221, 227, 235];
const GRAY_ZEBRA: [u8; 3] = [243, 245, 248];
const BLACK: [u8; 3] = [0, 0, 0];
const MUTED: [u8; 3] = [90, 90, 90];

/// Operación de dibujo.
#[derive(Clone)]
pub enum Op {
    Text { x: f32, y: f32, size: f32, bold: bool, rgb: [u8; 3], text: String },
    Rect { x: f32, y: f32, w: f32, h: f32, rgb: [u8; 3] },
}

/// Medidor de texto basado en las métricas reales de la tipografía (avances por glifo).
pub struct Metrics<'a> {
    face: ttf_parser::Face<'a>,
    cache: HashMap<char, f32>,
}

impl<'a> Metrics<'a> {
    /// Crea el medidor para una tipografía TrueType.
    ///
    /// # Errores
    /// Devuelve error si los bytes no son una fuente válida.
    pub fn new(bytes: &'a [u8]) -> Result<Self, String> {
        let face = ttf_parser::Face::parse(bytes, 0).map_err(|e| e.to_string())?;
        Ok(Self { face, cache: HashMap::new() })
    }

    /// Ancho en puntos de `text` con `size` (sin kerning: alcanza para tablas).
    pub fn width(&mut self, text: &str, size: f32) -> f32 {
        let units = f32::from(self.face.units_per_em());
        let total: f32 = text.chars().map(|c| self.advance(c)).sum();
        total / units * size
    }

    fn advance(&mut self, c: char) -> f32 {
        let face = &self.face;
        *self.cache.entry(c).or_insert_with(|| {
            face.glyph_index(c).and_then(|g| face.glyph_hor_advance(g)).map_or(0.0, f32::from)
        })
    }
}

/// Parte `text` en líneas que entran en `max_w` (corte por palabras; las palabras más largas que
/// la celda se cortan por carácter).
pub fn wrap(text: &str, max_w: f32, metrics: &mut Metrics<'_>) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        let candidate = if current.is_empty() { word.to_string() } else { format!("{current} {word}") };
        if metrics.width(&candidate, BODY_SIZE) <= max_w {
            current = candidate;
            continue;
        }
        if !current.is_empty() {
            lines.push(std::mem::take(&mut current));
        }
        current = push_long_word(word, max_w, metrics, &mut lines);
    }
    lines.push(current);
    lines
}

/// Corta una palabra que no entra en una línea; devuelve el resto que queda abierto.
fn push_long_word(word: &str, max_w: f32, metrics: &mut Metrics<'_>, lines: &mut Vec<String>) -> String {
    let mut piece = String::new();
    for c in word.chars() {
        let mut next = piece.clone();
        next.push(c);
        if metrics.width(&next, BODY_SIZE) > max_w && !piece.is_empty() {
            lines.push(std::mem::take(&mut piece));
        }
        piece.push(c);
    }
    piece
}

/// Estado de la paginación mientras se arma el documento.
struct Cursor {
    pages: Vec<Vec<Op>>,
    y: f32,
}

impl Cursor {
    fn ops(&mut self) -> &mut Vec<Op> {
        self.pages.last_mut().expect("siempre hay una página")
    }
    fn new_page(&mut self) {
        self.pages.push(Vec::new());
        self.y = MARGIN + 14.0;
    }
}

/// Anchos de columna en puntos según sus pesos.
fn column_widths(columns: &[Column]) -> Vec<f32> {
    let total: f32 = columns.iter().map(|c| c.weight).sum();
    let usable = PAGE_W - 2.0 * MARGIN;
    columns.iter().map(|c| usable * c.weight / total).collect()
}

/// Dibuja una fila (encabezado o dato) en el cursor; avanza `y`. Devuelve la altura usada.
fn draw_row(cursor: &mut Cursor, cells: &[Vec<String>], cols: &[(f32, bool)], shade: Option<[u8; 3]>) {
    let lines = cells.iter().map(Vec::len).max().unwrap_or(1) as f32;
    let height = lines * LINE_H + 2.0 * PAD;
    let y0 = cursor.y;
    if let Some(rgb) = shade {
        cursor.ops().push(Op::Rect { x: MARGIN, y: y0, w: PAGE_W - 2.0 * MARGIN, h: height, rgb });
    }
    let bold = shade == Some(GRAY_HEADER);
    let mut x = MARGIN;
    for (cell, (w, _right)) in cells.iter().zip(cols) {
        for (i, line) in cell.iter().enumerate() {
            let y = y0 + PAD + LINE_H * (i as f32 + 1.0) - 2.0;
            cursor.ops().push(Op::Text { x: x + PAD, y, size: BODY_SIZE, bold, rgb: BLACK, text: line.clone() });
        }
        x += w;
    }
    cursor.y += height;
}

/// Alinea a la derecha las líneas de las columnas numéricas ajustando `x` (post-proceso simple).
fn right_align(ops: &mut [Op], start: usize, cols: &[(f32, bool)], metrics: &mut Metrics<'_>) {
    let mut edges = Vec::new();
    let mut x = MARGIN;
    for (w, right) in cols {
        edges.push((x, x + w, *right));
        x += w;
    }
    for op in ops[start..].iter_mut() {
        if let Op::Text { x, size, bold: false, text, .. } = op {
            if let Some(&(_, right_edge, true)) = edges.iter().find(|(l, r, _)| *x >= l + PAD - 0.01 && *x <= *r) {
                *x = right_edge - PAD - metrics.width(text, *size);
            }
        }
    }
}

/// Dispone una sección completa: título, encabezado repetido en cada página y filas con cebra.
fn layout_section(cursor: &mut Cursor, section: &Section, metrics: &mut Metrics<'_>) {
    let widths = column_widths(&section.columns);
    let cols: Vec<(f32, bool)> = widths.iter().zip(&section.columns).map(|(w, c)| (*w, c.align_right)).collect();
    let header: Vec<Vec<String>> = section.columns.iter().map(|c| vec![c.label.clone()]).collect();
    let limit = PAGE_H - MARGIN - 14.0;
    cursor.y += 10.0;
    let title_y = cursor.y + 12.0;
    cursor.ops().push(Op::Text { x: MARGIN, y: title_y, size: 12.0, bold: true, rgb: BLACK, text: section.title.clone() });
    cursor.y += 20.0;
    draw_row(cursor, &header, &cols, Some(GRAY_HEADER));
    for (n, row) in section.rows.iter().enumerate() {
        let cells: Vec<Vec<String>> = row.iter().zip(&widths).map(|(t, w)| wrap(t, w - 2.0 * PAD, metrics)).collect();
        let height = cells.iter().map(Vec::len).max().unwrap_or(1) as f32 * LINE_H + 2.0 * PAD;
        if cursor.y + height > limit {
            cursor.new_page();
            draw_row(cursor, &header, &cols, Some(GRAY_HEADER));
        }
        let start = cursor.ops().len();
        draw_row(cursor, &cells, &cols, if n % 2 == 1 { Some(GRAY_ZEBRA) } else { None });
        right_align(cursor.ops(), start, &cols, metrics);
    }
}

/// Maqueta el reporte completo en páginas A4 con encabezado corriente y «Página i de n».
///
/// # Parámetros
/// - `report`: modelo del reporte.
/// - `regular`, `bold`: medidores de la tipografía normal y negrita (la negrita solo en títulos
///   y encabezados; se mide con la normal, que es más angosta o igual en DejaVu, y se deja holgura).
///
/// # Retorno
/// Una lista de páginas; cada una es su lista de operaciones.
pub fn layout(report: &Report, regular: &mut Metrics<'_>) -> Vec<Vec<Op>> {
    let mut cursor = Cursor { pages: vec![Vec::new()], y: MARGIN + 14.0 };
    let title_y = cursor.y + TITLE_SIZE;
    cursor.ops().push(Op::Text { x: MARGIN, y: title_y, size: TITLE_SIZE, bold: true, rgb: BLACK, text: report.title.clone() });
    cursor.y += TITLE_SIZE + 8.0;
    for line in wrap(&report.subtitle, PAGE_W - 2.0 * MARGIN, regular) {
        cursor.y += LINE_H;
        let y = cursor.y + 4.0;
        cursor.ops().push(Op::Text { x: MARGIN, y, size: BODY_SIZE, bold: false, rgb: MUTED, text: line });
    }
    for section in &report.sections {
        layout_section(&mut cursor, section, regular);
    }
    let total = cursor.pages.len();
    for (i, ops) in cursor.pages.iter_mut().enumerate() {
        let footer = format!("Página {} de {}", i + 1, total);
        let w = regular.width(&footer, HEADER_FOOTER_SIZE);
        ops.push(Op::Text { x: PAGE_W - MARGIN - w, y: PAGE_H - MARGIN + 6.0, size: HEADER_FOOTER_SIZE, bold: false, rgb: MUTED, text: footer });
        ops.push(Op::Text { x: MARGIN, y: MARGIN - 10.0, size: HEADER_FOOTER_SIZE, bold: false, rgb: MUTED, text: "DBMigrator · Informe de migración".into() });
    }
    cursor.pages
}
