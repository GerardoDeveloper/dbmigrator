//! Banco de pruebas: actúa como el «shell» que lanza el maquetador como proceso hijo con límites.

use crate::{model, opt};
use std::io::Write;
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// Límite de memoria virtual del hijo (RLIMIT_AS): un maquetador desbocado no tumba al shell.
const CHILD_MEMORY_LIMIT_BYTES: u64 = 2 * 1024 * 1024 * 1024;
/// Tiempo máximo de la maquetación antes de matar al hijo.
const CHILD_TIMEOUT: Duration = Duration::from_secs(120);

/// `gen-report <filas> <salida.json>`: escribe el reporte de prueba.
///
/// # Errores
/// Cadena con el motivo si faltan argumentos o falla la escritura.
pub fn gen_report(args: &[String]) -> Result<(), String> {
    let rows: usize = args.get(1).and_then(|s| s.parse().ok()).ok_or("falta <filas>")?;
    let out = args.get(2).ok_or("falta <salida.json>")?;
    let json = serde_json::to_vec(&model::sample_report(rows)).map_err(|e| e.to_string())?;
    std::fs::write(out, json).map_err(|e| e.to_string())
}

/// Espera al hijo con `wait4` y devuelve (estado, uso de recursos) sin pasar por `Child::wait`.
fn wait_with_usage(pid: i32, started: Instant) -> Result<(i32, libc::rusage), String> {
    let mut status = 0;
    // SAFETY: rusage es una estructura C de enteros; cero es un valor válido.
    let mut usage: libc::rusage = unsafe { std::mem::zeroed() };
    loop {
        // SAFETY: llamada directa con punteros a variables locales vivas.
        let done = unsafe { libc::wait4(pid, &mut status, libc::WNOHANG, &mut usage) };
        if done == pid {
            return Ok((status, usage));
        }
        if done < 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        if started.elapsed() > CHILD_TIMEOUT {
            // SAFETY: el pid es el de nuestro hijo.
            unsafe { libc::kill(pid, libc::SIGKILL) };
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// `bench --engine e --rows n --font-dir d --out pdf`: lanza `--render-pdf` como hijo y mide.
///
/// # Errores
/// Cadena con el motivo si no se puede lanzar el hijo o si este termina con error.
///
/// # Efectos
/// Escribe el PDF y una línea JSON con las mediciones en `stdout`.
pub fn run(args: &[String]) -> Result<(), String> {
    let rows: usize = opt(args, "--rows").and_then(|s| s.parse().ok()).ok_or("falta --rows")?;
    let engine = opt(args, "--engine").unwrap_or_else(|| "krilla".into());
    let json = serde_json::to_vec(&model::sample_report(rows)).map_err(|e| e.to_string())?;
    let mut command = Command::new(std::env::current_exe().map_err(|e| e.to_string())?);
    command.arg("--render-pdf").args(["--engine", &engine])
        .args(["--font-dir", &opt(args, "--font-dir").ok_or("falta --font-dir")?])
        .args(["--out", &opt(args, "--out").ok_or("falta --out")?])
        .stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped());
    // SAFETY: setrlimit es async-signal-safe; solo se llama entre fork y exec.
    unsafe {
        command.pre_exec(|| {
            let limit = libc::rlimit { rlim_cur: CHILD_MEMORY_LIMIT_BYTES, rlim_max: CHILD_MEMORY_LIMIT_BYTES };
            if libc::setrlimit(libc::RLIMIT_AS, &limit) != 0 { return Err(std::io::Error::last_os_error()); }
            Ok(())
        });
    }
    let started = Instant::now();
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().ok_or("sin stdin")?;
    let writer = std::thread::spawn(move || stdin.write_all(&json));
    let mut stderr = child.stderr.take().ok_or("sin stderr")?;
    let reader = std::thread::spawn(move || { let mut s = String::new(); let _ = std::io::Read::read_to_string(&mut stderr, &mut s); s });
    let (status, usage) = wait_with_usage(child.id() as i32, started)?;
    let wall = started.elapsed();
    let _ = writer.join();
    let child_report = reader.join().unwrap_or_default();
    let cpu = |t: libc::timeval| t.tv_sec as f64 + t.tv_usec as f64 / 1e6;
    println!("{}", serde_json::json!({
        "engine": engine, "rows": rows, "exit_status": status, "wall_ms": wall.as_millis(),
        "cpu_user_s": cpu(usage.ru_utime), "cpu_sys_s": cpu(usage.ru_stime),
        "child_peak_rss_mib": usage.ru_maxrss as f64 / 1024.0, "child": child_report.trim() }));
    if status == 0 { Ok(()) } else { Err(format!("el hijo terminó con estado {status}: {}", child_report.trim())) }
}
