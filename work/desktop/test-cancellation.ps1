$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$test = Join-Path $PSScriptRoot ('MeetingCancelTest-' + [guid]::NewGuid().ToString('N') + '.exe')
Push-Location $PSScriptRoot
try {
    & $compiler /nologo /target:exe /define:CANCEL_TEST /codepage:65001 "/out:$test" `
        /r:System.Windows.Forms.dll /r:System.Web.dll /r:System.Web.Extensions.dll `
        /r:System.Net.Http.dll /r:System.Security.dll `
        Google.cs CalendarSubscriptions.cs People.cs MeetingReminders.cs Recurrence.cs Following.cs MeetingCancelTest.cs
    if ($LASTEXITCODE) { throw 'Could not compile the cancellation test' }
    & $test
    if ($LASTEXITCODE) { throw 'Meeting cancellation test failed' }
}
finally {
    if (Test-Path -LiteralPath $test) { Remove-Item -LiteralPath $test }
    Pop-Location
}
