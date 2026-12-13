<#
.SYNOPSIS S1 en Windows: mide el arranque en frío de la app instalada (mediana de N corridas) y registra el equipo.
.PARAMETER Exe  Ruta de dbm-spike-shell.exe ya instalado (o de target\release\ con DBM_CORE_JS apuntando a sidecar-dist).
.PARAMETER Runs Cantidad de corridas (por defecto 15).
.OUTPUTS results\s1-windows-<equipo>.txt con el equipo, WebView2 y las medianas. Devolver ese archivo y capturas si hay problemas de render.
.NOTES "En frío": corré la primera serie justo después de reiniciar; la segunda queda en caliente.
#>
param([Parameter(Mandatory)][string]$Exe, [int]$Runs = 15)
. "$PSScriptRoot\common.ps1"
$info = Get-HostInfo
$outFile = Join-Path "$PSScriptRoot\..\..\results" "s1-windows-$($env:COMPUTERNAME).txt"
New-Item -ItemType Directory -Force (Split-Path $outFile) | Out-Null
$lines = @($info | Format-List | Out-String)
$report = Join-Path $env:TEMP 'dbm-spike-report.jsonl'
$rows = foreach ($i in 1..$Runs) {
    Remove-Item $report -ErrorAction SilentlyContinue
    $env:DBM_SPIKE_REPORT = $report; $env:DBM_SPIKE_EXIT_ON_READY = '1'
    $t0 = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $p = Start-Process $Exe -PassThru
    if (-not $p.WaitForExit(30000)) { $p.Kill(); Write-Warning "corrida $i: no terminó en 30 s" }
    $ev = @{}
    Get-Content $report -ErrorAction SilentlyContinue | ForEach-Object {
        $j = $_ | ConvertFrom-Json
        $key = if ($j.state) { "$($j.event):$($j.state)" } else { $j.event }
        if (-not $ev.ContainsKey($key)) { $ev[$key] = $j.epoch_ms - $t0 }
    }
    [pscustomobject]@{ Run = $i; main_start = $ev['main_start']; setup_done = $ev['setup_done']
        page_load = $ev['page_load:Finished']; first_heartbeat_rust = $ev['first_heartbeat_rust']
        ui_first_heartbeat = $ev['ui_first_heartbeat'] }
}
function Get-Median($values) { $s = $values | Where-Object { $null -ne $_ } | Sort-Object; if ($s) { $s[[int][math]::Floor(($s.Count - 1) / 2)] } }
$lines += $rows | Format-Table | Out-String
foreach ($col in 'main_start', 'setup_done', 'page_load', 'first_heartbeat_rust', 'ui_first_heartbeat') {
    $lines += "mediana ${col}: $(Get-Median ($rows.$col)) ms"
}
$lines | Tee-Object $outFile
Write-Host "Guardado en $outFile. Anotá además: ¿la ventana se ve bien (fuentes, Material, sin parpadeo)? ¿Hizo falta instalar WebView2?"
