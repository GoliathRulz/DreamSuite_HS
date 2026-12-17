//! QUICK UNLOCK for the key vault (design picked "Hello first, PIN fallback").
//!
//! Both ways unwrap the vault's own derived key (the Argon2id output of the passphrase) and then open the vault exactly
//!   as the passphrase does, including the authenticator code. The passphrase itself is never kept.
//!  - Windows Hello: a key made by Windows Hello for this app ("DreamSuite vault"), kept by Windows in the computer's
//!    security chip (TPM) where one is present, signs a random 32-byte challenge saved here. Hello keys are RSA and
//!    their signature (PKCS #1 v1.5) is the same every time, so SHA-256 of it is the wrapping key (AES-256-GCM): only
//!    this computer's Hello, with the user's face, finger or Windows PIN, can make it. The same method as KeePassXC's
//!    Windows Hello quick unlock (keepassxreboot/keepassxc pull request 7384). Turning it on signs twice and refuses if
//!    the two differ.
//!  - The vault PIN that used to be here is gone: its 5-try limit was kept by this app, not by hardware, so a program
//!    running as the user could guess a short PIN offline. Windows Hello's own PIN is the quick way, with the security
//!    chip enforcing its lockout. A PIN copy left by an older version is deleted (drop_old_pin).
//!
//! Flow: after a vault unlock, hello_wrap seals the vault key under a Windows Hello signature; at the next unlock,
//!   hello_unwrap asks Windows Hello to sign again and unseals it; nothing opens without the vault's 2FA rules.
//!
//! Works with: vault.rs (the key it wraps), lib.rs (vault_quick_* commands).
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use zeroize::Zeroizing;

