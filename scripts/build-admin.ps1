$ErrorActionPreference='Stop'
$dest='node_modules/webview/out'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$sdk='node_modules/webview/sdk'
if(!(Test-Path "$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll")){
 New-Item -ItemType Directory -Force node_modules/webview|Out-Null
 Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile node_modules/webview/sdk.zip
 Expand-Archive node_modules/webview/sdk.zip $sdk -Force
}
if((Get-AuthenticodeSignature "$sdk/runtimes/win-x64/native/WebView2Loader.dll").Status -ne 'Valid'){throw 'Verify WebView2 SDK'}
Copy-Item "$sdk/runtimes/win-x64/native/WebView2Loader.dll","$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll","$sdk/lib/net462/Microsoft.Web.WebView2.WinForms.dll" -Destination $dest
Add-Type -AssemblyName System.Drawing
$pic=[Drawing.Bitmap]::new((Resolve-Path 'apps/miniprogram/assets/fan-peek.png').Path)
$img=[Drawing.Bitmap]::new($pic,64,64)
$icon=[Drawing.Icon]::FromHandle($img.GetHicon())
$out=[io.file]::Create("$((Resolve-Path $dest).Path)\app.ico")
$icon.Save($out);$out.Dispose();$icon.Dispose();$pic.Dispose();$img.Dispose()
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/MSBuild.exe" apps/admin/Admin.csproj /nologo /verbosity:quiet "/p:FrameworkPathOverride=$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
if($LASTEXITCODE){throw 'Build failed'}
Get-Item "$dest/饭小团管理台.exe"|select Name,Length
