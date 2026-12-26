<#
.SYNOPSIS
  Spike S3 en Windows: mata el shell mínimo N veces y cuenta los procesos que quedan vivos
  (core, engine y el driver Go, que es nieto del shell). Protección: job object con KILL_ON_JOB_CLOSE.
.PARAMETER Cycles  Cantidad de ciclos (por defecto 100).
.PARAMETER Variant 'base' o 'core-hung' (core con el bucle de eventos congelado).
.PARAMETER NodeExe Ruta de node.exe (Node 24.x oficial).
.EXAMPLE
  .\s3-orphans.ps1 -NodeExe "C:\Program Files\nodejs\node.exe"
  Requisitos: Rust (rustup), Go 1.24+, Node 24. Devolver results\s3-windows-<equipo>.txt
#>
param(
  [int]$Cycles = 100,
  [string]$Variant = 'base',
  [string]$NodeExe = (Get-Command node.exe).Source,
  [int]$WaitMs = 5000
)
$ErrorActionPreference = 'Stop'
$Spike = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$S3 = Join-Path $Spike 's3-orphans'
$Out = Join-Path $Spike ("results\s3-windows-{0}.txt" -f $env:COMPUTERNAME)
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null

Push-Location $S3
cargo build --release
New-Item -ItemType Directory -Force bin | Out-Null
Push-Location driver; $env:CGO_ENABLED = '0'; go build -o ..\bin\s3-driver.exe .; Pop-Location
Pop-Location
$Shell = Join-Path $S3 'target\release\s3-shell.exe'
$Driver = Join-Path $S3 'bin\s3-driver.exe'
$env:DBM_NODE_BIN = $NodeExe

"# $(Get-Date -Format o) $env:COMPUTERNAME $([Environment]::OSVersion.VersionString) node $(& $NodeExe --version) variante=$Variant ciclos=$Cycles" | Tee-Object $Out

<# Procesos vivos cuya línea de comandos lleva la marca del ciclo (el shell no la lleva a propósito). #>
function Get-Tagged([string]$Tag) {
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($Tag) }
}

$orphansTotal = 0; $badCycles = 0; $times = @()
for ($n = 1; $n -le $Cycles; $n++) {
  $tag = "$Variant-$PID-$n"
  $marker = "--s3-tag=$tag"
  $shell = Start-Process -FilePath $Shell -PassThru -WindowStyle Hidden -ArgumentList @(
    '--tag', $tag, '--sidecar-dir', (Join-Path $S3 'sidecar'), '--driver', $Driver, '--variant', $Variant)
  $deadline = (Get-Date).AddSeconds(10)
  do { Start-Sleep -Milliseconds 50; $tree = @(Get-Tagged $marker) } while ($tree.Count -lt 3 -and (Get-Date) -lt $deadline)
  if ($tree.Count -lt 3) { "ciclo $n : el árbol no llegó a estar completo ($($tree.Count)/3)"|Tee-Object $Out -Append; $badCycles++; Stop-Process -Id $shell.Id -Force; continue }
  Start-Sleep -Milliseconds 1700
  $t0 = Get-Date
  Stop-Process -Id $shell.Id -Force            # TerminateProcess: el equivalente de SIGKILL
  do { Start-Sleep -Milliseconds 25; $left = @(Get-Tagged $marker) } while ($left.Count -gt 0 -and ((Get-Date) - $t0).TotalMilliseconds -lt $WaitMs)
  $ms = [int]((Get-Date) - $t0).TotalMilliseconds
  if ($left.Count -gt 0) { $left | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; $badCycles++ } else { $times += $ms }
  $orphansTotal += $left.Count
  "ciclo $n : huérfanos=$($left.Count) todos_muertos_ms=$ms" | Tee-Object $Out -Append
}
$sorted = $times | Sort-Object
$p95 = if ($sorted.Count) { $sorted[[Math]::Min($sorted.Count - 1, [int][Math]::Floor($sorted.Count * 0.95))] } else { 'n/a' }
"RESUMEN variante=$Variant ciclos=$Cycles ciclos_con_huerfanos=$badCycles huerfanos_total=$orphansTotal p95_ms=$p95" | Tee-Object $Out -Append
exit ([int]($badCycles -gt 0))