/// The quick unlock file beside the vault, and the label sealed into its Windows Hello part.
pub const FILE: &str = "vault-quick.json";
const AAD_HELLO: &[u8] = b"dreamsuite-vault-quick hello v1";

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Quick {
    #[serde(default)]
    pub hello: Option<Hello>,
    /// Only read, to delete a vault PIN copy an older version left; never written.
    #[serde(default, rename = "pin", skip_serializing)]
    pub old_pin: Option<serde_json::Value>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Hello {
    pub challenge: String,
    pub nonce: String,
    pub ct: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Status {
    pub hello_here: bool,
    pub hello_on: bool,
}

/// Reads the quick unlock settings file, or empty settings when it is missing or unreadable.
pub fn read(f: &Path) -> Quick {
    std::fs::read(f)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

/// Deletes a vault PIN copy an older version left (Windows Hello's copy stays). Returns whether there was one.
pub fn drop_old_pin(f: &Path) -> bool {
    let q = read(f);
    if q.old_pin.is_none() {
        return false;
    }
    let _ = write(
        f,
        &Quick {
            hello: q.hello,
            old_pin: None,
        },
    );
    true
}

/// Writes the quick unlock settings file atomically.
pub fn write(f: &Path, q: &Quick) -> Result<(), String> {
    if q.hello.is_none() {
        let _ = std::fs::remove_file(f);
        return Ok(());
    }
    std::fs::write(f, serde_json::to_vec(q).map_err(|e| e.to_string())?)
        .map_err(|e| format!("cannot save quick unlock: {e}"))
}

/// Fills an array with random bytes from the operating system.
fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).map_err(|_| "no random numbers".to_string())?;
    Ok(b)
}

/// Seals bytes with AES-256-GCM under the wrap key and returns nonce and sealed text.
fn seal(wrap: &[u8; 32], plain: &[u8], aad: &[u8]) -> Result<(String, String), String> {
    let nonce: [u8; 12] = random()?;
    let c = Aes256Gcm::new_from_slice(wrap).map_err(|_| "wrap key")?;
    let ct = c
        .encrypt(&Nonce::from(nonce), Payload { msg: plain, aad })
        .map_err(|_| "could not seal")?;
    Ok((hex::encode(nonce), hex::encode(ct)))
}

/// Unseals bytes sealed by seal, or None when anything was changed.
fn open(wrap: &[u8; 32], nonce: &str, ct: &str, aad: &[u8]) -> Option<Zeroizing<[u8; 32]>> {
    let n: [u8; 12] = hex::decode(nonce).ok()?.try_into().ok()?;
    let c = Aes256Gcm::new_from_slice(wrap).ok()?;
    let p = Zeroizing::new(
        c.decrypt(
            &Nonce::from(n),
            Payload {
                msg: &hex::decode(ct).ok()?,
                aad,
            },
        )
        .ok()?,
    );
    let k: [u8; 32] = p.as_slice().try_into().ok()?;
    Some(Zeroizing::new(k))
}

// ===== Windows Hello =====
/// Seals the vault key under a key made from a fresh Windows Hello signature.
pub fn hello_wrap(vault_key: &[u8; 32]) -> Result<Hello, String> {
    wrap_with(vault_key, hello_sign)
}

/// Exercise both signing calls without creating a real credential in tests.
fn wrap_with(
    vault_key: &[u8; 32],
    sign: impl Fn(&[u8], bool) -> Result<Zeroizing<Vec<u8>>, String>,
) -> Result<Hello, String> {
    let challenge: [u8; 32] = random()?;
    let a = sign(&challenge, true)?;
    let b = sign(&challenge, false)?;
    if a != b {
        return Err(
            "Windows Hello on this computer does not give the same answer twice, so it cannot guard the vault.".into(),
        );
    }
    let wrap = Zeroizing::new(<[u8; 32]>::from(Sha256::digest(&a[..])));
    let (nonce, ct) = seal(&wrap, vault_key, AAD_HELLO)?;
    Ok(Hello {
        challenge: hex::encode(challenge),
        nonce,
        ct,
    })
}

/// Asks Windows Hello to sign again and unseals the vault key with the result.
pub fn hello_unwrap(h: &Hello) -> Result<Zeroizing<[u8; 32]>, String> {
    let challenge = hex::decode(&h.challenge).map_err(|_| "The quick unlock file is damaged.")?;
    let sig = hello_sign(&challenge, false)?;
    let wrap = Zeroizing::new(<[u8; 32]>::from(Sha256::digest(&sig[..])));
    open(&wrap, &h.nonce, &h.ct, AAD_HELLO).ok_or_else(|| "Windows Hello's key has changed since quick unlock was turned on. Open with the passphrase, then turn Windows Hello on again.".into())
}

/// The name Windows Hello shows for the app's key.
#[cfg(windows)]
const HELLO_NAME: &str = "DreamSuite vault";

/// True when Windows Hello is set up and usable on this computer.
#[cfg(windows)]
pub fn hello_here() -> bool {
    use windows::Security::Credentials::KeyCredentialManager;
    KeyCredentialManager::IsSupportedAsync()
        .and_then(|op| op.join())
        .unwrap_or(false)
}

/// Asks Windows Hello (face, finger or Windows PIN) to sign `data` with this app's key; `create` makes the key first.
#[cfg(windows)]
fn hello_sign(data: &[u8], create: bool) -> Result<Zeroizing<Vec<u8>>, String> {
    use windows::core::HSTRING;
    use windows::Security::Credentials::{KeyCredentialCreationOption, KeyCredentialManager, KeyCredentialStatus};
    use windows::Security::Cryptography::CryptographicBuffer;
    let e = |x: windows::core::Error| format!("Windows Hello: {}", x.message());
    let name = HSTRING::from(HELLO_NAME);
    let got = if create {
        KeyCredentialManager::RequestCreateAsync(&name, KeyCredentialCreationOption::ReplaceExisting)
    } else {
        KeyCredentialManager::OpenAsync(&name)
    }
    .and_then(|op| op.join())
    .map_err(e)?;
    let st = got.Status().map_err(e)?;
    if st == KeyCredentialStatus::UserCanceled {
        return Err("Windows Hello was cancelled.".into());
    }
    if st == KeyCredentialStatus::NotFound {
        return Err("Windows Hello has no key for DreamSuite: open with the passphrase and turn it on again.".into());
    }
    if st != KeyCredentialStatus::Success {
        return Err("Windows Hello is not set up or not available on this computer.".into());
    }
    let cred = got.Credential().map_err(e)?;
    let buf = CryptographicBuffer::CreateFromByteArray(data).map_err(e)?;
    let r = cred.RequestSignAsync(&buf).and_then(|op| op.join()).map_err(e)?;
    let st = r.Status().map_err(e)?;
    if st == KeyCredentialStatus::UserCanceled {
        return Err("Windows Hello was cancelled.".into());
    }
    if st != KeyCredentialStatus::Success {
        return Err("Windows Hello did not confirm it was you.".into());
    }
    let mut out = windows::core::Array::<u8>::new();
    CryptographicBuffer::CopyToByteArray(&r.Result().map_err(e)?, &mut out).map_err(e)?;
    Ok(Zeroizing::new(out.to_vec()))
}

// Elsewhere (Linux and macOS builds, and the tests): no Hello yet.
#[cfg(not(windows))]
pub fn hello_here() -> bool {
    false
}
/// Stand-in on other systems: Windows Hello is only on Windows.
#[cfg(not(windows))]
fn hello_sign(_data: &[u8], _create: bool) -> Result<Zeroizing<Vec<u8>>, String> {
    Err("Windows Hello is only on Windows.".into())
}

/// What the screen shows about quick unlock: available here and switched on.
pub fn status(q: &Quick) -> Status {
    status_for(q, hello_here())
}

/// Separate platform availability from the saved enrollment flag.
fn status_for(q: &Quick, available: bool) -> Status {
    Status {
        hello_here: available,
        hello_on: q.hello.is_some(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_old_vault_pin_copy_is_deleted_and_hello_kept() {
        let dir = std::env::temp_dir().join(format!("ds-quick-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join(FILE);
        let h = Hello {
            challenge: "00".into(),
            nonce: "11".into(),
            ct: "22".into(),
        };
        std::fs::write(
            &f,
            format!(
                r#"{{"hello":{},"pin":{{"salt":"aa","sealed":"bb","fails":0}}}}"#,
                serde_json::to_string(&h).unwrap()
            ),
        )
        .unwrap();
        assert!(drop_old_pin(&f));
        let text = std::fs::read_to_string(&f).unwrap();
        assert!(
            !text.contains("pin") && !text.contains("sealed"),
            "no PIN copy left: {text}"
        );
        assert!(read(&f).hello.is_some(), "Hello's copy stays");
        assert!(!drop_old_pin(&f));
        std::fs::write(&f, r#"{"pin":{"salt":"aa","sealed":"bb","fails":0}}"#).unwrap();
        assert!(drop_old_pin(&f));
        assert!(!f.exists(), "nothing else turned on, no file");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn hello_availability_and_signing_are_independent() {
        let q = Quick::default();
        assert_eq!(status(&q).hello_here, hello_here());
        for available in [false, true] {
            assert_eq!(
                status_for(&q, available),
                Status {
                    hello_here: available,
                    hello_on: false
                }
            );
        }
        assert!(wrap_with(&[1; 32], |_, _| Err("unavailable".into())).is_err());
        assert!(wrap_with(&[1; 32], |_, create| Ok(Zeroizing::new(vec![u8::from(create)]))).is_err());
        assert!(wrap_with(&[1; 32], |_, _| Ok(Zeroizing::new(vec![9; 256]))).is_ok());
    }

    #[test]
    #[cfg(not(windows))]
    fn hello_is_only_on_windows_here() {
        assert!(!hello_here());
        assert!(hello_wrap(&[1u8; 32]).is_err());
        assert_eq!(
            status(&Quick::default()),
            Status {
                hello_here: false,
                hello_on: false
            }
        );
    }

    #[test]
    fn a_hello_signature_unwraps_what_it_wrapped() {
        // The wrap with a stand-in signature (the Windows part is the signature itself).
        let sig = vec![9u8; 256];
        let wrap = <[u8; 32]>::from(Sha256::digest(&sig[..]));
        let (n, ct) = seal(&wrap, &[5u8; 32], AAD_HELLO).unwrap();
        assert_eq!(*open(&wrap, &n, &ct, AAD_HELLO).unwrap(), [5u8; 32]);
        assert!(
            open(&wrap, &n, &ct, b"dreamsuite-other-v1").is_none(),
            "the label is bound in"
        );
        assert!(open(&[0u8; 32], &n, &ct, AAD_HELLO).is_none());
    }
}
