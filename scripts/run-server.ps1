# Keeps the PantryChef API server running. Intended to be launched hidden by the
# "PantryChef Server" scheduled task at logon (see docs/RUN_INSTRUCTIONS.md).
# If node exits for any reason, waits a few seconds and starts it again.
# If the process that launched this script goes away (the task was stopped), it
# stops node and exits, so Stop-ScheduledTask really stops the server.

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root 'data\logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'server.log'

Set-Location $root

function Write-Log([string]$message) {
  "$(Get-Date -Format s) $message" | Out-File -Append -Encoding utf8 $log
}

# Kill a process and everything it started. Cmdlets only: once the console host is
# gone (task stopped), launching a native tool such as taskkill.exe kills PowerShell.
function Stop-Tree([int]$id) {
  Get-CimInstance Win32_Process -Filter "ParentProcessId=$id" -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Tree $_.ProcessId }
  Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
}

# Keep the log from growing without bound: rotate at ~5 MB.
if ((Test-Path $log) -and ((Get-Item $log).Length -gt 5MB)) {
  Move-Item -Force $log (Join-Path $logDir 'server.prev.log')
}

# node is started through cmd so its output can be appended to the log. The log path
# makes that command line unique to this project folder.
$serverArgs = "/d /c node server/index.js >> `"$log`" 2>&1"

# A server left behind by an earlier run would hold the port and keep serving old
# code. Stop it before starting a new one.
Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -and $_.CommandLine.Contains($serverArgs) } |
  ForEach-Object {
    Stop-Tree $_.ProcessId
    Write-Log "stopped a server left running by an earlier start (pid $($_.ProcessId))"
  }

# The scheduled task starts this script through 'conhost --headless'. Task Scheduler
# only terminates that launcher when the task is stopped, which would leave node
# running as an orphan. Remember who launched us and watch for it.
$launcherId = $null
$launcherStart = $null
try {
  $launcherId = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
  $launcherStart = (Get-Process -Id $launcherId -ErrorAction Stop).StartTime
} catch {
  # Launcher unknown or not inspectable: never self-terminate on its account.
  $launcherStart = $null
}

function Test-LauncherAlive {
  if (-not $launcherStart) { return $true }
  $p = Get-Process -Id $launcherId -ErrorAction SilentlyContinue
  if (-not $p) { return $false }
  try { return ($p.StartTime -eq $launcherStart) } catch { return $true }
}

while ($true) {
  Write-Log 'starting node server/index.js'
  $proc = Start-Process -FilePath $env:ComSpec -ArgumentList $serverArgs `
    -WorkingDirectory $root -NoNewWindow -PassThru
  $null = $proc.Handle   # keep the handle so ExitCode is available after exit

  while (-not $proc.HasExited) {
    Start-Sleep -Seconds 2
    if (-not (Test-LauncherAlive)) {
      Stop-Tree $proc.Id
      Write-Log 'launcher exited (task stopped); server stopped'
      exit 0
    }
  }

  Write-Log "node exited with code $($proc.ExitCode); restarting in 5s"
  Start-Sleep -Seconds 5
}
