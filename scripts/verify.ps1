[CmdletBinding()]
param([switch]$CaptureScreenshots, [switch]$Performance, [switch]$ChecksOnly)

. "$PSScriptRoot/windows-local.ps1"
Push-Location -LiteralPath $repo
$previousWeb = $env:TEST_WEB_URL
$previousApi = $env:TEST_API_URL
$previousPerf = $env:PERF_API_URL
$previousCapture = $env:CAPTURE_SCREENSHOTS
try {
    if (-not (Test-Path -LiteralPath $appPython)) { throw 'Run scripts/setup.ps1 first.' }
    foreach ($task in @('lint', 'format:check', 'typecheck')) {
        Invoke-Checked npm.cmd @('run', $task)
    }
    Invoke-Checked npm.cmd @('test')
    Invoke-Checked npm.cmd @('run', 'build')
    Invoke-Checked npm.cmd @('audit', '--audit-level=low')
    Invoke-Checked $appPython @('-m', 'pip', 'check')
    Invoke-Checked $appPython @('-m', 'pytest', 'apps/ai-service/tests', '-q')
    Invoke-Checked $appPython @('tests/ai-evaluation/evaluate.py', '--mode', 'deterministic')
    $auditPython = Join-Path $runtime 'audit-venv/Scripts/python.exe'
    if (-not (Test-Path -LiteralPath $auditPython)) {
        $versionCheck = 'import sys; sys.exit(sys.version_info < (3, 11))'
        & $appPython -c $versionCheck
        if ($LASTEXITCODE -eq 0) {
            Invoke-Checked $appPython @('-m', 'venv', '.runtime/audit-venv')
        } elseif (Get-Command py.exe -ErrorAction SilentlyContinue) {
            & py.exe -3 -c $versionCheck
            if ($LASTEXITCODE -ne 0) { throw 'Install Python 3.11+ for the isolated audit tool.' }
            Invoke-Checked py.exe @('-3', '-m', 'venv', '.runtime/audit-venv')
        } else {
            throw 'Install Python 3.11+ for the isolated audit tool.'
        }
    }
    Invoke-Checked $auditPython @('-m', 'pip', 'install', 'pip==26.3', 'setuptools==84.2.1')
    Invoke-Checked $auditPython @('-m', 'pip', 'install', 'pip-audit==2.10.1', 'filelock==4.3.2')
    Invoke-Checked $auditPython @('-m', 'pip_audit', '--local')
    Invoke-Checked $auditPython @('-m', 'pip_audit', '--path', '.venv/Lib/site-packages')
    if ($ChecksOnly) { return }
    $state = Get-LocalStack
    if ($state) {
        $env:TEST_WEB_URL = "http://127.0.0.1:$($state.ports.web)"
        $env:TEST_API_URL = "http://127.0.0.1:$($state.ports.api)"
    }
    $apiUrl = if ($env:TEST_API_URL) { $env:TEST_API_URL } else { 'http://127.0.0.1:4000' }
    $webUrl = if ($env:TEST_WEB_URL) { $env:TEST_WEB_URL } else { 'http://127.0.0.1:5173' }
    if (-not (Test-LocalHttp "$apiUrl/ready") -or -not (Test-LocalHttp "$webUrl/api/v1/demo/availability")) {
        throw 'Start SentraOps with scripts/start.ps1 before running live checks.'
    }
    if ($CaptureScreenshots) { $env:CAPTURE_SCREENSHOTS = 'true' }
    Invoke-Checked npm.cmd @('run', 'test:integration')
    Invoke-Checked npm.cmd @('run', 'e2e')
    if ($Performance) {
        $env:PERF_API_URL = $apiUrl
        Invoke-Checked npm.cmd @('run', 'performance')
    }
} finally {
    $env:TEST_WEB_URL = $previousWeb
    $env:TEST_API_URL = $previousApi
    $env:PERF_API_URL = $previousPerf
    $env:CAPTURE_SCREENSHOTS = $previousCapture
    Pop-Location
}
