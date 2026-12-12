//! QUICK UNLOCK for the key vault (Goliath, 2026-12-12: "I need this screen to work with biometrics and passcode as
//! well. I shouldn't have to type everything if I have a passcode. This said, I still want to keep the authenticator
//! code piece since this area is so sensitive."; design picked "Hello first, PIN fallback").
//!
//! Both ways unwrap the vault's own derived key (the Argon2id output of the passphrase) and then open the vault exactly
//! as the passphrase does, including the authenticator code. The passphrase itself is never kept.
//!  - Windows Hello: a key made by Windows Hello for this app ("DreamSuite vault"), kept by Windows in the computer's
//!    security chip (TPM) where one is present, signs a random 32-byte challenge saved here. Hello keys are RSA and
//!    their signature (PKCS #1 v1.5) is the same every time, so SHA-256 of it is the wrapping key (AES-256-GCM): only
//!    this computer's Hello, with the user's face, finger or Windows PIN, can make it. The same method as KeePassXC's
//!    Windows Hello quick unlock (keepassxreboot/keepassxc pull request 7384). Turning it on signs twice and refuses if
//!    the two differ.
//!  - The vault PIN: 6 to 12 digits, stretched with Argon2id (the vault's own settings) into the wrapping key, and the
//!    wrapped key then sealed with the user's Windows account (DPAPI), so the file alone is not enough. Five wrong PINs
//!    delete the PIN's copy: the passphrase is needed again.
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use zeroize::Zeroizing;

