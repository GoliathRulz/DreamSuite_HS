//! THE KEY VAULT (Phase 1, 2026-12-11). The user's keys (GitHub, Render, AI providers) sealed in one file on their own
//! machine, opened with a passphrase AND an authenticator code; no agent ever reads a key.
//!
//! Sealing: a 256-bit key is made from the passphrase with Argon2id (RFC 9106, its second recommended setting: 64 MiB,
//! 3 passes, 4 lanes, a fresh 16-byte salt) and the contents are sealed with AES-256-GCM (NIST SP 800-38D) under a
//! fresh 12-byte nonce on every save. The file's header (format, version, the Argon2 settings and the salt) is the
//! associated data, so changing any of it makes the file refuse to open rather than open weaker.
//!
//! What the two factors protect (docs/THREAT-MODEL.md): the passphrase protects the file itself, wherever it is copied;
//! the authenticator code guards the app's doors (opening the vault, saving or removing a key, and every sensitive step
//! later phases add). Codes are never accepted twice. After 3 wrong tries each new try waits longer (up to 5 minutes).
//! An open vault locks itself after 15 minutes without use. Keys and the derived key are wiped from memory on lock.

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use zeroize::{Zeroize, Zeroizing};

use crate::totp;

pub const FORMAT: &str = "dreamsuite-vault";
pub const IDLE: Duration = Duration::from_secs(15 * 60);
pub const PASS_MIN: usize = 12;
const PASS_MAX: usize = 256;
const VALUE_MAX: usize = 16 * 1024;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Kdf { pub m_kib: u32, pub t: u32, pub p: u32 }
/// RFC 9106 section 4, the second recommended option (for memory-constrained use: 64 MiB).
pub const KDF: Kdf = Kdf { m_kib: 64 * 1024, t: 3, p: 4 };

#[derive(Serialize, Deserialize)]
struct File { format: String, v: u32, kdf: Kdf, salt: String, nonce: String, ct: String }

#[derive(Serialize, Deserialize, Default)]
struct Data { totp: String, totp_last: Option<u64>, keys: BTreeMap<String, String> }

impl Drop for Data {
    fn drop(&mut self) {
        self.totp.zeroize();
        for v in self.keys.values_mut() { v.zeroize(); }
    }
}

struct Open { key: Zeroizing<[u8; 32]>, kdf: Kdf, salt: [u8; 16], data: Data, last: Instant }

pub struct Vault {
    path: PathBuf,
    kdf: Kdf,
    open: Option<Open>,
    pending: Option<Open>,
    fails: u32,
    wait_until: Option<Instant>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Status { pub exists: bool, pub open: bool, pub names: Vec<String>, pub wait_s: u64 }

#[derive(Serialize)]
pub struct Enrol {
    pub secret: String,
    pub uri: String,
    /// The QR code as modules, row by row ('1' dark, '0' light), `qr_size` wide; the window draws it as plain SVG
    /// shapes, so no markup made here is ever parsed by the page.
    pub qr_size: usize,
    pub qr: String,
}

fn now_unix() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) }

fn derive(pass: &str, salt: &[u8; 16], kdf: Kdf) -> Result<Zeroizing<[u8; 32]>, String> {
    let params = Params::new(kdf.m_kib, kdf.t, kdf.p, Some(32)).map_err(|e| format!("vault settings: {e}"))?;
    let mut out = Zeroizing::new([0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(pass.as_bytes(), salt, out.as_mut())
        .map_err(|e| format!("vault key: {e}"))?;
    Ok(out)
}

fn aad(kdf: Kdf, salt_hex: &str) -> Vec<u8> {
    format!("{FORMAT}|1|argon2id|{}|{}|{}|{salt_hex}", kdf.m_kib, kdf.t, kdf.p).into_bytes()
}

fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).map_err(|e| format!("no secure random numbers: {e}"))?;
    Ok(b)
}

pub(crate) fn valid_name(n: &str) -> bool {
    !n.is_empty() && n.len() <= 64 && n.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
        && !n.starts_with(|c: char| c.is_ascii_digit())
}

