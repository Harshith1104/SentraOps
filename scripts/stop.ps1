[CmdletBinding()]
param()

. "$PSScriptRoot/windows-local.ps1"
$state = Get-LocalStack
if (-not $state) {
    Write-Host 'No managed SentraOps stack is running.'
    return
}
$process = Get-Process -Id $state.pid
New-Item -ItemType File -Path $stackStop -Force | Out-Null
if (-not $process.WaitForExit(20000)) {
    throw "SentraOps did not stop. Read the local-stack logs in $runtime."
}
Write-Host 'SentraOps stopped.'
