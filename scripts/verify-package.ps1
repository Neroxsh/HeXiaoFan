# Install the locally built zip in a disposable temp directory. Never invoke main.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = Join-Path $root 'node_modules/node-win-x64/bin/node.exe'
if (!(Test-Path -LiteralPath $node)) { $node = (Get-Command node).Source }
$tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$folder = Join-Path $tempRoot ('hxf-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $folder | Out-Null
try {
  Expand-Archive -LiteralPath (Join-Path $root 'deploy/campus.zip') -DestinationPath $folder
  Push-Location -LiteralPath $folder
  try {
    npm ci --ignore-scripts --no-audit --no-fund --prefer-offline --fetch-retries=1 --registry=https://registry.npmjs.org
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    & $node -e @"
const check=require('node:assert/strict')
const sdk=require('wx-server-sdk')
const meta=require('./node_modules/@cloudbase/node-sdk/package.json')
const js=require('./node_modules/@cloudbase/js-sdk/package.json')
check.equal(meta.version,'4.2.2')
check.equal(js.version,'3.11.3')
check.equal(typeof require('./index').main,'function')
check.equal(typeof sdk.openapi.security.msgSecCheck,'function')
check.equal(typeof sdk.database().runTransaction,'function')
check.equal(require('./cloud-config').config({HXF_AI_ENABLED:'1'}).enabled,undefined)
console.log(process.version, 'SDK imports and interfaces OK',meta.version,js.version)
process.exit(0)
"@
    if ($LASTEXITCODE) { throw 'SDK import check failed' }
  } finally { Pop-Location }
} finally {
  $resolved=(Resolve-Path -LiteralPath $folder).Path
  if ($resolved -eq $folder -and (Split-Path -Leaf $resolved) -match '^hxf-[0-9a-f]{32}$' -and $resolved.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
