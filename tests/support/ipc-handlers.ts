// Handlers de prueba para los canales IPC que una prueba no ejercita (001 T046): el router exige un handler por canal
// del contrato. No entra en el producto.
import type { IpcHandlers } from '@main/ipc/router';

// `log:write` que acepta y descarta el aviso: las pruebas del router y de core no miran el log del renderer.
export const ignoreLogWrite: IpcHandlers['log:write'] = () => Promise.resolve({ ok: true, value: {} });
