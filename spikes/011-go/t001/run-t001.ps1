<#
.SYNOPSIS
  Spike T001 (Windows): corre el binario Go (go-mssqldb) y el script TS (tedious,
  Node 24.21.0) contra UN servidor SQL Server y guarda el resultado en JSONL.

.DESCRIPTION
  Requisitos: Go >= 1.25 (o red a proxy.golang.org para que baje el toolchain),
  Node 24.21.0 exacto y npm. La contraseña NUNCA va por argumento: se lee de
  SPIKE_MSSQL_PASSWORD.

  Variables de entorno:
    SPIKE_MSSQL_HOST       host o IP del servidor (obligatoria)
    SPIKE_MSSQL_PASSWORD   contraseña del usuario SQL (obligatoria)
    SPIKE_MSSQL_PORT       puerto, por defecto 1433
    SPIKE_MSSQL_USER       usuario, por defecto sa
    SPIKE_LABEL            etiqueta, p. ej. 2008r2-sp3-win2008r2
    SPIKE_MSSQL_PIN_SHA256 huella SHA-256 (hex) del certificado, opcional (solo Go)

  Salida: results\t001-<etiqueta>-windows-<fecha UTC>.jsonl (una línea por caso).
#>
$ErrorActionPreference = 'Continue'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $Here
if (-not $env:SPIKE_MSSQL_HOST) { throw 'falta SPIKE_MSSQL_HOST' }
if (-not $env:SPIKE_MSSQL_PASSWORD) { throw 'falta SPIKE_MSSQL_PASSWORD' }
$Port = if ($env:SPIKE_MSSQL_PORT) { $env:SPIKE_MSSQL_PORT } else { '1433' }
$UserName = if ($env:SPIKE_MSSQL_USER) { $env:SPIKE_MSSQL_USER } else { 'sa' }
$Label = if ($env:SPIKE_LABEL) { $env:SPIKE_LABEL } else { 'unlabeled' }
$Pin = if ($env:SPIKE_MSSQL_PIN_SHA256) { $env:SPIKE_MSSQL_PIN_SHA256 } else { '' }
$Stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
New-Item -ItemType Directory -Force -Path (Join-Path $Root 'results'), (Join-Path $Root 'bin') | Out-Null
$Out = Join-Path $Root "results\t001-$Label-windows-$Stamp.jsonl"
$GoBin = Join-Path $Root 'bin\mssqltls.exe'

# Compila el binario Go y prepara tedious (npm ci respeta package-lock.json).
function Build-All {
  Push-Location $Root; if (-not $env:GOTOOLCHAIN) { $env:GOTOOLCHAIN = 'auto' }
  go build -o $GoBin .\cmd\mssqltls; $ok = ($LASTEXITCODE -eq 0); Pop-Location
  if (-not $ok) { return $false }
  Push-Location (Join-Path $Here 'node'); npm ci --ignore-scripts --no-audit --no-fund | Out-Null
  $ok = ($LASTEXITCODE -eq 0); Pop-Location; return $ok
}

# Corre un caso Go. Se agrega la línea JSON de stdout al archivo de resultado.
function Run-Go([string]$Case, [string]$TlsMin, [string]$Encrypt, [string]$GoDebug, [string]$Ciphers = 'default') {
  $env:GODEBUG = $GoDebug
  & $GoBin -case $Case -host $env:SPIKE_MSSQL_HOST -port $Port -user $UserName -tlsmin $TlsMin -encrypt $Encrypt -pin $Pin -ciphers $Ciphers |
    Out-File -Append -Encoding utf8 $Out
  $env:GODEBUG = ''
}

# Corre un caso Node (tedious). Los flags extra se pasan a probe.ts.
function Run-Node([string]$Case, [string[]]$Extra = @()) {
  node (Join-Path $Here 'node\probe.ts') --case $Case --host $env:SPIKE_MSSQL_HOST --port $Port --user $UserName @Extra |
    Out-File -Append -Encoding utf8 $Out
}

if ((node -p 'process.version') -ne 'v24.21.0') { Write-Warning 'Node distinto de v24.21.0 (el sidecar oficial)' }
if (-not (Build-All)) { throw 'falló la preparación (go build / npm ci)' }
Run-Go   'go-control-noencrypt'          '1.2' 'false' ''
Run-Go   'go-default'                    '1.2' 'true'  ''
Run-Go   'go-tlsmin10'                   '1.0' 'true'  ''
Run-Go   'go-tlsmin10-rsakex'            '1.0' 'true'  'tlsrsakex=1'
Run-Go   'go-tlsmin10-rsakex-3des'       '1.0' 'true'  'tlsrsakex=1,tls3des=1'
Run-Go   'go-tlsmin10-rsakex-negserial'  '1.0' 'true'  'tlsrsakex=1,x509negativeserial=1'
Run-Go   'go-tlsmin10-explicit-ciphers'    '1.0' 'true'  '' 'explicit'
Run-Go   'go-tlsmin10-explicit-negserial'  '1.0' 'true'  'x509negativeserial=1' 'explicit'
Run-Node 'node-control-noencrypt' @('--no-encrypt')
Run-Node 'node-default'
Run-Node 'node-legacy' @('--legacy')
Write-Output "Resultado: $Out. Devolvé ese archivo."
