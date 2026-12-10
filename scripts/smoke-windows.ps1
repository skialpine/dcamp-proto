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
function Wait-HeadingHeight {
    param(
        [System.Diagnostics.Process] $App,
        [scriptblock] $Check,
        [string] $Description,
        [int] $TimeoutSeconds = 8
    )
    $height = 0
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    while ($timer.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        $app.Refresh()
        if ($app.HasExited) {
            throw "dcamp exited while waiting for $Description with code $($app.ExitCode)"
        }
        if ($app.MainWindowHandle -ne [IntPtr]::Zero) {
            try {
                $window = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
                $match = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $heading)
                if ($match) {
                    $height = $match.Current.BoundingRectangle.Height
                    if ($height -gt 0 -and (& $Check $height)) {
                        return $height
                    }
                }
            } catch [System.Windows.Automation.ElementNotAvailableException] {
                # The WebView accessibility tree can be replaced during navigation.
            }
        }
        Start-Sleep -Milliseconds 250
    }
    throw "Timed out waiting for $Description (last heading height: $height)"
}

$app = Start-Process -FilePath (Join-Path $installPath 'dcamp-prototype.exe') -PassThru
try {
    $default = Wait-HeadingHeight $app { $true } 'the installed dcamp sign-in screen' 90
    Write-Host 'Installed dcamp reached the hosted sign-in screen.'
    $shell = New-Object -ComObject WScript.Shell
    if (!$shell.AppActivate($app.Id)) {
        throw 'Could not focus the installed dcamp window'
    }
    $shell.SendKeys('^=^=')
    $bigger = Wait-HeadingHeight $app { param($height) $height -gt $default } 'Ctrl+Equal to enlarge text'
    $shell.SendKeys('^-')
    $null = Wait-HeadingHeight $app { param($height) $height -lt $bigger -and $height -gt $default } 'Ctrl+Minus to reduce text'
    $shell.SendKeys('^0')
    $null = Wait-HeadingHeight $app { param($height) $height -eq $default } 'Ctrl+0 to reset text size'
    Write-Host 'Windows text-size shortcuts enlarged, reduced, and reset rendered text.'
} finally {
    if (!$app.HasExited) {
        Stop-Process -InputObject $app
    }
}
