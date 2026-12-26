//! Protección de los hijos contra la muerte del shell (FR-008), por sistema operativo.
//!
//! - Linux: `PR_SET_PDEATHSIG` con SIGKILL en el hijo directo (`core`). Los demás hijos no pueden
//!   fijarlo desde Node, por eso rige además la regla de cierre de `stdin`.
//! - Windows: *job object* con `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`; alcanza también a los nietos.

use std::process::{Child, Command};

#[cfg(unix)]
mod imp {
    use super::*;
    use std::os::unix::process::CommandExt;

    /// Prepara el `Command` para que el hijo reciba SIGKILL si muere el shell.
    ///
    /// # Parámetros
    /// - `command`: comando a lanzar.
    /// - `pdeathsig`: si es `false` no se pide nada (variante de control del spike).
    ///
    /// # Efectos
    /// Registra un `pre_exec` que corre en el hijo entre `fork` y `exec`. Importante: la señal se
    /// dispara cuando muere el **hilo** que hizo el `fork`; el shell lanza desde su hilo principal,
    /// que vive hasta que termina el proceso.
    pub fn protect(command: &mut Command, pdeathsig: bool) {
        if !pdeathsig {
            return;
        }
        // SAFETY: el cierre solo llama funciones async-signal-safe (prctl, getppid, _exit).
        unsafe {
            let parent = libc::getpid();
            command.pre_exec(move || {
                if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL as libc::c_ulong, 0, 0, 0) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
                // Carrera: si el shell ya murió antes del prctl, el hijo quedó con otro padre.
                if libc::getppid() != parent {
                    libc::_exit(1);
                }
                Ok(())
            });
        }
    }

    /// En Linux no hace falta registrar el hijo en nada más.
    pub fn adopt(_child: &Child) -> std::io::Result<()> {
        Ok(())
    }
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::os::windows::io::AsRawHandle;
    use std::sync::OnceLock;
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    /// Manejador del job; se guarda para que viva hasta que muera el shell (al morir, el sistema
    /// lo cierra y mata a todo el job).
    static JOB: OnceLock<usize> = OnceLock::new();

    /// En Windows la protección se aplica al hijo ya creado (ver [`adopt`]).
    pub fn protect(_command: &mut Command, _pdeathsig: bool) {}

    /// Crea el *job object* con `KILL_ON_JOB_CLOSE` y le asigna el hijo.
    ///
    /// # Errores
    /// Un error de E/S con el código de Win32 si falla alguna llamada.
    ///
    /// # Efectos
    /// Los nietos heredan el job salvo que pidan *breakaway* (no se les permite).
    /// Hay una ventana mínima entre `CreateProcess` y la asignación; el hijo real (`core`) no
    /// lanza nada antes de esperar su `stdin`, por lo que no hay nietos fuera del job.
    pub fn adopt(child: &Child) -> std::io::Result<()> {
        // SAFETY: llamadas Win32 con punteros a estructuras locales inicializadas en cero.
        unsafe {
            let job: HANDLE = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return Err(std::io::Error::last_os_error());
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32;
            if SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, size) == 0 {
                return Err(std::io::Error::last_os_error());
            }
            if AssignProcessToJobObject(job, child.as_raw_handle() as HANDLE) == 0 {
                return Err(std::io::Error::last_os_error());
            }
            let _ = JOB.set(job as usize);
        }
        Ok(())
    }
}

pub use imp::{adopt, protect};
