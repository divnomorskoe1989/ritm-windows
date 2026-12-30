param([string]$Repository, [switch]$Smoke, [switch]$Stage, [string]$Html = "$PSScriptRoot\..\app.html")
$ErrorActionPreference = 'Stop'
$Html = (Resolve-Path -LiteralPath $Html).Path
# Only a validated public GitHub slug may enter the binary. Never embed a remote URL.
$root = (Get-Item "$PSScriptRoot\..\..").FullName
if (!$Repository -and (Test-Path -LiteralPath "$root\.git") -and (Get-Command git -ErrorAction SilentlyContinue)) {
    $origin = git -C $root config --get remote.origin.url
    if ($origin -match '^(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?$') {
        $Repository = $Matches[1]
    }
}
if ($Repository -and $Repository -notmatch '\A[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}\z') {
    throw 'Expected a GitHub owner/repository'
}
$resourceFile = $null
Push-Location $PSScriptRoot
try {
    $version = '1.0.4402.50'
    $checksum = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
    if (!(Test-Path sdk.zip)) {
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile sdk.zip -UseBasicParsing
    }
    if ((Get-FileHash sdk.zip -Algorithm SHA256).Hash -ne $checksum) {throw 'WebView2 SDK checksum mismatch'}
    if (!(Test-Path sdk)) { New-Item -ItemType Directory sdk | Out-Null }
    tar.exe -xf sdk.zip -C sdk 'lib/net462' 'build/native/x64/WebView2Loader.dll' 'LICENSE.txt'
    if ($LASTEXITCODE) {throw 'Cannot unpack WebView2'}
    $csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    & $csc /nologo /target:exe /r:System.Drawing.dll MakeIcon.cs
    if ($LASTEXITCODE) { throw 'Cannot compile icon generator' }
    & .\MakeIcon.exe
    if ($LASTEXITCODE) {throw 'Cannot build icon'}
    $managed = 'sdk\lib\net462\Microsoft.Web.WebView2'
    $options = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/win32icon:ritm.ico','/win32manifest:app.manifest',
        '/r:System.Drawing.dll','/r:System.Windows.Forms.dll',"/r:$managed.Core.dll","/r:$managed.WinForms.dll",
        '/r:System.Web.dll','/r:System.Web.Extensions.dll','/r:System.Net.Http.dll','/r:System.Security.dll',
        "/resource:$managed.Core.dll,Microsoft.Web.WebView2.Core.dll","/resource:$managed.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll",
        '/resource:sdk\build\native\x64\WebView2Loader.dll,WebView2Loader.dll',
        '/resource:sdk\LICENSE.txt,WebView2-License.txt',"/resource:$Html,app.html")
    if ($Repository) {
        $resourceFile = Join-Path $PSScriptRoot ('repository-' + [guid]::NewGuid().ToString('N') + '.tmp')
        [IO.File]::WriteAllText($resourceFile,$Repository,[Text.UTF8Encoding]::new($false))
        $options += "/resource:$resourceFile,ritm-repository.txt"
    }
    if ($Smoke) {
        $options += '/define:SMOKE'
        $out = "$PSScriptRoot\Smoke.exe"
    } else {
        $dir = [IO.Path]::GetFullPath("$PSScriptRoot\..\..\outputs")
        [IO.Directory]::CreateDirectory($dir) | Out-Null
        $out = Join-Path $dir (([char]0x420).ToString() + [char]0x438 + [char]0x442 + [char]0x43c + '.exe')
    }
    if ($Stage -and !$Smoke) { $out = Join-Path $PSScriptRoot 'RitmNext.exe' }
    & $csc @options "/out:$out" Ritm.cs Updates.cs Google.cs CalendarSubscriptions.cs People.cs MeetingReminders.cs Recurrence.cs Following.cs
    if ($LASTEXITCODE) {throw 'Build failed'}
    Get-Item -LiteralPath $out | Select-Object FullName,Length
}
finally {
    if ($resourceFile -and (Test-Path -LiteralPath $resourceFile)) { Remove-Item -LiteralPath $resourceFile }
    Pop-Location
}
