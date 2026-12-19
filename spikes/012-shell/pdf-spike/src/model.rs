//! Modelo del reporte que `core` le entrega al maquetador (ya redactado, sin secretos) y un
//! generador determinista de reportes de prueba.
//!
//! Es un esquema JSON versionado (`schema_version`), el mismo que usaría el renderizador HTML
//! (FR-015). Acá solo lo mínimo para probar paginación y tablas largas.

use serde::{Deserialize, Serialize};

/// Versión del esquema JSON que entiende este maquetador.
pub const SCHEMA_VERSION: u32 = 1;

/// Columna de una tabla: etiqueta, peso relativo de ancho y alineación.
#[derive(Serialize, Deserialize, Clone)]
pub struct Column {
    pub label: String,
    pub weight: f32,
    pub align_right: bool,
}

/// Sección del reporte: un título y una tabla (filas de celdas ya formateadas como texto).
#[derive(Serialize, Deserialize, Clone)]
pub struct Section {
    pub title: String,
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<String>>,
}

/// Reporte completo.
#[derive(Serialize, Deserialize, Clone)]
pub struct Report {
    pub schema_version: u32,
    pub title: String,
    pub subtitle: String,
    pub sections: Vec<Section>,
}

/// Hallazgos de ejemplo con tildes, eñes, comillas angulares y signos de apertura.
const FINDINGS: &[&str] = &[
    "Diferencia de conversión en la columna «año»: el valor 2024 se truncó a 24",
    "La contraseña del niño no coincide con el hash de origen",
    "Número de filas distinto: origen 1.204.388 / destino 1.204.386",
    "Codificación inválida en «señal_operación» (se esperaba UTF-8, llegó Windows-1252)",
    "Índice único duplicado en la tabla «años_ñandú»; ¿conviene renombrarlo antes de migrar?",
    "Se omitió el disparador «auditoría_cambios» por no estar soportado en el destino; revisá la lógica manualmente y volvé a correr la validación para confirmar que no quedaron dependencias",
    "Columna «descripción» ampliada de VARCHAR(50) a VARCHAR(255) sin pérdida de datos",
    "Valor fuera de rango en «cantidad_sueño»: -1 (límite inferior 0)",
];
const SEVERITIES: &[&str] = &["Error", "Advertencia", "Info"];
const TYPES: &[&str] = &["VARCHAR", "INT", "DECIMAL(18,2)", "DATE", "NVARCHAR(MAX)", "BIGINT"];
const LCG_MUL: u64 = 6364136223846793005;
const LCG_ADD: u64 = 1442695040888963407;

/// Generador congruencial lineal: deterministas los reportes para poder comparar corridas.
fn next(state: &mut u64) -> usize {
    *state = state.wrapping_mul(LCG_MUL).wrapping_add(LCG_ADD);
    (*state >> 33) as usize
}

/// Arma un reporte de prueba con una tabla de `rows` hallazgos y dos secciones chicas.
///
/// # Parámetros
/// - `rows`: cantidad de filas de la tabla principal.
///
/// # Retorno
/// El reporte; siempre el mismo para el mismo `rows`.
pub fn sample_report(rows: usize) -> Report {
    let mut state = 42u64;
    let findings = (0..rows)
        .map(|i| {
            let n = next(&mut state);
            vec![
                (i + 1).to_string(),
                format!("dbo.tabla_año_{:03}", n % 400),
                format!("columna_{}", n % 37),
                TYPES[n % TYPES.len()].to_string(),
                FINDINGS[n % FINDINGS.len()].to_string(),
                SEVERITIES[n % SEVERITIES.len()].to_string(),
            ]
        })
        .collect();
    let col = |label: &str, weight: f32, align_right: bool| Column { label: label.into(), weight, align_right };
    Report {
        schema_version: SCHEMA_VERSION,
        title: "Informe de migración: validación de datos".into(),
        subtitle: "Origen SQL Server 2008 R2 → destino PostgreSQL 16. Informe generado sin credenciales.".into(),
        sections: vec![
            Section {
                title: "Resumen".into(),
                columns: vec![col("Indicador", 3.0, false), col("Valor", 1.0, true)],
                rows: vec![
                    vec!["Tablas migradas".into(), "412".into()],
                    vec!["Filas copiadas".into(), "18.442.907".into()],
                    vec!["Diferencias halladas".into(), rows.to_string()],
                ],
            },
            Section {
                title: "Hallazgos".into(),
                columns: vec![col("N.º", 0.6, true), col("Tabla", 2.2, false), col("Columna", 1.5, false),
                              col("Tipo", 1.4, false), col("Detalle", 5.0, false), col("Severidad", 1.3, false)],
                rows: findings,
            },
        ],
    }
}
