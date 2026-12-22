//! THE SCREEN LOCK.
//!
//! Optional and off until the user sets a PIN or a passcode. Then the window locks after 30 minutes with no input (or
//! at once from the toolbar), and the app also STARTS locked, so closing and reopening it is no way round. Locking
//! stops nothing that runs: it hides the window's content and refuses every command that changes something until the
//! lock is opened again.
//!
//! Ways in: the PIN or passcode; the vault's authenticator code while the vault is open (the vault's secret is never
//! copied out of the vault for this); or, if the PIN is forgotten, the vault's passphrase and a code.
//!
//! Storage: `lock.json` in the app's data folder keeps an Argon2id hash (RFC 9106, 64 MiB, 3 passes, 4 lanes, fresh
//! 16-byte salt), never the PIN itself, and the count of wrong tries, so restarting the app does not reset the wait.
//! After 3 wrong tries each try waits longer, doubling up to 5 minutes.
//! Flow: the window reports input; after 30 idle minutes (or at start) lib.rs locks; lock_open_way checks a PIN,
//! passcode, 2FA code or vault passphrase here; every command that changes something first checks unlocked.
//! Works with: lib.rs (lock_* commands and unlocked), vault.rs (2FA and passphrase), ui/app-machine.js (the lock
//! screen).

use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use zeroize::Zeroizing;

/// Minutes with no input before the window locks.
pub const IDLE_MIN: u64 = 30;
const PIN_MIN: usize = 6;
const PIN_MAX: usize = 12;
const PASS_MIN: usize = 8;
const PASS_MAX: usize = 256;

/// The Argon2id settings that stretch the screen lock's secret: 64 MiB of memory, 3 passes and 4 lanes.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
struct Kdf {
    m_kib: u32,
    t: u32,
    p: u32,
}
const KDF: Kdf = Kdf {
    m_kib: 64 * 1024,
    t: 3,
    p: 4,
};

#[derive(Serialize, Deserialize)]
struct File {
    format: String,
    kind: String,
    kdf: Kdf,
    salt: String,
    hash: String,
    #[serde(default)]
    fails: u32,
    #[serde(default)]
    wait_until: u64,
    // Old clients use the rounded-up seconds. New clients preserve the exact boundary.
    #[serde(default)]
    wait_until_ms: u64,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Status {
    /// The lock is set up (a PIN or passcode exists).
    pub on: bool,
    /// "pin" or "pass" when on.
    pub kind: Option<String>,
    pub locked: bool,
    pub idle_min: u64,
    pub wait_s: u64,
}

pub struct Lock {
    path: PathBuf,
    kdf: Kdf,
    locked: bool,
    #[cfg(test)]
    fixed_ms: Option<u64>,
}

impl File {
    /// Keep second-only files readable, including records rewritten by an older app.
    fn seconds_left(&self, now_ms: u64) -> u64 {
        let end = if self.wait_until_ms.div_ceil(1000) == self.wait_until {
            self.wait_until_ms
        } else {
            self.wait_until.saturating_mul(1000)
        };
        end.saturating_sub(now_ms).div_ceil(1000)
    }

    /// Reset both versions together after a successful unlock.
    fn clear_attempts(&mut self) {
        self.fails = 0;
        self.wait_until = 0;
        self.wait_until_ms = 0;
    }
}

/// Stretches a PIN or passcode with Argon2id so the file never holds it.
fn hash(secret: &str, salt: &[u8; 16], kdf: Kdf) -> Result<Zeroizing<[u8; 32]>, String> {
    let params = Params::new(kdf.m_kib, kdf.t, kdf.p, Some(32)).map_err(|e| format!("lock settings: {e}"))?;
    let mut out = Zeroizing::new([0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(secret.as_bytes(), salt, out.as_mut())
        .map_err(|e| format!("lock hash: {e}"))?;
    Ok(out)
}

/// Same length, compared without stopping at the first difference.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Checks the shape of a new PIN or passcode.
pub fn valid(kind: &str, secret: &str) -> Result<(), String> {
    match kind {
        "pin" => {
            if !(PIN_MIN..=PIN_MAX).contains(&secret.len()) || !secret.chars().all(|c| c.is_ascii_digit()) {
                return Err(format!("A PIN is {PIN_MIN} to {PIN_MAX} digits."));
            }
            if secret.chars().all(|c| c == secret.chars().next().unwrap_or('0'))
                || "01234567890123".contains(secret)
                || "98765432109876".contains(secret)
            {
                return Err("That PIN is too easy to guess (all one digit, or a run like 123456).".into());
            }
            Ok(())
        }
        "pass" => {
            let n = secret.chars().count();
            if !(PASS_MIN..=PASS_MAX).contains(&n) {
                return Err(format!("A passcode is {PASS_MIN} to {PASS_MAX} characters."));
            }
            Ok(())
        }
        _ => Err("Pick a PIN or a passcode.".into()),
    }
}

impl Lock {
    /// A set-up lock starts locked: restarting the app is no way past it.
    pub fn new(path: PathBuf) -> Self {
        Self::with_kdf_raw(path, KDF)
    }
    /// Makes a lock handle with chosen Argon2id settings, locked if a lock file exists.
    fn with_kdf_raw(path: PathBuf, kdf: Kdf) -> Self {
        let locked = path.exists();
        Lock {
            path,
            kdf,
            locked,
            #[cfg(test)]
            fixed_ms: None,
        }
    }

    /// Use epoch milliseconds so a restart keeps the remaining fraction of a second.
    fn now_ms(&self) -> u64 {
        #[cfg(test)]
        if let Some(ms) = self.fixed_ms {
            return ms;
        }
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64
    }
    #[cfg(test)]
    fn fast(path: PathBuf) -> Self {
        Self::with_kdf_raw(path, Kdf { m_kib: 64, t: 1, p: 1 })
    }

    fn read(&self) -> Option<File> {
        std::fs::read_to_string(&self.path)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
    }

    fn write(&self, f: &File) -> Result<(), String> {
        if let Some(dir) = self.path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| format!("cannot make the app's data folder: {e}"))?;
        }
        let tmp = self.path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(f).map_err(|e| e.to_string())?)
            .map_err(|e| format!("cannot save the lock: {e}"))?;
        std::fs::rename(&tmp, &self.path).map_err(|e| format!("cannot save the lock: {e}"))
    }

