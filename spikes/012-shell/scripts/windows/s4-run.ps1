<#
.SYNOPSIS S4 en Windows: corre el arnés WebDriver (tauri-driver + msedgedriver) y la prueba de instancia única.
.DESCRIPTION
  Requisitos: Node 24.21.0, `cargo install tauri-driver --locked`, y msedgedriver de la MISMA versión mayor que
  WebView2 (ver Get-WebView2Version; descarga en https://developer.microsoft.com/microsoft-edge/tools/webdriver/)
  en el PATH. La app ya instalada o compilada (target\release\dbm-spike-shell.exe con DBM_CORE_JS/DBM_NODE_BIN).
.PARAMETER Exe Ruta de dbm-spike-shell.exe.
.OUTPUTS results\s4-windows-<equipo>.json (resultado de cada control) y results\s4-windows-<equipo>.txt (instancia única).
#>
param([Parameter(Mandatory)][string]$Exe)
. "$PSScriptRoot\common.ps1"
$results = Join-Path "$PSScriptRoot\..\..\results" ''
New-Item -ItemType Directory -Force $results | Out-Null
$report = Join-Path $env:TEMP 'dbm-spike-webdriver.jsonl'
Remove-Item $report -ErrorAction SilentlyContinue
$env:DBM_SPIKE_REPORT = $report
$driver = Start-Process tauri-driver -ArgumentList '--port', '4444' -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 3
try {
    node (Join-Path $PSScriptRoot '..\s4-webdriver.mjs') $Exe $report | Tee-Object (Join-Path $results "s4-windows-$($env:COMPUTERNAME).json")
} finally { Stop-Process -Id $driver.Id -Force -ErrorAction SilentlyContinue }

Write-Host '== instancia única'
$single = Join-Path $env:TEMP 'dbm-single.jsonl'; Remove-Item $single -ErrorAction SilentlyContinue
$env:DBM_SPIKE_REPORT = $single
$first = Start-Process $Exe -PassThru
Start-Sleep -Seconds 5
$t = Get-Date
$second = Start-Process $Exe -PassThru; $second.WaitForExit(10000) | Out-Null
$lines = @("segunda instancia: salida=$($second.ExitCode) tras $([int]((Get-Date) - $t).TotalMilliseconds) ms",
    "procesos vivos: $((Get-Process dbm-spike-shell -ErrorAction SilentlyContinue).Count)",
    "second_instance_blocked en la primera: $((Select-String -Path $single -Pattern second_instance_blocked).Count)",
    (Get-HostInfo | Format-List | Out-String))
Stop-Process -Id $first.Id -Force -ErrorAction SilentlyContinue
$lines | Tee-Object (Join-Path $results "s4-windows-$($env:COMPUTERNAME).txt")
Write-Host 'Nota: el control "devtools ausentes" usa la sonda de WebView2 (AreDevToolsEnabled); si falla al compilar o devuelve error, anotalo.'
