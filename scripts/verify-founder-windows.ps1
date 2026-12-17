$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Push-Location $repoRoot

$protectedDatabases = @(
    "data/leads.db",
    "data/f5d3_verify.db"
)

function Get-ProtectedDatabaseSnapshot {
    $snapshot = @()
    foreach ($relativePath in $protectedDatabases) {
        $fullPath = Join-Path $repoRoot ($relativePath -replace "/", "\")
        if (Test-Path -LiteralPath $fullPath -PathType Leaf) {
            $file = Get-Item -LiteralPath $fullPath
            $hash = Get-FileHash -LiteralPath $fullPath -Algorithm SHA256
            $snapshot += [pscustomobject]@{
                Path = $relativePath
                Exists = $true
                Length = $file.Length
                LastWriteTimeUtc = $file.LastWriteTimeUtc.ToString("o")
                SHA256 = $hash.Hash
            }
        }
        else {
            $snapshot += [pscustomobject]@{
                Path = $relativePath
                Exists = $false
                Length = $null
                LastWriteTimeUtc = $null
                SHA256 = $null
            }
        }
    }
    return ,$snapshot
}

function Invoke-NpmCheck {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Name,
        [Parameter(Mandatory = $true)]
        [string[]]$NpmArguments
    )

    Write-Host ""
    Write-Host "=== $Name ===" -ForegroundColor Cyan
    & npm @NpmArguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Name failed with exit code $LASTEXITCODE"
    }
}

try {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw "Node.js is not installed or is not on PATH."
    }
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        throw "npm is not installed or is not on PATH."
    }

    Write-Host "AI Growth OS — safe Founder Windows verification" -ForegroundColor Cyan
    Write-Host "Project: $repoRoot"
    Write-Host ("Node: " + (& node --version))
    Write-Host ("npm: " + (& npm --version))
    Write-Host "This script does not run migrations, contact AI providers, or open the two protected databases."

    $before = Get-ProtectedDatabaseSnapshot
    Write-Host ""
    Write-Host "Protected database snapshot BEFORE checks:"
    $before | Format-Table -AutoSize

    Invoke-NpmCheck -Name "TypeScript typecheck" -NpmArguments @("run", "typecheck")
    Invoke-NpmCheck -Name "Production build" -NpmArguments @("run", "build")
    Invoke-NpmCheck -Name "Isolated production startup smoke test" -NpmArguments @("run", "smoke:start")
    Invoke-NpmCheck -Name "Crawler and adversarial SSRF tests" -NpmArguments @("run", "test:crawler")

    $after = Get-ProtectedDatabaseSnapshot
    Write-Host ""
    Write-Host "Protected database snapshot AFTER checks:"
    $after | Format-Table -AutoSize

    $beforeJson = ConvertTo-Json -InputObject $before -Depth 4 -Compress
    $afterJson = ConvertTo-Json -InputObject $after -Depth 4 -Compress
    if ($beforeJson -ne $afterJson) {
        throw "A protected database's existence, size, timestamp or SHA-256 changed. Stop and investigate; do not run further commands."
    }

    Write-Host ""
    Write-Host "PASS: Windows typecheck, build, isolated startup and crawler tests succeeded." -ForegroundColor Green
    Write-Host "PASS: data/leads.db and data/f5d3_verify.db were unchanged (or remained absent) during these checks." -ForegroundColor Green
    Write-Host "No database contents were read. No provider API was called."
}
catch {
    Write-Error $_
    exit 1
}
finally {
    Pop-Location
}
