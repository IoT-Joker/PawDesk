# PowerShell 7, Windows CurrentUser DPAPI and Node.js built-in Ed25519.
# The unencrypted signing key is passed through an anonymous pipe only.
[CmdletBinding(DefaultParameterSetName='sign')]
param(
  [Parameter(ParameterSetName='init',Mandatory)][switch]$Initialize,
  [Parameter(ParameterSetName='sign',Mandatory)][string]$Binary,
  [Parameter(ParameterSetName='sign')][string]$Notes='',
  [Parameter(ParameterSetName='sign')][string]$Destination,
  [string]$KeyFile
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if(!$KeyFile){$KeyFile=Join-Path $root '.release\signing.dpapi'}
$publicFile=Join-Path $root 'src\release.pub'
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
$entropy=[Text.Encoding]::UTF8.GetBytes('PawDesk:windows-x64:updates:v1')
if($Initialize){
  if(Test-Path -LiteralPath $KeyFile){ throw 'Signing key already exists' }
  $pair=node -e 'const c=require("node:crypto"); const p=c.generateKeyPairSync("ed25519"); console.log(JSON.stringify({secret:p.privateKey.export({type:"pkcs8",format:"der"}).toString("base64"),pub:p.publicKey.export({type:"spki",format:"der"}).subarray(-32).toString("base64")}));' | ConvertFrom-Json
  if($LASTEXITCODE -ne 0 -or !$pair.pub){ throw 'Could not build key pair' }
  $blob=[Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($pair.secret),$entropy,$scope)
  [void][IO.Directory]::CreateDirectory((Split-Path -Parent $KeyFile))
  [IO.File]::WriteAllBytes($KeyFile,$blob)
  [IO.File]::WriteAllText($publicFile,$pair.pub+"`n",[Text.UTF8Encoding]::new($false))
  Write-Output "Created encrypted signing key. Public key: $($pair.pub)"
  return
}
$binaryFile=Get-Item -LiteralPath $Binary
if(!$Destination){ $Destination=$binaryFile.DirectoryName }
if ($binaryFile.Name -cne 'PawDesk.exe'){throw 'Use the final PawDesk.exe asset'}
$version=(Get-Content (Join-Path $root 'tauri.conf.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid release version'}
if ($binaryFile.VersionInfo.ProductVersion -ne $version -or $binaryFile.VersionInfo.ProductName -ne 'PawDesk') {
  throw 'The executable must be a PawDesk build with the same version as tauri.conf.json'
}
if ($binaryFile.Length -gt 96MB) {throw 'The executable exceeds the Windows updater limit'}
if ([Text.Encoding]::UTF8.GetByteCount($Notes) -gt 1000) {throw 'Shorten the release notes'}
$release=[ordered]@{product='IoT-Joker/PawDesk';target='windows-x64';version=$version;file='PawDesk.exe'
  size=$binaryFile.Length;sha256=(Get-FileHash -LiteralPath $binaryFile.FullName -Algorithm SHA256).Hash.ToLowerInvariant();notes=$Notes}
$payload=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($release|ConvertTo-Json -Compress)))
$bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($KeyFile),$entropy,$scope)
try {
  $job=@{key=[Convert]::ToBase64String($bytes);data=$payload;pub=([IO.File]::ReadAllText($publicFile)).Trim()}|ConvertTo-Json -Compress
  $sig=$job | node -e 'const c=require("node:crypto"),a=JSON.parse(require("fs").readFileSync(0,"utf8")),k=c.createPrivateKey({key:Buffer.from(a.key,"base64"),type:"pkcs8",format:"der"});if(c.createPublicKey(k).export({type:"spki",format:"der"}).subarray(-32).toString("base64")!==a.pub)throw Error("Different release key");console.log(c.sign(null,Buffer.from(a.data,"base64"),k).toString("base64"));'
  if($LASTEXITCODE -ne 0 -or !$sig){throw 'Signing failed'}
} finally { [Array]::Clear($bytes,0,$bytes.Length);$job=$null }
$envelope=[ordered]@{signed=$payload;signature=$sig}|ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path $Destination 'latest.json'),$envelope,[Text.UTF8Encoding]::new($false))
$release|ConvertTo-Json
