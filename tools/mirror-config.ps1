#Requires -Version 7.0
# Publisher only. The collection invitation must never be a build variable.
function Get-PawDeskMirror {
    $file = Join-Path $PSScriptRoot '..\.release\ugreen.dpapi'
    $entropy = [Text.Encoding]::UTF8.GetBytes('PawDesk-UGREENlink-v1')
    $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$entropy,$scope)
    try {
        $links = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
        if ($links.share -cnotmatch '^https://ug\.link/[A-Za-z0-9_-]+/filemgr/share-download/\?id=[a-f0-9]{32}$' -or
            $links.collect -cnotmatch '^https://ug\.link/[A-Za-z0-9_-]+/filemgr/collect-invite/\?id=[a-f0-9]{32}$') {
            throw 'Invalid UGREENlink publishing configuration'
        }
        return $links
    } finally {
        [Array]::Clear($bytes,0,$bytes.Length)
    }
}
