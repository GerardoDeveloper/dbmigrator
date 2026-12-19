<#
.SYNOPSIS
  Spike S6 en Windows: prueba la crate keyring 4 contra el Administrador de credenciales (Credential Manager)
  y el respaldo con contraseña maestra (Argon2id). No toca ninguna clave real: usa un secreto de prueba.
.EXAMPLE
  .\s6-keystore.ps1     # requiere Rust (rustup) y Visual Studio Build Tools con C++
  Devolver results\s6-keystore-windows-<equipo>.txt
#>
$ErrorActionPreference = 'Stop'
$Spike = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$Out = Join-Path $Spike ("results\s6-keystore-windows-{0}.txt" -f $env:COMPUTERNAME)
Push-Location (Join-Path $Spike 's6-keystore')
cargo build --release
$Ks = Resolve-Path 'target\release\s6-keystore.exe'
"# $(Get-Date -Format o) $env:COMPUTERNAME $([Environment]::OSVersion.VersionString)" | Tee-Object $Out
'== probe (Credential Manager) ==' | Tee-Object $Out -Append
& $Ks probe 2>&1 | Tee-Object $Out -Append
'== respaldo con contraseña maestra (simulado: se fuerza con una cuenta inexistente no es posible; se prueba el archivo directo) ==' | Tee-Object $Out -Append
$env:DBM_MASTER_FILE = Join-Path $env:TEMP 's6-master-key.json'
$env:DBM_MASTER_PASSWORD = 'contraseña-maestra-de-prueba'
& $Ks store 2>&1 | Tee-Object $Out -Append
& $Ks load 2>&1 | Tee-Object $Out -Append
& $Ks bench-kdf 2>&1 | Tee-Object $Out -Append
Remove-Item $env:DBM_MASTER_FILE -ErrorAction SilentlyContinue
Pop-Location
"Anotar además: ¿el antivirus o la política de la organización bloquean Credential Manager? ¿Perfil móvil o sesión de servicio?" | Tee-Object $Out -Append
