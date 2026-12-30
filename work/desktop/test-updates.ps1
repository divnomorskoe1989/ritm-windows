$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$dir = Join-Path ([IO.Path]::GetTempPath()) ('ritm-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
Push-Location $dir
try {
    @'
using System.IO;
using System.Reflection;
[assembly:AssemblyVersion("2.10.0.0")]
[assembly:AssemblyProduct("\u0420\u0438\u0442\u043c")]
class Candidate {
    static void Main(string[] args) {
        if (args.Length==2 && args[0]=="--ritm-updated") File.WriteAllText("started.txt","yes");
    }
}
'@ | Set-Content candidate.cs -Encoding utf8
    & $compiler /nologo /target:winexe /codepage:65001 candidate.cs
    if ($LASTEXITCODE) {throw 'Failed to build test candidate'}
    Set-Content repo.txt 'sample/ritm' -NoNewline -Encoding ascii
    & $compiler /nologo /target:exe /codepage:65001 /out:Test.exe /resource:repo.txt,ritm-repository.txt /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Net.Http.dll "$PSScriptRoot\Updates.cs" "$PSScriptRoot\UpdateTest.cs"
    if ($LASTEXITCODE) {throw 'Failed to build test'}
    & .\Test.exe
    if ($LASTEXITCODE) {throw 'Test failed'}
    for ($i=0; $i -lt 100 -and !(Test-Path started.txt); ++$i) { Start-Sleep -Milliseconds 100 }
    if (!(Test-Path started.txt) -or (Get-FileHash Test.exe).Hash -ne (Get-FileHash candidate.exe).Hash) {throw 'Replacement failed'}
    Write-Output 'New version launched in isolated directory'
    Start-Sleep -Milliseconds 500
} finally {
    Pop-Location
    Get-ChildItem -LiteralPath $dir -File | Remove-Item -Force
    Remove-Item -LiteralPath $dir
}