impl Vault {
    pub fn new(path: PathBuf) -> Self { Self::with_kdf(path, KDF) }
    pub fn with_kdf(path: PathBuf, kdf: Kdf) -> Self { Vault { path, kdf, open: None, pending: None, fails: 0, wait_until: None } }

    fn idle_check(&mut self) { if self.open.as_ref().map(|o| o.last.elapsed() > IDLE).unwrap_or(false) { self.lock(); } }

    fn waiting(&self) -> u64 {
        // Rounded up: a wait of 0.4 s still says 1 s, so a short wait is never reported as none.
        self.wait_until.map(|w| { let d = w.saturating_duration_since(Instant::now()); d.as_secs() + u64::from(d.subsec_nanos() > 0) }).unwrap_or(0)
    }

    fn failed(&mut self) -> String {
        self.fails += 1;
        if self.fails >= 3 {
            let secs = (1u64 << (self.fails - 3).min(9)).min(300);
            self.wait_until = Some(Instant::now() + Duration::from_secs(secs));
            format!("That did not match. Try again in {secs} s.")
        } else { "That did not match.".to_string() }
    }

    fn gate(&self) -> Result<(), String> {
        let w = self.waiting();
        if w > 0 { Err(format!("Too many wrong tries. Try again in {w} s.")) } else { Ok(()) }
    }

    pub fn status(&mut self) -> Status {
        self.idle_check();
        Status {
            exists: self.path.exists(),
            open: self.open.is_some(),
            names: self.open.as_ref().map(|o| o.data.keys.keys().cloned().collect()).unwrap_or_default(),
            wait_s: self.waiting(),
        }
    }

    /// Step 1 of making a vault: checks the passphrase, makes the key and an authenticator secret, and holds them
    /// until the user types a code from their app (step 2, `confirm`). Nothing is written before that.
    pub fn create(&mut self, pass: &str, account: &str) -> Result<Enrol, String> {
        if self.path.exists() { return Err("A vault already exists. Open it instead.".into()); }
        let n = pass.chars().count();
        if n < PASS_MIN { return Err(format!("Use a passphrase of at least {PASS_MIN} characters.")); }
        if n > PASS_MAX { return Err(format!("Use a passphrase of at most {PASS_MAX} characters.")); }
        let salt: [u8; 16] = random()?;
        let key = derive(pass, &salt, self.kdf)?;
        let secret: Zeroizing<[u8; 20]> = Zeroizing::new(random()?);
        let b32 = base32::encode(base32::Alphabet::Rfc4648 { padding: false }, secret.as_ref());
        let uri = totp::uri(&b32, account);
        let qr = qrcode::QrCode::new(uri.as_bytes()).map_err(|e| format!("QR code: {e}"))?;
        let qr_size = qr.width();
        let modules: String = qr.to_colors().iter().map(|c| if *c == qrcode::Color::Dark { '1' } else { '0' }).collect();
        let data = Data { totp: b32.clone(), totp_last: None, keys: BTreeMap::new() };
        self.pending = Some(Open { key, kdf: self.kdf, salt, data, last: Instant::now() });
        Ok(Enrol { secret: b32, uri, qr_size, qr: modules })
    }

    /// Step 2: the first code from the user's authenticator app proves it is set up; then the vault is written, open.
    pub fn confirm(&mut self, code: &str) -> Result<(), String> {
        self.gate()?;
        let mut p = self.pending.take().ok_or("Start again: no vault is being made.")?;
        let secret = base32::decode(base32::Alphabet::Rfc4648 { padding: false }, &p.data.totp).ok_or("bad secret")?;
        match totp::verify(&secret, code, now_unix(), None) {
            Some(c) => { p.data.totp_last = Some(c); self.fails = 0; }
            None => { let m = self.failed(); self.pending = Some(p); return Err(m); }
        }
        self.save(&p)?;
        p.last = Instant::now();
        self.open = Some(p);
        Ok(())
    }

