# Exercise a Windows package only on a disposable hosted test machine.
# Flow: install in a fresh path, observe two windows and normal exits, then uninstall.
# Works with: build.yml and the NSIS bundle from the current run.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'A fresh GitHub Windows runner is required.'
}
$files = @(Get-ChildItem src-tauri/target/release/bundle/nsis -Filter '*-setup.exe' -File)
if ($files.Count -ne 1) { throw 'Expected one NSIS installer' }
$destination = Join-Path $env:RUNNER_TEMP ('ds-install-' + [guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $destination) { throw 'Install folder already exists' }
$installer = Start-Process -FilePath $files[0].FullName -ArgumentList "/S /D=$destination" -WindowStyle Hidden -PassThru
if (!$installer.WaitForExit(180000) -or $installer.ExitCode -ne 0) { throw 'Windows installation failed' }
$exe = Join-Path $destination 'dreamsuite-hs.exe'
if ((Get-FileHash -LiteralPath $exe).Hash -ne (Get-FileHash src-tauri/target/release/dreamsuite-hs.exe).Hash) {
    throw 'Unexpected installed executable'
}
foreach ($cycle in 1,2) {
    $app = Start-Process -FilePath $exe -PassThru
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        Start-Sleep -Seconds 1
        $app.Refresh()
        if ($app.HasExited) { throw 'Desktop exited at startup' }
        if ($app.MainWindowHandle -ne [IntPtr]::Zero) { break }
    }
    Start-Sleep -Seconds 8
    $app.Refresh()
    if ($app.HasExited -or $app.MainWindowHandle -eq [IntPtr]::Zero -or !$app.Responding) {
        throw 'No responsive desktop window'
    }
    if (!$app.CloseMainWindow() -or !$app.WaitForExit(30000)) { throw 'Desktop did not quit normally' }
    Write-Output "Windows launch and quit $cycle passed"
}
$remove = Start-Process -FilePath (Join-Path $destination 'uninstall.exe') -ArgumentList '/S' -WindowStyle Hidden -PassThru
if (!$remove.WaitForExit(90000) -or $remove.ExitCode -ne 0) { throw 'Uninstall failed' }
for ($attempt = 0; $attempt -lt 60 -and (Test-Path -LiteralPath $exe); $attempt++) { Start-Sleep -Seconds 1 }
if (Test-Path -LiteralPath $exe) { throw 'Installed binary still present' }
