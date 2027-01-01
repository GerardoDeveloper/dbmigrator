// Sistema de archivos de logs en memoria para las pruebas (001 T046): guarda el contenido por ruta y deja programar
// fallas (carpeta sin permiso, disco lleno, escritura parcial, escritura que no termina). No entra en el producto.
import type { LogFileHandle, LogFileOpenMode, LogFileSystem } from '@infrastructure/logging/LogFileSystem';

export interface MemoryFile {
  text: string;
  mode: number;
}

type WriteFault = 'enospc' | 'partial' | 'hang';

export class MemoryLogFs implements LogFileSystem {
  readonly files = new Map<string, MemoryFile>();
  readonly dirs: string[] = [];
  readonly writeFaults: WriteFault[] = [];
  mkdirFails = false;
  closeFails = false;
  opens = 0;
  closes = 0;
  writes = 0;

  mkdir(path: string): Promise<void> {
    if (this.mkdirFails) return Promise.reject(Object.assign(new Error(`EACCES ${path}`), { code: 'EACCES' }));
    this.dirs.push(path);
    return Promise.resolve();
  }

  // `opens` cuenta las aperturas logradas: buscar un archivo que no existe no abre nada.
  open(path: string, mode: LogFileOpenMode = 'create'): Promise<LogFileHandle> {
    if (mode === 'existing' && !this.files.has(path)) {
      return Promise.reject(Object.assign(new Error(`ENOENT ${path}`), { code: 'ENOENT' }));
    }
    this.opens += 1;
    const file = this.files.get(path) ?? { text: '', mode: 0o100600 };
    this.files.set(path, file);
    return Promise.resolve(this.#handle(file));
  }

  text(path: string): string {
    return this.files.get(path)?.text ?? '';
  }

  #handle(file: MemoryFile): LogFileHandle {
    return {
      write: (data) => this.#write(file, data),
      stat: () => Promise.resolve({ size: Buffer.byteLength(file.text), mode: file.mode }),
      chmod: (mode) => {
        file.mode = (file.mode & ~0o777) | mode;
        return Promise.resolve();
      },
      close: () => {
        this.closes += 1;
        return this.closeFails ? Promise.reject(new Error('close failed')) : Promise.resolve();
      },
    };
  }

  #write(file: MemoryFile, data: Uint8Array): Promise<{ readonly bytesWritten: number }> {
    this.writes += 1;
    const fault = this.writeFaults.shift();
    const text = Buffer.from(data).toString('utf8');
    if (fault === 'enospc') return Promise.reject(Object.assign(new Error('ENOSPC /secret/path'), { code: 'ENOSPC' }));
    if (fault === 'hang') return new Promise(() => undefined);
    if (fault === 'partial') {
      const half = Math.floor(data.length / 2);
      file.text += Buffer.from(data.subarray(0, half)).toString('utf8');
      return Promise.resolve({ bytesWritten: half });
    }
    file.text += text;
    return Promise.resolve({ bytesWritten: data.length });
  }
}