pub const FILE: &str = "vault-quick.json";
pub const PIN_TRIES: u32 = 5;
const AAD_HELLO: &[u8] = b"dreamsuite-vault-quick hello v1";
const AAD_PIN: &[u8] = b"dreamsuite-vault-quick pin v1";

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Quick { #[serde(default)] pub hello: Option<Hello>, #[serde(default)] pub pin: Option<Pin> }

#[derive(Serialize, Deserialize, Clone)]
pub struct Hello { pub challenge: String, pub nonce: String, pub ct: String }

#[derive(Serialize, Deserialize, Clone)]
pub struct Pin { pub salt: String, pub sealed: String, #[serde(default)] pub fails: u32 }

#[derive(Serialize, Debug, PartialEq)]
pub struct Status { pub hello_here: bool, pub hello_on: bool, pub pin_on: bool, pub pin_tries_left: u32 }

pub fn read(f: &Path) -> Quick { std::fs::read(f).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default() }

pub fn write(f: &Path, q: &Quick) -> Result<(), String> {
    if q.hello.is_none() && q.pin.is_none() { let _ = std::fs::remove_file(f); return Ok(()); }
    std::fs::write(f, serde_json::to_vec(q).map_err(|e| e.to_string())?).map_err(|e| format!("cannot save quick unlock: {e}"))
}

fn random<const N: usize>() -> Result<[u8; N], String> { let mut b = [0u8; N]; getrandom::fill(&mut b).map_err(|_| "no random numbers".to_string())?; Ok(b) }

fn seal(wrap: &[u8; 32], plain: &[u8], aad: &[u8]) -> Result<(String, String), String> {
    let nonce: [u8; 12] = random()?;
    let c = Aes256Gcm::new_from_slice(wrap).map_err(|_| "wrap key")?;
    let ct = c.encrypt(&Nonce::from(nonce), Payload { msg: plain, aad }).map_err(|_| "could not seal")?;
    Ok((hex::encode(nonce), hex::encode(ct)))
}

fn open(wrap: &[u8; 32], nonce: &str, ct: &str, aad: &[u8]) -> Option<Zeroizing<[u8; 32]>> {
    let n: [u8; 12] = hex::decode(nonce).ok()?.try_into().ok()?;
    let c = Aes256Gcm::new_from_slice(wrap).ok()?;
    let p = Zeroizing::new(c.decrypt(&Nonce::from(n), Payload { msg: &hex::decode(ct).ok()?, aad }).ok()?);
    let k: [u8; 32] = p.as_slice().try_into().ok()?;
    Some(Zeroizing::new(k))
}

/// A vault PIN: 6 to 12 digits, not all one digit and not a straight run (the screen lock's rule).
pub fn pin_ok(pin: &str) -> Result<(), String> {
    let d: Vec<u8> = pin.bytes().collect();
    if !(6..=12).contains(&d.len()) || !d.iter().all(|c| c.is_ascii_digit()) { return Err("A vault PIN is 6 to 12 digits.".into()); }
    let same = d.iter().all(|c| *c == d[0]);
    let up = d.windows(2).all(|w| w[1] == w[0] + 1);
    let down = d.windows(2).all(|w| w[0] == w[1] + 1);
    if same || up || down { return Err("Pick a PIN that is not one digit repeated or a straight run like 123456.".into()); }
    Ok(())
}

// ===== the PIN =====
pub fn pin_wrap(vault_key: &[u8; 32], pin: &str) -> Result<Pin, String> {
    pin_ok(pin)?;
    let salt: [u8; 16] = random()?;
    let wrap = crate::vault::derive(pin, &salt, crate::vault::KDF)?;
    let (n, ct) = seal(&wrap, vault_key, AAD_PIN)?;
    let inner = Zeroizing::new(format!("{n}:{ct}").into_bytes());
    Ok(Pin { salt: hex::encode(salt), sealed: hex::encode(os_seal(&inner)?), fails: 0 })
}

/// The vault key from the PIN, or None when the PIN does not match (the caller counts the failure).
pub fn pin_unwrap(p: &Pin, pin: &str) -> Result<Option<Zeroizing<[u8; 32]>>, String> {
    let salt: [u8; 16] = hex::decode(&p.salt).ok().and_then(|v| v.try_into().ok()).ok_or("The quick unlock file is damaged.")?;
    let inner = Zeroizing::new(os_open(&hex::decode(&p.sealed).map_err(|_| "The quick unlock file is damaged.")?)?);
    let text = std::str::from_utf8(&inner).map_err(|_| "The quick unlock file is damaged.")?;
    let (n, ct) = text.split_once(':').ok_or("The quick unlock file is damaged.")?;
    let wrap = crate::vault::derive(pin, &salt, crate::vault::KDF)?;
    Ok(open(&wrap, n, ct, AAD_PIN))
}

// ===== Windows Hello =====
pub fn hello_wrap(vault_key: &[u8; 32]) -> Result<Hello, String> {
    let challenge: [u8; 32] = random()?;
    let a = hello_sign(&challenge, true)?;
    let b = hello_sign(&challenge, false)?;
    if a != b { return Err("Windows Hello on this computer does not give the same answer twice, so it cannot guard the vault.".into()); }
    let wrap = Zeroizing::new(<[u8; 32]>::from(Sha256::digest(&a[..])));
    let (nonce, ct) = seal(&wrap, vault_key, AAD_HELLO)?;
    Ok(Hello { challenge: hex::encode(challenge), nonce, ct })
}

pub fn hello_unwrap(h: &Hello) -> Result<Zeroizing<[u8; 32]>, String> {
    let challenge = hex::decode(&h.challenge).map_err(|_| "The quick unlock file is damaged.")?;
    let sig = hello_sign(&challenge, false)?;
    let wrap = Zeroizing::new(<[u8; 32]>::from(Sha256::digest(&sig[..])));
    open(&wrap, &h.nonce, &h.ct, AAD_HELLO).ok_or_else(|| "Windows Hello's key has changed since quick unlock was turned on. Open with the passphrase, then turn Windows Hello on again.".into())
}

#[cfg(windows)]
const HELLO_NAME: &str = "DreamSuite vault";

#[cfg(windows)]
pub fn hello_here() -> bool {
    use windows::Security::Credentials::KeyCredentialManager;
    KeyCredentialManager::IsSupportedAsync().and_then(|op| op.join()).unwrap_or(false)
}

/// Asks Windows Hello (face, finger or Windows PIN) to sign `data` with this app's key; `create` makes the key first.
#[cfg(windows)]
fn hello_sign(data: &[u8], create: bool) -> Result<Zeroizing<Vec<u8>>, String> {
    use windows::core::HSTRING;
    use windows::Security::Credentials::{KeyCredentialCreationOption, KeyCredentialManager, KeyCredentialStatus};
    use windows::Security::Cryptography::CryptographicBuffer;
    let e = |x: windows::core::Error| format!("Windows Hello: {}", x.message());
    let name = HSTRING::from(HELLO_NAME);
    let got = if create { KeyCredentialManager::RequestCreateAsync(&name, KeyCredentialCreationOption::ReplaceExisting) } else { KeyCredentialManager::OpenAsync(&name) }
        .and_then(|op| op.join()).map_err(e)?;
    let st = got.Status().map_err(e)?;
    if st == KeyCredentialStatus::UserCanceled { return Err("Windows Hello was cancelled.".into()); }
    if st == KeyCredentialStatus::NotFound { return Err("Windows Hello has no key for DreamSuite: open with the passphrase and turn it on again.".into()); }
    if st != KeyCredentialStatus::Success { return Err("Windows Hello is not set up or not available on this computer.".into()); }
    let cred = got.Credential().map_err(e)?;
    let buf = CryptographicBuffer::CreateFromByteArray(data).map_err(e)?;
    let r = cred.RequestSignAsync(&buf).and_then(|op| op.join()).map_err(e)?;
    let st = r.Status().map_err(e)?;
    if st == KeyCredentialStatus::UserCanceled { return Err("Windows Hello was cancelled.".into()); }
    if st != KeyCredentialStatus::Success { return Err("Windows Hello did not confirm it was you.".into()); }
    let mut out = windows::core::Array::<u8>::new();
    CryptographicBuffer::CopyToByteArray(&r.Result().map_err(e)?, &mut out).map_err(e)?;
    Ok(Zeroizing::new(out.to_vec()))
}

/// Seals bytes with the user's Windows account (DPAPI, this user only).
#[cfg(windows)]
fn os_seal(b: &[u8]) -> Result<Vec<u8>, String> { dpapi(b, true) }
#[cfg(windows)]
fn os_open(b: &[u8]) -> Result<Vec<u8>, String> { dpapi(b, false) }

#[cfg(windows)]
fn dpapi(b: &[u8], protect: bool) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
    let input = CRYPT_INTEGER_BLOB { cbData: b.len() as u32, pbData: b.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if protect { CryptProtectData(&input, windows::core::w!("DreamSuite vault PIN"), None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out) }
        else { CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut out) }
            .map_err(|_| "Windows could not unseal the vault PIN for this account. Open with the passphrase and set the PIN again.".to_string())?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(Some(HLOCAL(out.pbData as *mut core::ffi::c_void)));
        Ok(v)
    }
}

