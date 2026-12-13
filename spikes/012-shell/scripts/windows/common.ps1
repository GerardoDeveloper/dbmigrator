# Funciones comunes de los scripts de Windows del spike 012. Se cargan con `. .\common.ps1`.
$ErrorActionPreference = 'Stop'

# Versión oficial de Node que se empaqueta (FR-011).
$script:NodeVersion = '24.21.0'

<#
.SYNOPSIS Devuelve la arquitectura del equipo en los tres formatos que usan los scripts.
.OUTPUTS PSCustomObject con Node (x64|arm64), Triple (target triple de Rust) y Prebuild (clave de better-sqlite3).
.NOTES Falla si la arquitectura no es x64 ni ARM64.
#>
function Get-SpikeArch {
    switch ($env:PROCESSOR_ARCHITECTURE) {
        'AMD64' { return [pscustomobject]@{ Node = 'x64'; Triple = 'x86_64-pc-windows-msvc'; Prebuild = 'win32-x64' } }
        'ARM64' { return [pscustomobject]@{ Node = 'arm64'; Triple = 'aarch64-pc-windows-msvc'; Prebuild = 'win32-arm64' } }
        default { throw "Arquitectura no soportada: $($env:PROCESSOR_ARCHITECTURE)" }
    }
}

<#
.SYNOPSIS Descarga el zip oficial de Node y verifica su SHA-256 contra SHASUMS256.txt de nodejs.org.
.PARAMETER Arch Resultado de Get-SpikeArch.
.PARAMETER Destination Carpeta donde queda node.exe.
.OUTPUTS Ruta de node.exe verificado.
.NOTES Efectos: descarga ~30 MB a %TEMP%. Falla si el hash no coincide (nunca se usa un Node sin verificar).
#>
function Get-OfficialNode($Arch, $Destination) {
    $zipName = "node-v$script:NodeVersion-win-$($Arch.Node).zip"
    $base = "https://nodejs.org/dist/v$script:NodeVersion"
    $zip = Join-Path $env:TEMP $zipName
    Invoke-WebRequest "$base/$zipName" -OutFile $zip
    $sums = (Invoke-WebRequest "$base/SHASUMS256.txt").Content
    $expected = ($sums -split "`n" | Where-Object { $_ -match " $zipName$" }) -replace '\s.*', ''
    $actual = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
    if ($actual -ne $expected.Trim()) { throw "SHA-256 distinto para $zipName (esperado $expected, obtenido $actual)" }
    Expand-Archive $zip -DestinationPath $Destination -Force
    return (Join-Path $Destination "node-v$script:NodeVersion-win-$($Arch.Node)\node.exe")
}

<#
.SYNOPSIS Devuelve la versión del runtime WebView2 instalado (o $null si no hay).
#>
function Get-WebView2Version {
    $keys = @(
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
        'HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
        'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')
    foreach ($key in $keys) {
        $value = (Get-ItemProperty -Path $key -Name pv -ErrorAction SilentlyContinue).pv
        if ($value) { return $value }
    }
    return $null
}

<#
.SYNOPSIS Describe el equipo para pegarlo en el ADR (SO, build, arquitectura, WebView2).
#>
function Get-HostInfo {
    $os = Get-CimInstance Win32_OperatingSystem
    return [pscustomobject]@{
        Caption = $os.Caption; Version = $os.Version; Build = $os.BuildNumber
        Arch = $env:PROCESSOR_ARCHITECTURE; WebView2 = (Get-WebView2Version)
        Cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name)
        RamGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
    }
}