    pub fn status(&self) -> Status {
        let f = self.read();
        Status {
            on: f.is_some(),
            kind: f.as_ref().map(|f| f.kind.clone()),
            locked: self.locked && f.is_some(),
            idle_min: IDLE_MIN,
            wait_s: f.map(|f| f.seconds_left(self.now_ms())).unwrap_or(0),
        }
    }

    pub fn is_locked(&self) -> bool {
        self.locked && self.path.exists()
    }

    /// Refuses a change while the window is locked.
    pub fn guard(&self) -> Result<(), String> {
        if self.is_locked() {
            Err("The app is locked. Open it first.".into())
        } else {
            Ok(())
        }
    }

    pub fn lock_now(&mut self) {
        if self.path.exists() {
            self.locked = true;
        }
    }

    /// Opens the lock with the PIN or passcode. Wrong tries count on disk.
    pub fn open_with_secret(&mut self, secret: &str) -> Result<(), String> {
        let mut f = self.read().ok_or("No lock is set up.")?;
        let wait = f.seconds_left(self.now_ms());
        if wait > 0 {
            return Err(format!("Too many wrong tries. Try again in {wait} s."));
        }
        let salt: [u8; 16] = hex::decode(&f.salt)
            .ok()
            .and_then(|v| v.try_into().ok())
            .ok_or("the lock file is damaged")?;
        let want = hex::decode(&f.hash).map_err(|_| "the lock file is damaged")?;
        let got = hash(secret, &salt, f.kdf)?;
        if same(got.as_ref(), &want) {
            f.clear_attempts();
            self.write(&f)?;
            self.locked = false;
            Ok(())
        } else {
            Err(self.failed(&mut f))
        }
    }

    fn failed(&self, f: &mut File) -> String {
        f.fails = f.fails.saturating_add(1);
        let msg = if f.fails >= 3 {
            let secs = (1u64 << (f.fails - 3).min(9)).min(300);
            f.wait_until_ms = self.now_ms().saturating_add(secs * 1000);
            f.wait_until = f.wait_until_ms.div_ceil(1000);
            format!("That did not match. Try again in {secs} s.")
        } else {
            "That did not match.".to_string()
        };
        let _ = self.write(f);
        msg
    }

    /// A wrong authenticator code or vault passphrase counts as a wrong try too.
    pub fn count_fail(&self) -> String {
        match self.read() {
            Some(mut f) => self.failed(&mut f),
            None => "That did not match.".into(),
        }
    }

    pub fn wait(&self) -> Result<(), String> {
        let w = self.read().map(|f| f.seconds_left(self.now_ms())).unwrap_or(0);
        if w > 0 {
            Err(format!("Too many wrong tries. Try again in {w} s."))
        } else {
            Ok(())
        }
    }

    /// Opened another way (authenticator code or vault passphrase, checked by the caller).
    pub fn open_checked(&mut self) -> Result<(), String> {
        if let Some(mut f) = self.read() {
            f.clear_attempts();
            self.write(&f)?;
        }
        self.locked = false;
        Ok(())
    }

