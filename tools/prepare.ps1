# Windows x64 only. Fetch the pinned public release and verify it before use.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$directory = Join-Path $root '.data/livekit-lab/v1.14.1'
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$zip = Join-Path $directory 'livekit.zip'
$binary = Join-Path $directory 'livekit-server.exe'
if (-not (Test-Path -LiteralPath $binary)) {
  Invoke-WebRequest 'https://github.com/livekit/livekit/releases/download/v1.14.1/livekit_1.14.1_windows_amd64.zip' -OutFile $zip
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne 'e97e314cde8907ed0a99aebca43f569f9e1ddb0a04e995c37bd04c4acf202734') { throw 'Unexpected archive hash' }
  Expand-Archive -LiteralPath $zip -DestinationPath $directory
}
if ((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash -ne '7a01a65b6bda14cc832a309998c41976a290364b2d55df5615b25af461b7a9b9') { throw 'Unexpected LiveKit binary' }
& (Join-Path $root 'lab/prototype/words.ps1')
