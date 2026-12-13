<#
.SYNOPSIS
  T002 (014) en Windows: runtime jlink, tamaño, arranque con y sin caché AOT y memoria en reposo.
.DESCRIPTION
  Equivale a scripts/t002-linux.sh. Sin probar en esta sesión (no hay Windows): hay que correrlo en
  Windows x64 y en Windows ARM64 y devolver results\t002-<plataforma>.txt.
  Requisitos: JDK 25 en el PATH (con jlink, jdeps y jar), jars bajados (ver README.md).
.PARAMETER Platform
  Etiqueta de la plataforma: windows-x64 o windows-arm64.
.PARAMETER Runs
  Cantidad de corridas para la mediana (por defecto 11).
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\t002-windows.ps1 -Platform windows-x64
#>
param(
  [Parameter(Mandatory = $true)][string]$Platform,
  [int]$Runs = 11
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$idleMs = 3000
$out = "results\t002-$Platform.txt"
New-Item -ItemType Directory -Force build\classes, aot, results, runtime | Out-Null
Set-Content $out ''

function Write-Log([string]$Text) { Write-Host $Text; Add-Content $out $Text }

function Get-Median([double[]]$Values) {
  $sorted = $Values | Sort-Object
  return $sorted[[int][math]::Floor(($sorted.Count - 1) / 2)]
}

# Corre una vez la JVM y devuelve @{ WallMs; RssKb }. El RSS sale de WorkingSet64 en pleno reposo.
function Invoke-Once([string]$Java, [string[]]$JvmArgs, [string]$Cp, [string[]]$MainArgs, [int]$Idle) {
  $argList = $JvmArgs + @('-cp', $Cp, 'dbm.spike.LoadDrivers', "$Idle") + $MainArgs
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath $Java -ArgumentList $argList -PassThru -NoNewWindow `
    -RedirectStandardOutput "build\run.out"
  $rss = 0
  if ($Idle -gt 0) { Start-Sleep -Milliseconds ($Idle - 1000); $p.Refresh(); $rss = [int]($p.WorkingSet64 / 1KB) }
  $p.WaitForExit(); $sw.Stop()
  return @{ WallMs = $sw.ElapsedMilliseconds - $(if ($Idle -gt 0) { $Idle } else { 0 }); RssKb = $rss }
}

function Measure-Variant([string]$Name, [string]$Java, [string[]]$JvmArgs, [string]$Cp, [string[]]$MainArgs) {
  $walls = 1..$Runs | ForEach-Object { (Invoke-Once $Java $JvmArgs $Cp $MainArgs 0).WallMs }
  $rss = 1..5 | ForEach-Object { (Invoke-Once $Java $JvmArgs $Cp $MainArgs $idleMs).RssKb }
  Write-Log "$Name | pared_ms crudos: $($walls -join ' ')"
  Write-Log "$Name | MEDIANA pared_ms=$(Get-Median $walls) rss_reposo_kb=$(Get-Median $rss)"
}

javac --release 25 -d build\classes src\main\java\dbm\spike\LoadDrivers.java
jar --create --file build\loaddrivers.jar -C build\classes .
$cp = (@('build\loaddrivers.jar') + (Get-ChildItem jars\drivers\*.jar | ForEach-Object { $_.FullName })) -join ';'
Write-Log "# T002 $Platform $(Get-Date -Format yyyy-MM-dd) $((java -version 2>&1 | Select-Object -First 1))"

$mods = (jdeps --multi-release 25 --ignore-missing-deps --print-module-deps build\classes (Get-ChildItem jars\drivers\*.jar) 2>$null | Select-Object -Last 1)
Write-Log "jdeps --print-module-deps: $mods"
Remove-Item -Recurse -Force "runtime\$Platform" -ErrorAction SilentlyContinue
jlink --add-modules "$mods,jdk.crypto.ec" --strip-debug --no-header-files --no-man-pages --compress zip-6 --output "runtime\$Platform"
$size = (Get-ChildItem "runtime\$Platform" -Recurse -File | Measure-Object Length -Sum).Sum
Write-Log "tamaño runtime jlink (bytes): $size"

Remove-Item aot\app.aot -ErrorAction SilentlyContinue
& "runtime\$Platform\bin\java.exe" "-XX:AOTCacheOutput=aot\app.aot" -cp $cp dbm.spike.LoadDrivers 0 | Out-Null
Write-Log "tamaño caché AOT (bytes): $((Get-Item aot\app.aot).Length)"

$java = "runtime\$Platform\bin\java.exe"
Measure-Variant 'A JVM vacía' $java @() $cp @('--no-load')
Measure-Variant 'B 4 drivers, sin AOT' $java @() $cp @()
Measure-Variant 'C 4 drivers, con AOT' $java @('-XX:AOTCache=aot\app.aot') $cp @()
Measure-Variant 'D 4 drivers, AOT + SerialGC + Xmx256m' $java @('-XX:AOTCache=aot\app.aot', '-XX:+UseSerialGC', '-Xmx256m') $cp @()
