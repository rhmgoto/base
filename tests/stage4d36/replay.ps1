# Run from the repository root with Node and Python (pandas + numpy).
param([int]$Workers=4,[string]$Python="python",[switch]$Browser)
$ErrorActionPreference="Stop"
$env:JOBS=$Workers
$all='F7,D,current,A,B,C,E,T2,T3,T4,T5,T6,T7,T8'
function Invoke-TrialBatch([string]$Batch) {
  $jobsToRun=$Batch.Split(' ')
  & node tests/stage4d36/run.js pool @jobsToRun
  if ($LASTEXITCODE -ne 0) { throw "Trial failed" }
}
Invoke-TrialBatch "matrix:$all calibrate:$all"
Invoke-TrialBatch "human:$all speed:$all mapgeo:$all width:$all calls:$all controls:$all cross:$all aligned:$all absolute:$all window:F7,D ends:F7,D,T3,T4"
Invoke-TrialBatch "extra:F7,D,A,B,C,E real:F7,D body:F7,current,D pace:F7,D special:F7,D abilities:F7,D meet:F7,D repeat:F7,D mix:F7,D stress:F7,D"
Invoke-TrialBatch "exact:F7,D,current,T2,T4,T5,E:3 prior:F7,D:3 fresh:F7,D:3 new:F7,D:3 hold:F7,D:3 sea:F7,D,E:3 dirt:F7,D:3 dirt:current,T2,T4,T5:2 dirt2:F7,D:2"
foreach($name in 'measures','details','seasons','totals','build') {
  & $Python -X utf8 "tests/stage4d36/$name.py"
  if ($LASTEXITCODE -ne 0) { throw "Failed to generate $name" }
}
if ($Browser) {
  & node tests/stage4d36/browser.js
  if ($LASTEXITCODE -ne 0) { throw "Browser check failed" }
}
