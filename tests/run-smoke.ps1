$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$suite = @(
  (Join-Path $root "tests\smoke.js"),
  (Join-Path $root "tests\baserunning.js"),
  (Join-Path $root "tests\scenario-test.js"),
  (Join-Path $root "tests\system-regressions.js"),
  (Join-Path $root "tests\defense-ball-motion.js"),
  (Join-Path $root "tests\fireworks-landing.js"),
  (Join-Path $root "tests\duel-motion.js"),
  (Join-Path $root "tests\field-motion.js"),
  (Join-Path $root "tests\catch-scenarios.js"),
  (Join-Path $root "tests\sweet-spot.js"),
  (Join-Path $root "tests\zone-timing.js"),
  (Join-Path $root "tests\stage4d2\direction.js"),
  (Join-Path $root "tests\stage4d3\quality.js"),
  (Join-Path $root "tests\stage4d35\quality.js"),
  (Join-Path $root "tests\stage4d36\quality.js"),
  (Join-Path $root "tests\mvp.js"),
  (Join-Path $root "tests\audit-fixed.js"),
  (Join-Path $root "tests\gamepad-input.js"),
  (Join-Path $root "tests\camera.js"),
  (Join-Path $root "tests\cpu-ai.js"),
  (Join-Path $root "tests\cpu-difficulty.js"),
  (Join-Path $root "tests\cpu-reversal.js"),
  (Join-Path $root "tests\cpu-pitch-speed.js"),
  (Join-Path $root "tests\tactics-bat.js"),
  (Join-Path $root "tests\tactics-pitch.js"),
  (Join-Path $root "tests\cpu-duel.js"),
  (Join-Path $root "tests\tactics-run.js"),
  (Join-Path $root "tests\tactics-team.js"),
  (Join-Path $root "tests\tactics-combo.js"),
  (Join-Path $root "tests\tactics-report.js"),
  (Join-Path $root "tests\stadium.js"),
  (Join-Path $root "tests\pp-compat.js"),
  (Join-Path $root "tests\records.js"),
  (Join-Path $root "tests\career.js"),
  (Join-Path $root "tests\stage4i3.js"),
  (Join-Path $root "tests\static-checks.js")
)
$bundledNode = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"

function Invoke-Suite($nodePath) {
  foreach ($test in $suite) {
    & $nodePath $test
    if ($LASTEXITCODE -ne 0) {
      exit $LASTEXITCODE
    }
  }
  exit 0
}

$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  try {
    & $node.Source --version *> $null
    if ($LASTEXITCODE -eq 0) {
      Invoke-Suite $node.Source
    }
  } catch {
    # Fall through to the bundled runtime below.
  }
}

if (Test-Path $bundledNode) {
  Invoke-Suite $bundledNode
}

Write-Error "Node.js was not found. Install Node.js or make the bundled Codex runtime available."
