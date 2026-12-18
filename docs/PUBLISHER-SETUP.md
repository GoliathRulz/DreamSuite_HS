# Set up desktop signing

Choose **Download signing guide** when creating a Mission. Skip it for a web app or a local prototype.
For an existing Mission, open **Missions > Sign a Windows or Mac download**. Switch platforms there.
The walkthrough reads local Mission status and opens the linked repository's settings. It never signs,
sends credentials, grants production approval or installs a workflow into a different repository.

The workflows below belong to DreamSuite Harness Studio. In another Mission, use its own repository,
publisher identity, protected environments and packaging steps. Never grant another project access to
DreamSuite's release credentials. The commands assume a Tauri app, the documented paths and both PC targets.

## One-time controls

In **GitHub > Settings > Environments**, restrict each environment to the branch named main, require the
release owner's approval, and protect changes to release jobs. Verify the commit and its tests before approving.
Keep private keys, identity documents, passwords and two-factor codes out of project folders, logs and chat.

## Windows from a Windows PC

1. Open [Azure](https://portal.azure.com/), choose **Subscriptions**, then the intended subscription.
   Under **Resource providers** register **Microsoft.CodeSigning** and wait for Registered.
2. Search for **Artifact Signing accounts** and choose **Create**. Choose a resource group, supported region
   and unique account name. Review Basic pricing and eligibility before starting billing.
3. On the new account, use **Access control (IAM) > Add role assignment** to give the person verifying
   identity **Artifact Signing Identity Verifier**. Under **Identity validations** choose Organization
   or Individual, then **New identity > Public**. For individual verification use matching individual
   billing and government ID. Complete the checks with Microsoft and respond to any Action Required notice.
4. After validation, use **Certificate profiles > Create > Public Trust**. Choose a unique name, program
   None and your verified legal identity. Leave optional address fields out. Check the subject preview.
5. In **Microsoft Entra ID > App registrations**, create a single-tenant app for this release.
   Under **Certificates & secrets > Federated credentials**, add a credential for the GitHub environment.
   Use issuer `https://token.actions.githubusercontent.com` and audience `api://AzureADTokenExchange`.
   Use **Other issuer** when the GitHub template cannot represent the exact subject. For DreamSuite it is

   ```text
   repo:GoliathRulz@61953315/DreamSuite_HS@1491612860:environment:windows-publisher
   ```

   For another repository, check its subject using
   `gh api repos/OWNER/REPO/actions/oidc/customization/sub`. Match its own subject prefix and environment.
   Avoid wildcard subjects, client secrets and subscription-wide roles.
6. On the **certificate profile**, give that release application's service principal **Artifact Signing
   Certificate Profile Signer**. Scope the grant to that profile. No subscription owner grant is needed.
7. In GitHub's **windows-publisher** environment, add these **environment variables**.

| Name | Source |
| --- | --- |
| AZURE_CLIENT_ID | Application (client) ID of the Entra app |
| AZURE_TENANT_ID | Directory (tenant) ID |
| AZURE_SUBSCRIPTION_ID | Azure subscription ID |
| SIGN_ENDPOINT | Regional HTTPS endpoint shown on the signing account |
| SIGN_ACCOUNT | Artifact Signing account name |
| SIGN_PROFILE | Public Trust certificate profile name |
| WINDOWS_PUBLISHER | Exact publisher common name, without the CN= prefix |

8. In **Actions > build > Run workflow**, select main, leave build on, turn release off and set
   **sign_test** on. Approve the verified commit in the environment prompt. The rehearsal consumes real
   signatures. It publishes nothing and does not update the feed. Check the signing history in Azure.
9. For a release, use the normal reviewed build with sign_test off. The workflow signs and timestamps
   the PC app and Runner, packages the app, then signs and timestamps the installer. Windows validates
   each signature and timestamp. Only then are updater and post-quantum signatures made. A failed check
   blocks release. Verify a downloaded installer in **Properties > Digital Signatures** and test updates.
   A valid signature does not guarantee that SmartScreen has enough reputation.

Deleting the signing account stops new signing. Existing trusted timestamps survive account deletion
subject to normal trust and revocation checks. Never revoke a certificate merely to stop billing.

[Microsoft setup](https://learn.microsoft.com/azure/artifact-signing/quickstart) |
[Signing roles](https://learn.microsoft.com/azure/artifact-signing/tutorial-assign-roles) |
[GitHub subject formats](https://docs.github.com/en/actions/reference/security/oidc) |
[Microsoft FAQ](https://learn.microsoft.com/azure/artifact-signing/faq)

## Mac from a Windows PC

1. Sign in at [Apple Developer](https://developer.apple.com/account/). Confirm active paid membership,
   the public legal name, Account Holder role and Team ID. Use Developer ID Application for a direct DMG.
2. From Windows PowerShell with Git for Windows installed, run the first block once. Store the requested
   private key passphrase securely. Stop on errors. No Mac purchase is required for hosted builds.

```powershell
$ssl = 'C:\Program Files\Git\usr\bin\openssl.exe'
$dir = Join-Path $env:LOCALAPPDATA 'DreamSuite-Apple-Signing'
New-Item -Type Directory -Path $dir -ErrorAction Stop | Out-Null
Set-Location -LiteralPath $dir -ErrorAction Stop
& $ssl req -new -newkey rsa:2048 -sha256 -subj '/CN=DreamSuite Developer ID' -keyout private.pem -out DreamSuite.certSigningRequest
if ($LASTEXITCODE) { throw 'Request failed' }
& $ssl req -in DreamSuite.certSigningRequest -verify -noout
if ($LASTEXITCODE) { throw 'Request verification failed' }
explorer.exe $dir
```

3. In the left sidebar choose [Certificates](https://developer.apple.com/account/resources/certificates/list).
   Skip Profiles. Press **+** beside Certificates, scroll down under Software, select **Developer ID Application**
   and click Continue. Keep any existing Distribution Managed certificate. The new certificate must match
   the request generated on this PC so that the P12 contains its matching key. If the option is unavailable,
   check that you are the Account Holder on the correct team. Under Choose File enter
   `%LOCALAPPDATA%\DreamSuite-Apple-Signing\DreamSuite.certSigningRequest`. Click Continue and Download.
   Upload only the request. If Explorer did not open, press Windows + R and enter
   `%LOCALAPPDATA%\DreamSuite-Apple-Signing`. Save the returned
   certificate as apple.cer in that folder. In the same window, enter the original passphrase when asked
   and a new export password for the P12. Verify the legal name and Team ID. Back up the key securely.

```powershell
if (Test-Path DreamSuite.p12) { throw 'Preserve the previous P12' }
& $ssl x509 -inform DER -in apple.cer -out apple.pem
if ($LASTEXITCODE) { throw 'Check apple.cer' }
& $ssl x509 -in apple.pem -noout -subject -dates
& $ssl pkcs12 -export -inkey private.pem -in apple.pem -out DreamSuite.p12
if ($LASTEXITCODE) { throw 'Export failed' }
& $ssl pkcs12 -in DreamSuite.p12 -noout
if ($LASTEXITCODE) { throw 'Verification failed' }
```

4. Under [Apple Account](https://account.apple.com/) choose **Sign-In and Security > App-Specific Passwords**.
   Generate one for notarization. Put the following **environment secrets** in **mac-release**.

| Name | Value |
| --- | --- |
| APPLE_ID | Apple sign-in email |
| APPLE_TEAM_ID | Team ID from membership details |
| APPLE_PASSWORD | App-specific password only |
| APPLE_CERTIFICATE_PASSWORD | P12 export password |
| APPLE_CERTIFICATE | Base64 P12, via the command below |

Confirm the destination with `gh auth status`. Run only for the named DreamSuite repository.
This passes the package directly to GitHub without placing it on the clipboard.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$dir\DreamSuite.p12")) | gh secret set APPLE_CERTIFICATE --repo GoliathRulz/DreamSuite_HS --env mac-release
```

5. Run **Actions > Mac build verification** on main without signing first. When both architectures
   pass, run again with **sign** enabled. Review and approve the commit. Both native builds must pass
   before the temporary signing keychain can be used. Apple receives the disk images for notarization.
   Only after both pass signing, notarization, stapling and Gatekeeper checks does the workflow upload
   **verified-mac-downloads** and SHA256SUMS for review. Workflow artifacts in public repositories can
   be downloaded by signed-in readers. This does not create a public release or change the updater.
6. Verify checksums, mount each image and test clean install, launch, permissions, upgrades, rollback
   and removal on the matching Mac architecture before listing either on the website.

[Apple certificates](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) |
[Apple packaging](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution)
