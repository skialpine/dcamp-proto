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
Add-Type @'
using System.Runtime.InteropServices;

public static class DcampKeyboard {
    [DllImport("user32.dll")]
    private static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);

    public static void Ctrl(byte key) {
        const byte control = 0x11;
        const uint keyUp = 2;
        keybd_event(control, 0, 0, System.UIntPtr.Zero);
        keybd_event(key, 0, 0, System.UIntPtr.Zero);
        keybd_event(key, 0, keyUp, System.UIntPtr.Zero);
        keybd_event(control, 0, keyUp, System.UIntPtr.Zero);
    }
}
'@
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
    Write-Host "Installed dcamp reached the hosted sign-in screen (heading height: $default)."
    $shell = New-Object -ComObject WScript.Shell
    if (!$shell.AppActivate($app.Id)) {
        throw 'Could not focus the installed dcamp window'
    }
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
    $edit = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Edit
    )
    $email = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $edit)
    if (!$email) {
        throw 'Could not find the sign-in email field'
    }
    $email.SetFocus()
    [DcampKeyboard]::Ctrl(0xBB) # VK_OEM_PLUS (the Equal key on the runner)
    $first = Wait-HeadingHeight $app { param($height) $height -gt $default } 'Ctrl+Equal to enlarge text'
    [DcampKeyboard]::Ctrl(0xBB)
    $bigger = Wait-HeadingHeight $app { param($height) $height -gt $first } 'Ctrl+Equal to enlarge text again'
    [DcampKeyboard]::Ctrl(0xBD) # VK_OEM_MINUS
    $null = Wait-HeadingHeight $app { param($height) $height -lt $bigger -and $height -gt $default } 'Ctrl+Minus to reduce text'
    [DcampKeyboard]::Ctrl(0x30) # VK_0
    $null = Wait-HeadingHeight $app { param($height) $height -eq $default } 'Ctrl+0 to reset text size'
    Write-Host 'Windows text-size shortcuts enlarged, reduced, and reset rendered text.'
} finally {
    if (!$app.HasExited) {
        Stop-Process -InputObject $app
    }
}
