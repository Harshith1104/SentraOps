[CmdletBinding()]
param([switch]$SkipData, [switch]$Sample, [string]$WslDistro = 'Ubuntu-22.04')

. "$PSScriptRoot/windows-local.ps1"
Push-Location -LiteralPath $repo
try {
    if (Get-LocalStack) { throw 'SentraOps is already running. Run scripts/stop.ps1 to restart it.' }
    if ((-not $env:PYTHON_BIN -and -not (Test-Path -LiteralPath $appPython)) -or
        -not (Test-Path 'dist/apps/api/src/server.js') -or -not (Test-Path 'apps/web/dist/index.html')) {
        throw 'Run scripts/setup.ps1 to prepare the dependencies and build artifacts.'
    }
    if (-not $SkipData -and (-not (Test-LoopbackPort 27017) -or -not (Test-LoopbackPort 6379))) {
        if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) {
            throw 'Start MongoDB and Redis, or install Ubuntu-22.04 in WSL.'
        }
        Invoke-Checked wsl.exe @('-d', $WslDistro, '--', 'bash', 'scripts/local-data-wsl.sh')
    }
    New-Item -ItemType Directory -Path $runtime -Force | Out-Null
    foreach ($file in @($stackState, $stackStop)) {
        Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
    }
    $stdout = Join-Path $runtime 'local-stack.stdout.log'
    $stderr = Join-Path $runtime 'local-stack.stderr.log'
    $arguments = @('"' + $launcher + '"', '--production', '--managed')
    if ($Sample) { $arguments += '--sample' }
    $processOptions = @{
        FilePath = 'node.exe'
        ArgumentList = $arguments
        WorkingDirectory = $repo
        WindowStyle = 'Hidden'
        RedirectStandardOutput = $stdout
        RedirectStandardError = $stderr
        PassThru = $true
    }
    $stack = Start-Process @processOptions
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {
        $stack.Refresh()
        if ($stack.HasExited) { throw "SentraOps exited. Read $stdout and $stderr." }
        if (Test-Path -LiteralPath $stackState) {
            $state = Get-Content -LiteralPath $stackState -Raw | ConvertFrom-Json
            $ports = $state.ports
            $web = "http://127.0.0.1:$($ports.web)"
            if ((Test-LocalHttp "http://127.0.0.1:$($ports.api)/ready") -and
                (Test-LocalHttp "http://127.0.0.1:$($ports.worker)/ready") -and
                (Test-LocalHttp "http://127.0.0.1:$($ports.ai)/health") -and
                (Test-LocalHttp "$web/api/v1/demo/availability") -and
                (-not $Sample -or (Test-LocalHttp "http://127.0.0.1:$($ports.sample)/health"))) {
                Write-Host "SentraOps is ready at $web"
                Write-Host "Swagger is available at $web/api/docs/"
                if ($Sample) { Write-Host "Sample service is ready at http://127.0.0.1:$($ports.sample)" }
                return
            }
        }
        Start-Sleep -Milliseconds 500
    }
    if ((Get-LocalStack).pid -eq $stack.Id) { New-Item -ItemType File -Path $stackStop -Force | Out-Null }
    throw "SentraOps did not become ready. Read $stdout and $stderr."
} finally {
    Pop-Location
}
