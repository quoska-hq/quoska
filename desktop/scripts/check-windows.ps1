# Run on a clean Windows test account. Leave existing installations alone.
param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'Quoska'
$binary = Join-Path $root 'quoska-desktop.exe'
if ((Test-Path $root) -or (Get-Process 'quoska-desktop' -ErrorAction SilentlyContinue)) {
  throw 'Use an isolated account without Quoska'
}
function Invoke-Setup([string]$Path) {
  $setup = Start-Process -FilePath $Path -ArgumentList '/S' -Wait -PassThru
  if ($setup.ExitCode -ne 0) { throw "Setup failed ($($setup.ExitCode))" }
}
Invoke-Setup (Resolve-Path $Installer).Path
if (!(Test-Path $binary -PathType Leaf)) { throw 'Application missing' }
$process = Start-Process -FilePath $binary -PassThru
try {
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep 1
    $process.Refresh()
    if ($process.HasExited) { throw 'Application exited during startup' }
    if ($process.MainWindowHandle -ne 0 -and $process.Responding -and $i -ge 9) { break }
  }
  if ($i -eq 30) { throw 'No responsive application window' }
  Write-Output 'Installed Quoska and detected a responsive window.'
} finally {
  if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }
  Invoke-Setup (Join-Path $root 'uninstall.exe')
}
for ($i = 0; $i -lt 20 -and (Test-Path $binary); $i++) { Start-Sleep 1 }
if (Test-Path $binary) { throw 'Uninstall failed' }