    /// Sets a new PIN or passcode (the caller has checked the old one and the vault code where they apply).
    pub fn set(&mut self, kind: &str, secret: &str) -> Result<(), String> {
        valid(kind, secret)?;
        let mut salt = [0u8; 16];
        getrandom::fill(&mut salt).map_err(|e| format!("no secure random numbers: {e}"))?;
        let h = hash(secret, &salt, self.kdf)?;
        self.write(&File {
            format: "dreamsuite-lock".into(),
            kind: kind.into(),
            kdf: self.kdf,
            salt: hex::encode(salt),
            hash: hex::encode(h.as_ref()),
            fails: 0,
            wait_until: 0,
            wait_until_ms: 0,
        })?;
        self.locked = false;
        Ok(())
    }

    pub fn remove(&mut self) -> Result<(), String> {
        if self.path.exists() {
            std::fs::remove_file(&self.path).map_err(|e| format!("cannot remove the lock: {e}"))?;
        }
        self.locked = false;
        Ok(())
    }

    pub fn on(&self) -> bool {
        self.path.exists()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ds-lock-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        d.join("lock.json")
    }

    #[test]
    fn shapes() {
        assert!(valid("pin", "48213907").is_ok());
        assert!(valid("pin", "12345").is_err());
        assert!(valid("pin", "123456").is_err());
        assert!(valid("pin", "111111").is_err());
        assert!(valid("pin", "12a456").is_err());
        assert!(valid("pass", "short").is_err());
        assert!(valid("pass", "a dreamy passcode").is_ok());
        assert!(valid("other", "whatever1").is_err());
    }

    #[test]
    fn set_lock_open_and_restart() {
        let p = tmp("flow");
        let mut l = Lock::fast(p.clone());
        assert!(!l.status().on);
        l.lock_now();
        assert!(!l.is_locked(), "no lock set up = never locked");
        l.set("pin", "48213907").unwrap();
        let raw = std::fs::read_to_string(&p).unwrap();
        assert!(!raw.contains("48213907"), "the PIN itself is never stored");
        assert!(l.guard().is_ok());
        l.lock_now();
        assert!(l.guard().is_err());
        assert!(l.open_with_secret("00000000").is_err());
        l.open_with_secret("48213907").unwrap();
        assert!(!l.is_locked());
        // A restart starts locked.
        let l2 = Lock::fast(p.clone());
        assert!(l2.is_locked());
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn wrong_tries_wait_and_survive_a_restart() {
        let p = tmp("wait");
        let mut l = Lock::fast(p.clone());
        l.fixed_ms = Some(10_999);
        l.set("pass", "a dreamy passcode").unwrap();
        l.lock_now();
        for _ in 0..3 {
            assert!(l.open_with_secret("wrong one!").is_err());
        }
        let e = l.open_with_secret("a dreamy passcode").unwrap_err();
        assert!(e.contains("Try again"), "{e}");
        let mut l2 = Lock::fast(p.clone());
        assert_eq!(l.read().unwrap().wait_until, 12);
        for ms in [11_000, 11_998] {
            l2.fixed_ms = Some(ms);
            assert_eq!(l2.status().wait_s, 1);
            assert!(l2.wait().is_err());
            assert!(l2.open_with_secret("a dreamy passcode").is_err());
            assert_eq!(l2.read().unwrap().fails, 3);
        }
        l2.fixed_ms = Some(11_999);
        assert_eq!(l2.status().wait_s, 0);
        l2.open_with_secret("a dreamy passcode").unwrap();
        assert_eq!(l2.read().unwrap().wait_until_ms, 0);
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn second_only_deadlines_survive_upgrade_and_keep_backoff() {
        let p = tmp("legacy");
        let mut l = Lock::fast(p.clone());
        l.set("pass", "a dreamy passcode").unwrap();
        l.lock_now();
        let mut raw = serde_json::to_value(l.read().unwrap()).unwrap();
        raw.as_object_mut().unwrap().remove("wait_until_ms");
        raw["wait_until"] = 21.into();
        raw["fails"] = 3.into();
        std::fs::write(&p, serde_json::to_vec(&raw).unwrap()).unwrap();
        l.fixed_ms = Some(20_999);
        assert_eq!(l.status().wait_s, 1);
        assert!(l.wait().is_err());
        l.fixed_ms = Some(21_000);
        l.wait().unwrap();
        assert!(l.open_with_secret("wrong one!").is_err());
        assert_eq!(l.status().wait_s, 2);
        l.fixed_ms = Some(23_000);
        l.wait().unwrap();
        l.open_checked().unwrap();
        assert_eq!(l.read().unwrap().fails, 0);
        assert_eq!(l.read().unwrap().wait_until_ms, 0);
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn remove_turns_it_off() {
        let p = tmp("off");
        let mut l = Lock::fast(p.clone());
        l.set("pin", "48213907").unwrap();
        l.remove().unwrap();
        l.lock_now();
        assert!(!l.is_locked());
        assert!(!l.status().on);
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }
}