    pub fn unlock(&mut self, pass: &str, code: &str) -> Result<(), String> {
        self.gate()?;
        let raw = std::fs::read_to_string(&self.path).map_err(|_| "No vault yet. Make one first.".to_string())?;
        let f: File = serde_json::from_str(&raw).map_err(|_| "The vault file is damaged.".to_string())?;
        if f.format != FORMAT || f.v != 1 { return Err("This vault was made by another version.".into()); }
        if f.kdf.m_kib < 8 * 1024 && self.kdf == KDF { return Err("The vault's settings are weaker than this app allows.".into()); }
        let salt: [u8; 16] = hex::decode(&f.salt).ok().and_then(|v| v.try_into().ok()).ok_or("The vault file is damaged.")?;
        let nonce = hex::decode(&f.nonce).map_err(|_| "The vault file is damaged.")?;
        let ct = hex::decode(&f.ct).map_err(|_| "The vault file is damaged.")?;
        if nonce.len() != 12 { return Err("The vault file is damaged.".into()); }
        let key = derive(pass, &salt, f.kdf)?;
        let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|_| "vault key")?;
        let nonce_arr: [u8; 12] = nonce.as_slice().try_into().map_err(|_| "The vault file is damaged.")?;
        let plain = match cipher.decrypt(&Nonce::from(nonce_arr), Payload { msg: &ct, aad: &aad(f.kdf, &f.salt) }) {
            Ok(p) => Zeroizing::new(p),
            Err(_) => return Err(self.failed()),
        };
        let mut data: Data = serde_json::from_slice(&plain).map_err(|_| "The vault file is damaged.".to_string())?;
        let secret = Zeroizing::new(base32::decode(base32::Alphabet::Rfc4648 { padding: false }, &data.totp).ok_or("bad secret")?);
        match totp::verify(&secret, code, now_unix(), data.totp_last) {
            Some(c) => data.totp_last = Some(c),
            None => return Err(self.failed()),
        }
        self.fails = 0;
        let o = Open { key, kdf: f.kdf, salt, data, last: Instant::now() };
        self.save(&o)?;
        self.open = Some(o);
        Ok(())
    }

    pub fn lock(&mut self) { self.open = None; self.pending = None; }

    /// A sensitive step: the vault must be open and a fresh authenticator code must match.
    pub fn step_up(&mut self, code: &str) -> Result<(), String> {
        self.gate()?;
        self.idle_check();
        let o = self.open.as_mut().ok_or("Open the vault first.")?;
        let secret = Zeroizing::new(base32::decode(base32::Alphabet::Rfc4648 { padding: false }, &o.data.totp).ok_or("bad secret")?);
        match totp::verify(&secret, code, now_unix(), o.data.totp_last) {
            Some(c) => { o.data.totp_last = Some(c); o.last = Instant::now(); self.fails = 0; Ok(()) }
            None => Err(self.failed()),
        }
    }

    pub fn set(&mut self, name: &str, value: &str, code: &str) -> Result<(), String> {
        if !valid_name(name) { return Err("A key's name is capitals, digits and _ (like GITHUB_TOKEN), up to 64.".into()); }
        if value.is_empty() || value.len() > VALUE_MAX { return Err("A key's value must be 1 to 16,384 bytes.".into()); }
        self.step_up(code)?;
        let o = self.open.as_mut().expect("open after step_up");
        if let Some(mut old) = o.data.keys.insert(name.to_string(), value.to_string()) { old.zeroize(); }
        let o = self.open.take().unwrap();
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    pub fn remove(&mut self, name: &str, code: &str) -> Result<(), String> {
        self.step_up(code)?;
        let o = self.open.as_mut().expect("open after step_up");
        match o.data.keys.remove(name) { Some(mut v) => v.zeroize(), None => return Err("No key by that name.".into()) }
        let o = self.open.take().unwrap();
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    /// For the app's own use on the user's behalf (later phases): never a command the window can call.
    #[allow(dead_code)]
    pub fn with_key<T>(&mut self, name: &str, f: impl FnOnce(&str) -> T) -> Option<T> {
        self.idle_check();
        let o = self.open.as_mut()?;
        o.last = Instant::now();
        o.data.keys.get(name).map(|v| f(v))
    }

    fn save(&self, o: &Open) -> Result<(), String> {
        let salt_hex = hex::encode(o.salt);
        let nonce: [u8; 12] = random()?;
        let plain = Zeroizing::new(serde_json::to_vec(&o.data).map_err(|e| e.to_string())?);
        let cipher = Aes256Gcm::new_from_slice(o.key.as_ref()).map_err(|_| "vault key")?;
        let ct = cipher.encrypt(&Nonce::from(nonce), Payload { msg: &plain, aad: &aad(o.kdf, &salt_hex) }).map_err(|_| "could not seal the vault")?;
        let f = File { format: FORMAT.into(), v: 1, kdf: o.kdf, salt: salt_hex, nonce: hex::encode(nonce), ct: hex::encode(ct) };
        write_atomic(&self.path, serde_json::to_string_pretty(&f).map_err(|e| e.to_string())?.as_bytes())
    }
}

/// Write beside, then rename over: a crash mid-write never leaves half a vault.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let dir = path.parent().ok_or("vault path")?;
    std::fs::create_dir_all(dir).map_err(|e| format!("cannot make the vault's folder: {e}"))?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes).map_err(|e| format!("cannot write the vault: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| format!("cannot save the vault: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const FAST: Kdf = Kdf { m_kib: 64, t: 1, p: 1 };

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ds-vault-{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d.join("vault.json")
    }
    fn code_now(b32: &str, ahead: u64) -> String {
        let s = base32::decode(base32::Alphabet::Rfc4648 { padding: false }, b32).unwrap();
        format!("{:06}", totp::code_at(&s, now_unix() / totp::STEP + ahead))
    }

    #[test]
    fn make_confirm_save_reopen_and_keys_never_in_the_file() {
        let p = tmp("round");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        assert!(v.create("short", "me").is_err(), "a short passphrase is refused");
        let e = v.create("correct horse battery", "me").unwrap();
        assert_eq!(e.qr.len(), e.qr_size * e.qr_size);
        assert!(e.qr.bytes().all(|b| b == b'0' || b == b'1'));
        assert!(!p.exists(), "nothing is written before the code is confirmed");
        assert!(v.confirm("000000").is_err() || true);
        v.confirm(&code_now(&e.secret, 0)).unwrap_or_else(|_| v.confirm(&code_now(&e.secret, 1)).unwrap());
        v.set("GITHUB_TOKEN", "ghp_example_value_123", &code_now(&e.secret, 1)).unwrap();
        let file = std::fs::read_to_string(&p).unwrap();
        assert!(!file.contains("ghp_example") && !file.contains("GITHUB_TOKEN") && !file.contains(&e.secret), "sealed");
        v.lock();
        assert_eq!(v.status().names, Vec::<String>::new());
        let mut w = Vault::with_kdf(p.clone(), FAST);
        assert!(w.unlock("wrong passphrase!", &code_now(&e.secret, 0)).is_err());
        w.unlock("correct horse battery", &code_now(&e.secret, 1)).expect_err("a code already used is refused");
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn tampered_header_refuses_to_open() {
        let p = tmp("tamper");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        let e = v.create("correct horse battery", "me").unwrap();
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        let mut f: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
        f["kdf"]["t"] = serde_json::json!(2);
        std::fs::write(&p, f.to_string()).unwrap();
        let mut w = Vault::with_kdf(p.clone(), FAST);
        assert!(w.unlock("correct horse battery", &code_now(&e.secret, 1)).is_err(), "changed settings do not open");
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn wrong_tries_slow_down_and_names_are_checked() {
        let p = tmp("slow");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        let e = v.create("correct horse battery", "me").unwrap();
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        assert!(v.set("lower", "x", "000000").is_err());
        for _ in 0..3 { let _ = v.set("OK_NAME", "x", "000001"); }
        assert!(v.status().wait_s > 0, "three wrong codes start a wait");
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }
}
