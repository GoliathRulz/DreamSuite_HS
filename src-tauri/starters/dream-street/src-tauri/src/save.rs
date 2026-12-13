//! The saved game, sealed so only this computer's owner can open it (Goliath, 2026-12-13: "Secure", "Windows Hello").
//!  - The level and score live in progress.json in the app's own data folder, sealed with AES-256-GCM under a random
//!    data key.
//!  - The data key itself is sealed under a key made from a Windows Hello signature: Windows Hello (face, finger or
//!    Windows PIN) signs a random challenge with a key it keeps for this app, in the computer's security chip (TPM)
//!    where one is present. Only this computer's Hello, with its owner present, can make that signature again. The
//!    same method as DreamSuite's vault quick unlock (and KeePassXC's).
//!  - Turning it on signs twice and refuses when the two signatures differ, so a key that cannot sign the same way
//!    again never guards the game.
//! Flow: progress_open asks Windows Hello, unseals the data key and the saved game, and keeps the key in memory for
//! this run; progress_save seals the new level and score with it; nothing is saved before Hello has been asked.
//! Works with: src/lib.rs (the commands), src/desktop.js in the game (the buttons), docs/THREAT-MODEL.md.
use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use zeroize::Zeroizing;

/// The labels bound into each seal, so a sealed key can never be passed off as a sealed game or the other way round.
const AAD_KEY: &[u8] = b"dream-street data key v1";
const AAD_GAME: &[u8] = b"dream-street saved game v1";
/// The highest level and the score range a real game can reach; anything else is refused before it is saved.
pub const MAX_LEVEL: u32 = 999;
pub const SCORE_RANGE: (i64, i64) = (-1_000_000, 1_000_000_000);

/// The saved game itself: the level reached and the score.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Progress { pub level: u32, pub score: i64 }

/// What is on disk: the Hello challenge, the sealed data key and the sealed game.
#[derive(Serialize, Deserialize, Default)]
pub struct File { pub challenge: String, pub key_nonce: String, pub key_ct: String, #[serde(default)] pub game: Option<Sealed> }

/// One AES-256-GCM seal: its nonce and sealed text, both as hex.
#[derive(Serialize, Deserialize, Clone)]
pub struct Sealed { pub nonce: String, pub ct: String }

/// Fills an array with secure random bytes, or says why it could not.
fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).map_err(|_| "no secure random numbers on this computer".to_string())?;
    Ok(b)
}

/// Seals bytes under a 32-byte key with the given label.
fn seal(key: &[u8; 32], plain: &[u8], aad: &[u8]) -> Result<Sealed, String> {
    let nonce: [u8; 12] = random()?;
    let c = Aes256Gcm::new_from_slice(key).map_err(|_| "bad key")?;
    let ct = c.encrypt(&Nonce::from(nonce), Payload { msg: plain, aad }).map_err(|_| "could not seal")?;
    Ok(Sealed { nonce: hex::encode(nonce), ct: hex::encode(ct) })
}

/// Unseals bytes sealed by seal, or None when the key, the label or a single byte differs.
fn unseal(key: &[u8; 32], s: &Sealed, aad: &[u8]) -> Option<Zeroizing<Vec<u8>>> {
    let n: [u8; 12] = hex::decode(&s.nonce).ok()?.try_into().ok()?;
    let c = Aes256Gcm::new_from_slice(key).ok()?;
    Some(Zeroizing::new(c.decrypt(&Nonce::from(n), Payload { msg: &hex::decode(&s.ct).ok()?, aad }).ok()?))
}

/// Turns a Hello signature into the 32-byte key that seals the data key.
fn wrap_key(sig: &[u8]) -> Zeroizing<[u8; 32]> { Zeroizing::new(<[u8; 32]>::from(Sha256::digest(sig))) }

/// Checks a level and score are ones a real game can reach.
pub fn valid(p: &Progress) -> Result<(), String> {
    if p.level == 0 || p.level > MAX_LEVEL { return Err(format!("A level runs from 1 to {MAX_LEVEL}.")); }
    if p.score < SCORE_RANGE.0 || p.score > SCORE_RANGE.1 { return Err("That score is outside what a game can reach.".into()); }
    Ok(())
}

