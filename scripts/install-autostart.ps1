# Registers (or re-registers) a per-user scheduled task that starts the PantryChef
# server hidden at logon. Run once: powershell -ExecutionPolicy Bypass -File scripts/install-autostart.ps1
# Remove with: Unregister-ScheduledTask -TaskName 'PantryChef Server' -Confirm:$false

$root = Split-Path -Parent $PSScriptRoot
$runner = Join-Path $root 'scripts\run-server.ps1'
$taskName = 'PantryChef Server'

# Launch through 'conhost --headless' so no console window is created at all.
# Plain 'powershell -WindowStyle Hidden' is not enough when Windows Terminal is the
# default terminal: it opens an empty Terminal window that stays on screen.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' `
  -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`"" `
  -WorkingDirectory $root

$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME

$settings = New-ScheduledTaskSettingsSet `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew `
  -StartWhenAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Output "Registered scheduled task '$taskName' (runs at logon for $env:USERNAME)."
