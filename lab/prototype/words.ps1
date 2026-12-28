# 本地原型专用。仅在缺少示例音频时运行，不读取麦克风。
$ErrorActionPreference = 'Stop'
$folder = New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot '../../.data/livekit-lab/words')
$voice = New-Object -ComObject SAPI.SpVoice
$zira = $voice.GetVoices() | Where-Object { $_.GetDescription() -like '*Zira*' } | Select-Object -First 1
if (-not $zira) { throw 'Microsoft Zira Desktop is required.' }
$voice.Voice = $zira
$voice.Rate = -2
foreach ($word in 'explore','journey','discover','protect','improve') {
  $file = Join-Path $folder.FullName "$word.wav"
  if ((Test-Path -LiteralPath $file) -and (Get-Item -LiteralPath $file).Length -gt 5000) { continue }
  $stream = New-Object -ComObject SAPI.SpFileStream
  $stream.Format.Type = 18
  $stream.Open($file,3,$false)
  try {
    $voice.AudioOutputStream = $stream
    [void]$voice.Speak($word,0)
  } finally { $stream.Close() }
}
