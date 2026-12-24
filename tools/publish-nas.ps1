#Requires -Version 7.0
[CmdletBinding()]
param([ValidateSet('Check','Publish','Readback')][string]$Mode='Check')
$ErrorActionPreference='Stop'
. "$PSScriptRoot\mirror-config.ps1"
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$oldShare=$env:PAWDESK_NAS_SHARE
try {
    $links=Get-PawDeskMirror
    $env:PAWDESK_NAS_SHARE=$links.share
    $flag=switch($Mode){ Check {'--check'} Publish {'--publish'} Readback {'--verify'} }
    $links | ConvertTo-Json -Compress | node tools/publish-nas.cjs $flag
    if ($LASTEXITCODE) { throw 'NAS release verification or transfer failed' }
    if ($Mode -ne 'Check') {
        cargo test --locked --release update::nas::tests::nas_release_readback -- --ignored --exact --nocapture
        if ($LASTEXITCODE) { throw 'Could not confirm the signed pair through the public share' }
    }
} finally {
    $env:PAWDESK_NAS_SHARE=$oldShare
    Pop-Location
}