/// Makes a new file: a fresh data key sealed under a key from `sig`, the Hello signature of `challenge`.
pub fn new_file(challenge: &[u8; 32], sig: &[u8]) -> Result<(File, Zeroizing<[u8; 32]>), String> {
    let data_key = Zeroizing::new(random::<32>()?);
    let s = seal(&wrap_key(sig), &data_key[..], AAD_KEY)?;
    Ok((File { challenge: hex::encode(challenge), key_nonce: s.nonce, key_ct: s.ct, game: None }, data_key))
}

/// Opens a file with a fresh Hello signature: the data key, and the saved game when there is one.
pub fn open_file(f: &File, sig: &[u8]) -> Result<(Zeroizing<[u8; 32]>, Option<Progress>), String> {
    let k = unseal(&wrap_key(sig), &Sealed { nonce: f.key_nonce.clone(), ct: f.key_ct.clone() }, AAD_KEY)
        .ok_or("Windows Hello's key for Dream Street has changed, so this saved game cannot be opened. Start a new game; it saves under the new key.")?;
    let key: [u8; 32] = k.as_slice().try_into().map_err(|_| "The saved game is damaged.")?;
    let key = Zeroizing::new(key);
    let game = match &f.game {
        None => None,
        Some(g) => {
            let plain = unseal(&key, g, AAD_GAME).ok_or("The saved game was changed outside Dream Street, so it was not opened.")?;
            let p: Progress = serde_json::from_slice(&plain).map_err(|_| "The saved game is damaged.")?;
            valid(&p)?;
            Some(p)
        }
    };
    Ok((key, game))
}

/// Seals a checked level and score into the file with the data key.
pub fn put(f: &mut File, key: &[u8; 32], p: &Progress) -> Result<(), String> {
    valid(p)?;
    f.game = Some(seal(key, &serde_json::to_vec(p).map_err(|e| e.to_string())?, AAD_GAME)?);
    Ok(())
}

