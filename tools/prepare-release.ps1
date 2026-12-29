#Requires -Version 7.0
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Notes)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$oldShare = $env:PAWDESK_NAS_SHARE
Push-Location -LiteralPath $root
try {
    if ($null -ne $env:PAWDESK_GITEE_REPO) {
        $parts = $env:PAWDESK_GITEE_REPO.Split('/')
        if ($parts.Count -ne 2 -or ($parts | Where-Object {
            $_ -cnotmatch '\A[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\z' -or $_.EndsWith('.') -or $_.EndsWith('.git')
        } | Measure-Object).Count -gt 0) {
            throw 'PAWDESK_GITEE_REPO requires owner/repository only'
        }
    }
    if (Test-Path -LiteralPath '.release\ugreen.dpapi') {
        . "$PSScriptRoot\mirror-config.ps1"
        $env:PAWDESK_NAS_SHARE = (Get-PawDeskMirror).share
    }
    $meta = cargo metadata --locked --no-deps --format-version 1 | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Could not read Cargo metadata' }
    $version = (Get-Content -LiteralPath tauri.conf.json -Raw | ConvertFrom-Json).version
    if ($meta.packages[0].version -ne $version) { throw 'Cargo and Tauri versions must match' }
    if (!(Test-Path -LiteralPath '.release\signing.dpapi')) { throw 'Use the release signing account' }
    $dist = Join-Path $root ".release\dist\v$version"
    if (Test-Path -LiteralPath $dist) { throw "Already staged at $dist" }
    node tools/check-assets.cjs
    if ($LASTEXITCODE) { throw 'Artwork check failed' }
    node tools/check-motion.cjs
    if ($LASTEXITCODE) { throw 'Motion check failed' }
    node tools/check-clock.cjs
    if ($LASTEXITCODE) { throw 'Animation clock check failed' }
    node tools/check-dance.cjs
    if ($LASTEXITCODE) { throw 'Dance check failed' }
    node tools/check-race.cjs
    if ($LASTEXITCODE) { throw 'Race check failed' }
    node tools/check-guandan.cjs
    if ($LASTEXITCODE) { throw 'Guandan check failed' }
    foreach ($check in 'loaf', 'play', 'toys', 'closet', 'mines', 'mines-view', 'gomoku', 'gomoku-view', 'litter') {
        node "tools/check-$check.cjs"
        if ($LASTEXITCODE) { throw "Check failed for $check" }
    }
    cargo test --locked --release
    if ($LASTEXITCODE) { throw 'Unit tests failed' }
    cargo clippy --locked --all-targets --release -- -D warnings
    if ($LASTEXITCODE) { throw 'Clippy failed' }
    cargo build --locked --release
    if ($LASTEXITCODE) { throw 'Build failed' }
    $src = Join-Path $meta.target_directory 'release\pawdesk.exe'
    $app = Start-Process -FilePath $src -ArgumentList '--verify' -PassThru -Wait -WindowStyle Hidden
    if ($app.ExitCode -ne 0) { throw 'WebView2 verification failed' }
    [void][IO.Directory]::CreateDirectory($dist)
    $exe = Join-Path $dist 'PawDesk.exe'
    Copy-Item -LiteralPath $src -Destination $exe
    & "$PSScriptRoot\sign.ps1" -Binary $exe -Notes $Notes
    if (Test-Path -LiteralPath '.release\ugreen.dpapi') {
        & "$PSScriptRoot\publish-nas.ps1" -Mode Check
    }
    Write-Output "Ready for GitHub Release v$version in $dist"
} finally {
    $env:PAWDESK_NAS_SHARE = $oldShare
    Pop-Location
}