// Elsewhere (Linux and macOS builds, and the tests): no Hello yet, and the PIN is not sealed a second time.
#[cfg(not(windows))]
pub fn hello_here() -> bool { false }
#[cfg(not(windows))]
fn hello_sign(_data: &[u8], _create: bool) -> Result<Zeroizing<Vec<u8>>, String> { Err("Windows Hello is only on Windows.".into()) }
#[cfg(not(windows))]
fn os_seal(b: &[u8]) -> Result<Vec<u8>, String> { Ok(b.to_vec()) }
#[cfg(not(windows))]
fn os_open(b: &[u8]) -> Result<Vec<u8>, String> { Ok(b.to_vec()) }

pub fn status(q: &Quick) -> Status {
    Status { hello_here: hello_here(), hello_on: q.hello.is_some(), pin_on: q.pin.is_some(),
        pin_tries_left: q.pin.as_ref().map(|p| PIN_TRIES.saturating_sub(p.fails)).unwrap_or(0) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pins_are_checked() {
        for bad in ["12345", "1234567890123", "111111", "123456", "987654", "12a456", ""] { assert!(pin_ok(bad).is_err(), "{bad}"); }
        assert!(pin_ok("402917").is_ok());
    }

    #[test]
    fn the_pin_unwraps_only_with_the_right_pin_and_a_changed_file_refuses() {
        let key = [7u8; 32];
        let p = pin_wrap(&key, "402917").unwrap();
        assert!(!p.sealed.contains(&hex::encode(key)), "the key is not stored plain");
        assert_eq!(*pin_unwrap(&p, "402917").unwrap().unwrap(), key);
        assert!(pin_unwrap(&p, "402918").unwrap().is_none());
        let mut bad = p.clone();
        bad.salt = hex::encode([0u8; 16]);
        assert!(pin_unwrap(&bad, "402917").unwrap().is_none());
        // the file only ever turns into "none" or the key, never a wrong key
        let dir = std::env::temp_dir().join(format!("ds-quick-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join(FILE);
        write(&f, &Quick { hello: None, pin: Some(p) }).unwrap();
        assert!(read(&f).pin.is_some());
        write(&f, &Quick::default()).unwrap();
        assert!(!f.exists(), "nothing turned on, no file");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn hello_is_only_on_windows_here() {
        assert!(!hello_here());
        assert!(hello_wrap(&[1u8; 32]).is_err());
        assert_eq!(status(&Quick::default()), Status { hello_here: false, hello_on: false, pin_on: false, pin_tries_left: 0 });
    }

    #[test]
    fn a_hello_signature_unwraps_what_it_wrapped() {
        // The wrap with a stand-in signature (the Windows part is the signature itself).
        let sig = vec![9u8; 256];
        let wrap = <[u8; 32]>::from(Sha256::digest(&sig[..]));
        let (n, ct) = seal(&wrap, &[5u8; 32], AAD_HELLO).unwrap();
        assert_eq!(*open(&wrap, &n, &ct, AAD_HELLO).unwrap(), [5u8; 32]);
        assert!(open(&wrap, &n, &ct, AAD_PIN).is_none(), "a Hello copy is not a PIN copy");
        assert!(open(&[0u8; 32], &n, &ct, AAD_HELLO).is_none());
    }
}