/// Reads the file, or None when there is none yet.
pub fn read(path: &Path) -> Result<Option<File>, String> {
    match std::fs::read(path) {
        Ok(b) => serde_json::from_slice(&b).map(Some).map_err(|_| "The saved game is damaged.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("cannot read the saved game: {e}")),
    }
}

/// Writes the file through a temporary copy, so a crash mid-write never leaves half a file.
pub fn write(path: &Path, f: &File) -> Result<(), String> {
    if let Some(d) = path.parent() { std::fs::create_dir_all(d).map_err(|e| format!("cannot make the save folder: {e}"))?; }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(f).map_err(|e| e.to_string())?).map_err(|e| format!("cannot save: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| format!("cannot save: {e}"))
}

/// A fresh random challenge for Windows Hello to sign.
pub fn challenge() -> Result<[u8; 32], String> { random() }

// ===== Windows Hello =====
#[cfg(windows)]
const HELLO_NAME: &str = "Dream Street saved game";

/// True when Windows Hello is set up and usable on this computer.
#[cfg(windows)]
pub fn hello_here() -> bool {
    use windows::Security::Credentials::KeyCredentialManager;
    KeyCredentialManager::IsSupportedAsync().and_then(|op| op.join()).unwrap_or(false)
}

/// Asks Windows Hello (face, finger or Windows PIN) to sign `data` with this app's key; `create` makes the key first.
#[cfg(windows)]
pub fn hello_sign(data: &[u8], create: bool) -> Result<Zeroizing<Vec<u8>>, String> {
    use windows::core::HSTRING;
    use windows::Security::Credentials::{KeyCredentialCreationOption, KeyCredentialManager, KeyCredentialStatus};
    use windows::Security::Cryptography::CryptographicBuffer;
    let e = |x: windows::core::Error| format!("Windows Hello: {}", x.message());
    let name = HSTRING::from(HELLO_NAME);
    let got = if create { KeyCredentialManager::RequestCreateAsync(&name, KeyCredentialCreationOption::ReplaceExisting) } else { KeyCredentialManager::OpenAsync(&name) }
        .and_then(|op| op.join()).map_err(e)?;
    let st = got.Status().map_err(e)?;
    if st == KeyCredentialStatus::UserCanceled { return Err("Windows Hello was cancelled.".into()); }
    if st == KeyCredentialStatus::NotFound { return Err("NOT_FOUND".into()); }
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

/// Elsewhere (Linux and macOS builds, and the tests): no Windows Hello.
#[cfg(not(windows))]
pub fn hello_here() -> bool { false }
/// Stand-in on other systems: Windows Hello is only on Windows, so nothing is saved or installed there.
#[cfg(not(windows))]
pub fn hello_sign(_data: &[u8], _create: bool) -> Result<Zeroizing<Vec<u8>>, String> { Err("Windows Hello is only on Windows.".into()) }

/// Signs `data` with this app's Hello key, making the key first when Windows has none (or lost it); a new key is
/// checked to sign the same way twice. Returns the signature and whether the key is new.
pub fn hello_sign_or_make(data: &[u8]) -> Result<(Zeroizing<Vec<u8>>, bool), String> {
    match hello_sign(data, false) {
        Ok(s) => Ok((s, false)),
        Err(e) if e == "NOT_FOUND" => {
            let a = hello_sign(data, true)?;
            let b = hello_sign(data, false)?;
            if a != b { return Err("Windows Hello on this computer does not give the same answer twice, so it cannot guard the saved game.".into()); }
            Ok((a, true))
        }
        Err(e) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_saved_game_opens_only_with_the_same_hello_signature() {
        let ch = [7u8; 32];
        let sig = vec![9u8; 256];
        let (mut f, key) = new_file(&ch, &sig).unwrap();
        put(&mut f, &key, &Progress { level: 4, score: 1250 }).unwrap();
        let (k2, g) = open_file(&f, &sig).unwrap();
        assert_eq!(*k2, *key);
        assert_eq!(g, Some(Progress { level: 4, score: 1250 }));
        assert!(open_file(&f, &[8u8; 256]).is_err(), "another signature must not open it");
    }

    #[test]
    fn a_changed_saved_game_is_refused() {
        let sig = vec![3u8; 256];
        let (mut f, key) = new_file(&[1u8; 32], &sig).unwrap();
        put(&mut f, &key, &Progress { level: 2, score: 300 }).unwrap();
        let mut g = f.game.clone().unwrap();
        let mut ct = hex::decode(&g.ct).unwrap(); ct[0] ^= 1; g.ct = hex::encode(ct);
        f.game = Some(g);
        assert!(open_file(&f, &sig).unwrap_err().contains("changed outside"));
        // The data key's seal cannot stand in for the game's: the labels differ.
        let swapped = File { game: Some(Sealed { nonce: f.key_nonce.clone(), ct: f.key_ct.clone() }), ..f };
        assert!(open_file(&swapped, &sig).is_err());
    }

    #[test]
    fn only_real_levels_and_scores_are_saved() {
        let (mut f, key) = new_file(&[2u8; 32], &[5u8; 64]).unwrap();
        assert!(put(&mut f, &key, &Progress { level: 0, score: 0 }).is_err());
        assert!(put(&mut f, &key, &Progress { level: MAX_LEVEL + 1, score: 0 }).is_err());
        assert!(put(&mut f, &key, &Progress { level: 3, score: i64::MAX }).is_err());
        assert!(f.game.is_none(), "nothing was sealed");
        assert!(put(&mut f, &key, &Progress { level: 3, score: -40 }).is_ok());
    }

    #[test]
    fn the_file_round_trips_on_disk_and_hello_is_only_on_windows() {
        let d = std::env::temp_dir().join(format!("ds-save-{}", std::process::id()));
        let p = d.join("progress.json");
        assert!(read(&p).unwrap().is_none());
        let (f, _) = new_file(&[4u8; 32], &[6u8; 32]).unwrap();
        write(&p, &f).unwrap();
        assert_eq!(read(&p).unwrap().unwrap().key_ct, f.key_ct);
        std::fs::write(&p, b"not json").unwrap();
        assert!(read(&p).is_err());
        let _ = std::fs::remove_dir_all(d);
        if !cfg!(windows) { assert!(!hello_here()); assert!(hello_sign_or_make(b"x").is_err()); }
    }
}
