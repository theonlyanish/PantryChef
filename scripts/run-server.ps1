# Keeps the PantryChef API server running. Intended to be launched hidden by the
# "PantryChef Server" scheduled task at logon (see docs/RUN_INSTRUCTIONS.md).
# If node exits for any reason, waits a few seconds and starts it again.

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root 'data\logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'server.log'

Set-Location $root

# Keep the log from growing without bound: rotate at ~5 MB.
if ((Test-Path $log) -and ((Get-Item $log).Length -gt 5MB)) {
  Move-Item -Force $log (Join-Path $logDir 'server.prev.log')
}

while ($true) {
  "$(Get-Date -Format s) starting node server/index.js" | Out-File -Append -Encoding utf8 $log
  & node server/index.js 2>&1 | Out-File -Append -Encoding utf8 $log
  "$(Get-Date -Format s) node exited with code $LASTEXITCODE; restarting in 5s" | Out-File -Append -Encoding utf8 $log
  Start-Sleep -Seconds 5
}
