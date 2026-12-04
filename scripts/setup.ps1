[CmdletBinding()]
param([string]$Python = 'python.exe', [switch]$SkipBrowser)

. "$PSScriptRoot/windows-local.ps1"
Push-Location -LiteralPath $repo
try {
    if (Get-LocalStack) { throw 'Stop the managed stack before reinstalling dependencies.' }
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
        throw 'Install Node.js 24 LTS and open a new PowerShell session.'
    }
    Invoke-Checked node.exe @('-e', 'const [major, minor] = process.versions.node.split(''.'').map(Number); if (!(major === 22 && minor >= 15 || major === 24 || major >= 26)) { console.error(''Use Node.js 24 LTS.''); process.exit(1); }')
    if (Test-Path -LiteralPath $appPython) {
        Invoke-Checked $appPython @('-c', 'import sys; sys.exit(sys.version_info < (3, 10))')
    } else {
        if (-not (Get-Command $Python -ErrorAction SilentlyContinue)) {
            throw 'Install Python 3.12 or pass -Python with a Python 3.10+ executable.'
        }
        Invoke-Checked $Python @('-c', 'import sys; sys.exit(sys.version_info < (3, 10))')
        Invoke-Checked $Python @('-m', 'venv', '.venv')
    }
    Invoke-Checked npm.cmd @('ci')
    Invoke-Checked $appPython @('-m', 'pip', 'install', 'pip==26.3', 'setuptools==84.2.1')
    Invoke-Checked $appPython @('-m', 'pip', 'install', '-r', 'apps/ai-service/requirements.txt')
    Invoke-Checked $appPython @('-m', 'pip', 'check')
    if (-not $SkipBrowser) {
        Invoke-Checked node.exe @('node_modules/@playwright/test/cli.js', 'install', 'chromium')
    }
    Invoke-Checked npm.cmd @('run', 'build')
    Write-Host 'Setup complete. Run .\scripts\start.ps1 to open the built application.'
} finally {
    Pop-Location
}
