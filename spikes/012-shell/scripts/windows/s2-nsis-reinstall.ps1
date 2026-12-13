<#
.SYNOPSIS S2: reinstalación NSIS sobre una versión previa (issue tauri-apps/tauri#15134): ¿se reemplaza el sidecar?
.DESCRIPTION
  1) .\build-windows.ps1            -> copiá el instalador *-setup.exe a $A (versión 0.0.1)
  2) .\build-windows.ps1 -Marker B  -> copiá el instalador *-setup.exe a $B (versión 0.0.2; dbm-node.exe y VERSION distintos)
  3) .\s2-nsis-reinstall.ps1 -A <setupA.exe> -B <setupB.exe>
  Instala A en silencio, anota hashes, instala B encima y compara. PASA si dbm-node.exe y sidecar\VERSION son los de B.
.OUTPUTS results\s2-nsis-reinstall-<equipo>.txt
.NOTES Instala y desinstala software en el equipo: usá una máquina de pruebas. El instalador por defecto es por usuario
  (%LOCALAPPDATA%\DBMigratorSpike); si el instalador pregunta algo o cambia la ruta, anotalo.
#>
param([Parameter(Mandatory)][string]$A, [Parameter(Mandatory)][string]$B)
. "$PSScriptRoot\common.ps1"
$dir = Join-Path $env:LOCALAPPDATA 'DBMigratorSpike'
function Get-InstalledState {
    [pscustomobject]@{
        NodeHash = (Get-FileHash (Join-Path $dir 'dbm-node.exe') -Algorithm SHA256).Hash
        Version = (Get-Content (Join-Path $dir 'sidecar\VERSION') -ErrorAction SilentlyContinue)
        CoreJs = (Get-FileHash (Join-Path $dir 'sidecar\core.js') -Algorithm SHA256).Hash
    }
}
Start-Process $A -ArgumentList '/S' -Wait
$before = Get-InstalledState
Start-Process $B -ArgumentList '/S' -Wait
$after = Get-InstalledState
$pass = ($before.NodeHash -ne $after.NodeHash) -and ($after.Version -eq 'B')
$lines = @("instalado A: $($before | ConvertTo-Json -Compress)", "instalado B encima: $($after | ConvertTo-Json -Compress)",
    "RESULTADO: $(if ($pass) { 'PASA: el sidecar se reemplazó' } else { 'FALLA: el sidecar NO se reemplazó (issue #15134 reproducido)' })",
    (Get-HostInfo | Format-List | Out-String))
$out = Join-Path "$PSScriptRoot\..\..\results" "s2-nsis-reinstall-$($env:COMPUTERNAME).txt"
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
$lines | Tee-Object $out
