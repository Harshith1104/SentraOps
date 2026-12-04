$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $repo '.runtime'
$stackState = Join-Path $runtime 'local-stack.json'
$stackStop = Join-Path $runtime 'local-stack.stop'
$launcher = Join-Path $PSScriptRoot 'dev.mjs'
$appPython = Join-Path $repo '.venv/Scripts/python.exe'

function Invoke-Checked {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command $($Arguments -join ' ') failed with exit code $LASTEXITCODE."
    }
}

function Get-LocalStack {
    if (-not (Test-Path -LiteralPath $stackState)) { return }
    $state = Get-Content -LiteralPath $stackState -Raw | ConvertFrom-Json
    $processId = [int]$state.pid
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
    if ($process.CommandLine -and $process.CommandLine.Contains($launcher) -and
        $process.CommandLine.Contains('--managed')) { return $state }
}

function Test-LoopbackPort {
    param([int]$Port)
    $client = New-Object Net.Sockets.TcpClient
    try {
        return ($client.ConnectAsync('127.0.0.1', $Port).Wait(500) -and $client.Connected)
    } catch { return $false } finally { $client.Dispose() }
}

function Test-LocalHttp {
    param([string]$Url)
    try {
        return (Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2).StatusCode -eq 200
    } catch { return $false }
}
