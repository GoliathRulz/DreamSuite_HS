# Test the release gate with real Windows trust checks on copies of the installed Node executable.
# Flow: accept an intact timestamped file, then reject wrong identity, missing time, tampering and an extra installer.
# Works with: verify-publisher.ps1 and the Windows SDK.
$ErrorActionPreference = 'Stop'
$check = Join-Path $PSScriptRoot 'verify-publisher.ps1'
$node = (Get-Command node.exe).Source
$env:EXPECTED_PUBLISHER = (Get-AuthenticodeSignature $node).SignerCertificate.GetNameInfo('SimpleName',$false)
$folder = New-Item -Type Directory (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
Push-Location $folder
# A refusal must have the expected reason.
function Confirm-Refusal([string]$message) {
    try { & $check -Stage final | Out-Null }
    catch {
        if ($_.Exception.Message -notlike "$message*") { throw }
        return
    }
    throw "Expected refusal: $message"
}
try {
    $root = 'src-tauri/target/release'
    New-Item -Type Directory "$root/bundle/nsis" -Force | Out-Null
    foreach ($name in 'dreamsuite-hs.exe','runner-pack.exe','bundle/nsis/demo-setup.exe') {
        Copy-Item -LiteralPath $node -Destination "$root/$name"
    }
    & $check -Stage final | Out-Null
    $expected = $env:EXPECTED_PUBLISHER
    $env:EXPECTED_PUBLISHER = 'Wrong publisher'
    Confirm-Refusal 'Unexpected publisher'
    $env:EXPECTED_PUBLISHER = $expected
    # Simulate valid Authenticode with a missing timestamp without issuing a certificate.
    & {
        function Get-AuthenticodeSignature($LiteralPath) {
            [pscustomobject]@{Status='Valid';SignatureType='Authenticode';TimeStamperCertificate=$null}
        }
        Confirm-Refusal 'Missing or invalid'
    }
    Add-Content "$root/dreamsuite-hs.exe" 'tamper'
    Confirm-Refusal 'Missing or invalid'
    Set-Content "$root/dreamsuite-hs.exe" 'unsigned'
    Confirm-Refusal 'Missing or invalid'
    Set-Content "$root/bundle/nsis/extra.exe" 'extra'
    Confirm-Refusal 'Expected one signed installer'
    Write-Output 'Windows publisher verification and rejection checks passed'
} finally {
    Pop-Location
    if ($folder.Parent.FullName -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
        Remove-Item -LiteralPath $folder.FullName -Recurse -Force
    }
}