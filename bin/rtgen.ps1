# Rise TypeScript Generator (Windows/PowerShell)
# Thin wrapper invoking the unified TypeScript rtgen script.

$repoRoot = Resolve-Path "$PSScriptRoot\.."
npm --prefix "$repoRoot\typescript" run rtgen
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
