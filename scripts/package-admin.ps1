$ErrorActionPreference='Stop'
& "$PSScriptRoot/build-admin.ps1"
$node=(Get-Command node.exe).Source
if((Get-AuthenticodeSignature $node).Status -ne 'Valid'){throw 'Invalid runtime signature'}
$version=& $node -v
$tools='node_modules/webview'
if(!(Test-Path "$tools/wix.zip")){Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/wix/3.14.1/wix.3.14.1.nupkg' -OutFile "$tools/wix.zip"}
if((Get-FileHash "$tools/wix.zip").Hash -ne '15D50463C73DCE31FBEA5440AC33AF47E92D54D4188166D207E9E39577B8FE0F'){throw 'Unexpected WiX package'}
if(!(Test-Path "$tools/wix/tools/light.exe")){Expand-Archive "$tools/wix.zip" "$tools/wix"}
if(!(Test-Path "$tools/node-$version-LICENSE")){Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile "$tools/node-$version-LICENSE"}
& $node scripts/installer.cjs
if($LASTEXITCODE){throw 'Cannot prepare installer'}
& "$tools/wix/tools/candle.exe" -nologo -arch x64 -out "$tools/desktop.wixobj" "$tools/desktop.wxs"
if($LASTEXITCODE){throw 'Cannot compile installer'}
New-Item -ItemType Directory -Force -Path releases | Out-Null
& "$tools/wix/tools/light.exe" -nologo -sval -spdb -out "releases/饭小团管理台.msi" "$tools/desktop.wixobj"
if($LASTEXITCODE){throw 'Cannot link installer'}
Get-Item 'releases/饭小团管理台.msi'|Select-Object FullName,Length
