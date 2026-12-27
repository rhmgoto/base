# Run at the repository root. Existing completed raw trials are reused.
param([int]$Workers=4,[string]$Python="python")
$ErrorActionPreference="Stop"
$env:JOBS=$Workers
$single='FIX,A1,A2,A3,A4,A5,B1,B2,B3,B4,BACK1,BACK2,BACK3,CENTER0,CENTER1,CENTER2,C1,C2,C3,D1,D2,D3,D4,E1,E2,E3,E4,E5,E6,E7,F0'
$combined='F0,F1,F2,F3,F4,F5,F6,F7,F8,F9,F11,F12,live'
function Invoke-TrialBatch([string]$Batch) {
  $jobsToRun=$Batch.Split(' ')
  & node tests/stage4d35/run.js pool @jobsToRun
  if ($LASTEXITCODE -ne 0) { throw "Trial failed" }
}
Invoke-TrialBatch "calibrate:F0,F7,F8,live diagnose:F0,FIX,live example:F0,live controls:F0,live mapgeo:E1,E2,F0,F7,F8,live speed:D1,D2,D3,D4,F0,F7,F8,live"
Invoke-TrialBatch "single:$single,F1,F2,F3,F4,F5,F6,live pilot:$single,F7 human:$combined calls:D1,D2,D3,D4,$combined extra:F0,F7,live cross:F0,F7,live window:F0,live matrix:F0,live meet:F0,live real:F0,live body:F0,live pace:F0,live special:F0,live mix:F0,live repeat:F0,live"
Invoke-TrialBatch "exact:F0,FIX,F1,F2,F3,F4,F5,F6,F7,F8,F11,F12,live prior:F0,live fresh:F0,live new:F0,live hold:F0,live sea:F0,F5,F8,live sea2:F0,live dirt:F0,live"
foreach($name in 'metrics','seasons','totals','follow','build') {
  & $Python -X utf8 "tests/stage4d35/$name.py"
  if ($LASTEXITCODE -ne 0) { throw "Failed to generate $name" }
}
& node tests/stage4d35/presets.js
exit $LASTEXITCODE
