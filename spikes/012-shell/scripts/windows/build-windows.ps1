<#
.SYNOPSIS S1/S2 en Windows: arma el sidecar (Node oficial + better-sqlite3) y compila los instaladores NSIS y MSI.
.DESCRIPTION
  Requisitos instalados a mano: Node 24.21.0 (para npm y Angular), Rust (rustup, toolchain 1.97.0, target del equipo),
  Visual Studio Build Tools con "Desktop development with C++" (en ARM64 incluí los componentes ARM64) y Git.
  Corre en el MISMO tipo de equipo que el destino: Tauri no compila de forma cruzada a Windows ARM64 desde x64.
.PARAMETER Marker
  Solo para la prueba de reinstalación NSIS: agrega esa marca a VERSION y al final de dbm-node.exe y sube la versión
  del instalador a 0.0.2. Ese Node deja de ser el oficial: no se usa fuera del test.
.EXAMPLE
  .\build-windows.ps1                 # instalador "A" (0.0.1)
  .\build-windows.ps1 -Marker B       # instalador "B" (0.0.2) para s2-nsis-reinstall.ps1
#>
param([string]$Marker = '')
. "$PSScriptRoot\common.ps1"
$root = Resolve-Path "$PSScriptRoot\..\.."
$arch = Get-SpikeArch
$work = Join-Path $env:TEMP 'dbm-spike012'
New-Item -ItemType Directory -Force $work | Out-Null

Write-Host "== Node oficial $script:NodeVersion ($($arch.Node)) verificado por SHA-256"
$nodeExe = Get-OfficialNode $arch (Join-Path $work 'node-dist')

Write-Host "== better-sqlite3 (prebuild $($arch.Prebuild) incluido en el paquete npm)"
$npmDir = Join-Path $work 'sidecar-npm'
New-Item -ItemType Directory -Force $npmDir | Out-Null
Push-Location $npmDir
if (-not (Test-Path package.json)) { npm init -y | Out-Null }
npm install --no-audit --no-fund better-sqlite3
Pop-Location
$out = Join-Path $root 'src-tauri\sidecar-dist'
Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue
$bs = Join-Path $out 'node_modules\better-sqlite3'
New-Item -ItemType Directory -Force (Join-Path $bs 'prebuilds') | Out-Null
Copy-Item (Join-Path $root 'sidecar\core.js') $out
Copy-Item (Join-Path $npmDir 'node_modules\better-sqlite3\lib') $bs -Recurse
Copy-Item (Join-Path $npmDir 'node_modules\better-sqlite3\package.json') $bs
Copy-Item (Join-Path $npmDir "node_modules\better-sqlite3\prebuilds\$($arch.Prebuild).node") (Join-Path $bs 'prebuilds')

Write-Host "== Prueba de humo: Node empaquetado + better-sqlite3 (primeras 2 líneas del sidecar)"
$smoke = Start-Process -FilePath $nodeExe -ArgumentList (Join-Path $out 'core.js') -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $work 'smoke.txt') -RedirectStandardInput 'NUL'
Start-Sleep -Seconds 4; Stop-Process -Id $smoke.Id -Force -ErrorAction SilentlyContinue
$hello = (Get-Content (Join-Path $work 'smoke.txt') -TotalCount 1)
Write-Host $hello
if ($hello -notmatch '"sqlite":\{"ok":true') { throw 'better-sqlite3 NO cargó con el Node empaquetado en este equipo' }

$bin = Join-Path $root 'src-tauri\binaries'
New-Item -ItemType Directory -Force $bin | Out-Null
$target = Join-Path $bin "dbm-node-$($arch.Triple).exe"
Copy-Item $nodeExe $target -Force
$config = '{}'
if ($Marker) {
    Set-Content (Join-Path $out 'VERSION') $Marker
    [IO.File]::AppendAllText($target, $Marker)
    $config = '{"version":"0.0.2"}'
}

Write-Host "== Angular + Tauri (NSIS y MSI)"
Push-Location (Join-Path $root 'app'); npm install --no-audit --no-fund; npx ng build; Pop-Location
Push-Location (Join-Path $root 'src-tauri')
& (Join-Path $root 'app\node_modules\.bin\tauri.cmd') build --bundles nsis,msi --config $config
Pop-Location
Get-ChildItem (Join-Path $root 'src-tauri\target\release\bundle') -Recurse -Include *.exe, *.msi |
    Select-Object Name, @{n = 'MB'; e = { [math]::Round($_.Length / 1MB, 1) } }
(Get-Item $target).Length | ForEach-Object { "dbm-node.exe: $_ bytes" }
