$ErrorActionPreference = 'Stop'

$installers = @(Get-ChildItem -File -Path package -Filter '*.exe')
if ($installers.Count -ne 1) {
    throw "Expected one Windows installer, found $($installers.Count)"
}
$installPath = Join-Path $env:RUNNER_TEMP 'dcamp-smoke'
$setup = Start-Process -FilePath $installers[0].FullName -ArgumentList @('/S', "/D=$installPath") -Wait -PassThru
if ($setup.ExitCode -ne 0) {
    throw "dcamp installer exited with code $($setup.ExitCode)"
}

Add-Type -AssemblyName UIAutomationClient
$heading = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty,
    'Welcome to dcamp'
)
$app = Start-Process -FilePath (Join-Path $installPath 'dcamp-prototype.exe') -PassThru
try {
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt 90) {
        $app.Refresh()
        if ($app.HasExited) {
            throw "dcamp exited before sign-in with code $($app.ExitCode)"
        }
        if ($app.MainWindowHandle -ne [IntPtr]::Zero) {
            try {
                $window = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
                $match = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $heading)
                if ($match) {
                    Write-Host 'Installed dcamp reached the hosted sign-in screen.'
                    return
                }
            } catch [System.Windows.Automation.ElementNotAvailableException] {
                # The WebView accessibility tree can be replaced during navigation.
            }
        }
        Start-Sleep -Seconds 1
    }
    throw 'Timed out waiting for the installed dcamp sign-in screen'
} finally {
    if (!$app.HasExited) {
        Stop-Process -InputObject $app
    }
}
