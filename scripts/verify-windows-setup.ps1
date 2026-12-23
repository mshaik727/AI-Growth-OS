# AI Growth OS — Windows preflight
# Run from the repository root. This script never prints .env values.

$ErrorActionPreference = 'Stop'

function Stop-WithError([string]$Message) {
    Write-Host ""
    Write-Host "BLOCKED: $Message" -ForegroundColor Red
    exit 1
}

function Invoke-Checked([string]$Label, [string]$Command, [string[]]$Arguments) {
    Write-Host ""
    Write-Host "==> $Label" -ForegroundColor Cyan
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        Stop-WithError "$Label failed with exit code $LASTEXITCODE. Keep the full error output and do not continue to n8n import."
    }
}

if (-not (Test-Path -LiteralPath ".\package.json" -PathType Leaf)) {
    Stop-WithError "Open PowerShell in the AI Growth OS repository root (the folder containing package.json) and run this script again."
}

if (-not (Test-Path -LiteralPath ".\.env" -PathType Leaf)) {
    Stop-WithError "The local .env file is missing from the project root. Copy .env.example to .env and configure it locally."
}

$nodeVersionText = (& node --version 2>$null)
if ($LASTEXITCODE -ne 0) {
    Stop-WithError "Node.js could not be detected. Install the supported Node.js 24 runtime, reopen PowerShell, and retry."
}
if ($nodeVersionText -match '^v(\d+)\.') {
    $nodeMajor = [int]$Matches[1]
} else {
    Stop-WithError "Could not read the installed Node.js version. Detected output: $nodeVersionText."
}
if ($nodeMajor -lt 24) {
    Stop-WithError "Node.js 24 or newer is required. Detected $nodeVersionText."
}

$npmVersionText = (& npm --version 2>$null)
if ($LASTEXITCODE -ne 0) {
    Stop-WithError "npm could not be detected. Repair the Node.js installation and retry."
}

$envLines = Get-Content -LiteralPath ".\.env"
$tokenLines = @($envLines | Where-Object { $_ -match '^\s*AI_GROWTH_OS_ADMIN_TOKEN\s*=' })
if ($tokenLines.Count -ne 1) {
    Stop-WithError ".env must contain exactly one AI_GROWTH_OS_ADMIN_TOKEN entry. The script does not display its value."
}
if ($tokenLines[0] -notmatch '^AI_GROWTH_OS_ADMIN_TOKEN=([A-Za-z0-9_-]{43,})\s*$') {
    Stop-WithError "AI_GROWTH_OS_ADMIN_TOKEN must be an unquoted base64url token of at least 43 characters. Do not share it."
}

Write-Host "Node.js: $nodeVersionText"
Write-Host "npm: $npmVersionText"
Write-Host ".env: present; administrator token format: valid (value hidden)"
Write-Host "Provider/model credentials are not tested or approved by this script."
Write-Host "Zero-cost provider and model gates remain closed unless separately verified."

Invoke-Checked "Install exact locked dependencies" "npm" @("ci")
Invoke-Checked "Install Playwright Chromium" "npx" @("playwright", "install", "chromium")
Invoke-Checked "Run automated test suite" "npm" @("test")
Invoke-Checked "Run TypeScript typecheck" "npm" @("run", "typecheck")
Invoke-Checked "Build production backend" "npm" @("run", "build")

Write-Host ""
Write-Host "PASS: Windows dependency install, browser install, automated tests, typecheck and production build completed." -ForegroundColor Green
Write-Host "NOT TESTED: backend startup, dashboard sign-in, n8n import/credentials, live provider/model calls, or end-to-end discovery."
Write-Host "Next: follow docs/operations/v4-windows-local-setup.md. Keep V4 inactive."
