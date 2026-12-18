# Verify publisher identity and timestamp trust for the exact Windows payloads.
# Flow: reject unsigned, catalog-only, unexpected, missing or untimestamped files before publication.
# Works with: build.yml and the Windows SDK SignTool.
param([Parameter(Mandatory)][ValidateSet('binaries','final')][string]$Stage)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($env:EXPECTED_PUBLISHER)) { throw 'No expected Windows publisher configured' }
$root = 'src-tauri/target/release'
$targets = @("$root/dreamsuite-hs.exe","$root/runner-pack.exe")
if ($Stage -eq 'final') {
    $installers = @(Get-ChildItem "$root/bundle/nsis" -Filter '*.exe' -File)
    if ($installers.Count -ne 1) { throw 'Expected one signed installer' }
    $targets += $installers[0].FullName
}
$sdk = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
$tool = Get-ChildItem "$sdk\*\x64\signtool.exe" -File | Sort-Object FullName -Descending | Select-Object -First 1
if (!$tool) { throw 'Missing Windows SDK SignTool' }
foreach ($file in $targets) {
    $sig = Get-AuthenticodeSignature -LiteralPath $file
    if ($sig.Status -ne 'Valid' -or $sig.SignatureType -ne 'Authenticode' -or !$sig.TimeStamperCertificate) {
        throw "Missing or invalid embedded signature or timestamp on $file"
    }
    $publisher = $sig.SignerCertificate.GetNameInfo('SimpleName',$false)
    if ($publisher -cne $env:EXPECTED_PUBLISHER) { throw "Unexpected publisher on $file" }
    & $tool.FullName verify /pa /all /tw "$file"
    if ($LASTEXITCODE -ne 0) { throw "Signature or timestamp did not verify on $file" }
    Get-FileHash -LiteralPath $file -Algorithm SHA256
}
