# Install the Node dashboard as a Windows service with NSSM.
# Run from an elevated PowerShell prompt on the internal server.
param(
  [string]$InstallPath = "C:\Apps\IceBoard",
  [string]$NssmPath = "C:\Tools\nssm\nssm.exe",
  [string]$ServiceName = "IceBoard"
)

$ErrorActionPreference = "Stop"
$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node) { throw "Node.js 20 or newer is not on PATH." }
if (-not (Test-Path $NssmPath)) { throw "NSSM not found at $NssmPath. Install NSSM or pass -NssmPath." }
if (-not (Test-Path (Join-Path $InstallPath "server.js"))) { throw "server.js not found in $InstallPath." }

& $NssmPath install $ServiceName $node.Source "server.js"
& $NssmPath set $ServiceName AppDirectory $InstallPath
& $NssmPath set $ServiceName AppEnvironmentExtra "HOST=127.0.0.1"
& $NssmPath set $ServiceName Start SERVICE_AUTO_START
& $NssmPath set $ServiceName AppStdout (Join-Path $InstallPath "logs\service-out.log")
& $NssmPath set $ServiceName AppStderr (Join-Path $InstallPath "logs\service-err.log")
New-Item -ItemType Directory -Force -Path (Join-Path $InstallPath "logs") | Out-Null
Write-Host "Service $ServiceName installed. Put .env in $InstallPath, then: Start-Service $ServiceName"
