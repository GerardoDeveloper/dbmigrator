# Build, empaquetado y CI/CD

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §17 (líneas 1858–1889).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 17. BUILD, EMPAQUETADO Y CI/CD

### 17.1 `electron-builder.yml` (lineamientos)
```yaml
appId: com.dbmigrator.app
productName: DBMigrator
asar: true
asarUnpack:
  - "**/node_modules/better-sqlite3/**"
directories: { output: release, buildResources: build }
files: ["out/**", "package.json"]
win:
  target: [nsis, msi, portable]
  artifactName: "${productName}-${version}-win-${arch}.${ext}"
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
linux:
  target: [AppImage, deb, rpm]
  category: Development
  artifactName: "${productName}-${version}-linux-${arch}.${ext}"
```
- Arquitecturas: `x64` y `arm64` para ambos SO. Compilar cada arquitectura en runners nativos (GitHub ofrece runners Linux y Windows ARM64); si no están disponibles, usar los binarios precompilados de `better-sqlite3` para Electron y verificar con smoke test en ARM.
- `files` debe incluir los entrypoints del proceso motor y de los workers (`out/main/**`); verificar en el smoke test que un Run de prueba arranca desde la app empaquetada.
- El target MSI requiere WiX (electron-builder lo descarga en Windows); los paquetes `rpm` requieren `rpmbuild` en el runner Linux.
- Aplicar Electron Fuses en el hook `afterPack`.

### 17.2 GitHub Actions
- `ci.yml`: en cada PR → matrix `[ubuntu-latest, windows-latest]` × Node `[20, 22]` (herramientas): `npm ci`, `npm run verify`, build. Job aparte en Linux con docker para tests de integración. Job de E2E en ambos SO (Linux con `xvfb-run`).
- `release.yml`: en tags `v*` → build por SO/arch, firma, checksums SHA-256, SBOM, publicación de release como borrador.
- Probar el AppImage en contenedores Ubuntu 20.04, Debian 11, Fedora y Rocky 8 (smoke test: arranca y muestra la ventana con `xvfb`).
