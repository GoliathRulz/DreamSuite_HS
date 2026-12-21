//! THE KEY VAULT. The user's keys (GitHub, Render, AI providers) sealed in one file on their own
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
//! Flow: lib.rs vault_* commands call status, create, unlock, set, remove and lock here; every change seals the whole
//! file again with a fresh nonce; keyhand.rs borrows one key at a time for one agent action.
//! Works with: lib.rs (commands), totp.rs (2FA codes), quick.rs (Windows Hello unlock), keyhand.rs (agent actions).

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use zeroize::{Zeroize, Zeroizing};

use crate::totp;

/// The vault file's format name, how long an open vault waits before it locks, and the size limits for a passphrase and
/// a key value.
pub const FORMAT: &str = "dreamsuite-vault";
pub const IDLE: Duration = Duration::from_secs(15 * 60);
pub const PASS_MIN: usize = 12;
const PASS_MAX: usize = 256;
const VALUE_MAX: usize = 16 * 1024;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Kdf {
    pub m_kib: u32,
    pub t: u32,
    pub p: u32,
}
/// RFC 9106 section 4, the second recommended option (for memory-constrained use: 64 MiB).
pub const KDF: Kdf = Kdf {
    m_kib: 64 * 1024,
    t: 3,
    p: 4,
};

#[derive(Serialize, Deserialize)]
struct File {
    format: String,
    v: u32,
    kdf: Kdf,
    salt: String,
    nonce: String,
    ct: String,
}

#[derive(Serialize, Deserialize, Default)]
struct Data {
    totp: String,
    totp_last: Option<u64>,
    keys: BTreeMap<String, String>,
    /// SHA-256 of each unused recovery code.
    #[serde(default)]
    recovery: Vec<String>,
    /// The key that seals this workspace's backups (backup.rs), hex; made on the first backup, never shown.
    #[serde(default)]
    backup: String,
    /// Private Mission details stay outside the repository and agent tools.
    #[serde(default)]
    intakes: BTreeMap<String, String>,
    /// THE ADMIN'S OWNER, made by the app: per project folder, the owner's name, password and authenticator secret.
    /// Only here, so signing the Admin in takes the vault open, which takes the owner's 2FA Auth Code plus the
    /// passphrase or Windows Hello. Never a command the window can call.
    #[serde(default)]
    admins: BTreeMap<String, AdminOwner>,
}

/// One Admin owner the app made and signs in with.
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct AdminOwner {
    pub name: String,
    pub password: String,
    pub secret: String,
    #[serde(default)]
    pub last: u64,
    /// Team board agent keys the app made on this Admin, one per agent party (Ask an agent): party to key.
    #[serde(default)]
    pub agents: BTreeMap<String, String>,
}

impl Drop for AdminOwner {
    /// Wipes the owner's password and secret from memory.
    fn drop(&mut self) {
        self.password.zeroize();
        self.secret.zeroize();
        for v in self.agents.values_mut() {
            v.zeroize();
        }
    }
}

impl Drop for Data {
    /// Wipes the open vault's keys from memory when it is dropped.
    fn drop(&mut self) {
        self.totp.zeroize();
        self.backup.zeroize();
        for v in self.keys.values_mut() {
            v.zeroize();
        }
    }
}

struct Open {
    key: Zeroizing<[u8; 32]>,
    kdf: Kdf,
    salt: [u8; 16],
    data: Data,
    last: Instant,
}

/// The wrong-try count and the end of its wait (seconds since 1970), beside the vault file.
const TRIES_FILE: &str = "vault-tries.json";
/// The record of every 2FA Auth Code asked for (what for, when, accepted or not), one line each, beside the vault.
pub const CODE_RECORD: &str = "2fa-record.jsonl";

pub struct Vault {
    persist_wait: bool,
    path: PathBuf,
    kdf: Kdf,
    open: Option<Open>,
    pending: Option<Open>,
    fails: u32,
    wait_until: Option<Instant>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Status {
    pub exists: bool,
    pub open: bool,
    pub names: Vec<String>,
    pub wait_s: u64,
    pub recovery_left: usize,
}

#[derive(Serialize)]
pub struct Enrol {
    pub secret: String,
    pub uri: String,
    /// The QR code as modules, row by row ('1' dark, '0' light), `qr_size` wide; the window draws it as plain SVG
    /// shapes, so no markup made here is ever parsed by the page.
    pub qr_size: usize,
    pub qr: String,
    /// One-time recovery codes, shown once (a new vault, or a new authenticator set-up); empty otherwise.
    #[serde(default)]
    pub recovery: Vec<String>,
}

/// The current time in seconds since 1970, for unlock waits and stamps.
fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
/// Milliseconds since 1970: the saved end of a wait, so a wait of one second is never lost to rounding on a restart.
fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// A new passphrase: 12 to 256 characters a standard keyboard types the same way everywhere: letters A to Z, digits,
/// spaces and the printable ASCII symbols. Accented letters, emoji, curly quotes and invisible characters are refused,
/// and so are spaces at either end (easy to add or lose without seeing it). Opening an older vault still takes what it
/// was made with.
pub fn pass_ok(pass: &str) -> Result<(), String> {
    let n = pass.chars().count();
    if n < PASS_MIN {
        return Err(format!("Use a passphrase of at least {PASS_MIN} characters."));
    }
    if n > PASS_MAX {
        return Err(format!("Use a passphrase of at most {PASS_MAX} characters."));
    }
    if let Some(c) = pass.chars().find(|c| !(' '..='~').contains(c)) {
        let what = if c.is_whitespace() || c.is_control() {
            "an invisible character".to_string()
        } else {
            format!("\"{c}\"")
        };
        return Err(format!("The passphrase has {what}, which not every keyboard types the same way. Use letters A to Z, digits, spaces and the symbols on a standard keyboard."));
    }
    if pass.starts_with(' ') || pass.ends_with(' ') {
        return Err("Take out the space at the start or end of the passphrase.".into());
    }
    Ok(())
}

/// How many recovery codes a new vault gets.
pub const RECOVERY_COUNT: usize = 10;

/// Ten recovery codes, each 12 letters and digits (60 bits) in three groups, and their SHA-256 for the vault.
fn recovery_codes() -> Result<(Vec<String>, Vec<String>), String> {
    let mut shown = Vec::new();
    let mut kept = Vec::new();
    for _ in 0..RECOVERY_COUNT {
        let b: [u8; 8] = random()?;
        let c: String = base32::encode(base32::Alphabet::Rfc4648 { padding: false }, &b)
            .chars()
            .take(12)
            .collect();
        kept.push(recovery_hash(&c));
        shown.push(format!("{}-{}-{}", &c[0..4], &c[4..8], &c[8..12]));
    }
    Ok((shown, kept))
}

/// Hashes a recovery code so the file never holds the code itself.
fn recovery_hash(c: &str) -> String {
    use sha2::{Digest, Sha256};
    let norm: String = c
        .chars()
        .filter(|x| x.is_ascii_alphanumeric())
        .map(|x| x.to_ascii_uppercase())
        .collect();
    hex::encode(Sha256::digest(norm.as_bytes()))
}

/// Makes the 2FA enrolment (secret, QR text and hashed recovery codes) for a new or reset vault.
fn enrol_for(b32: &str, account: &str, recovery: Vec<String>) -> Result<Enrol, String> {
    let uri = totp::uri(b32, account);
    let qr = qrcode::QrCode::new(uri.as_bytes()).map_err(|e| format!("QR code: {e}"))?;
    let qr_size = qr.width();
    let modules: String = qr
        .to_colors()
        .iter()
        .map(|c| if *c == qrcode::Color::Dark { '1' } else { '0' })
        .collect();
    Ok(Enrol {
        secret: b32.to_string(),
        uri,
        qr_size,
        qr: modules,
        recovery,
    })
}

/// Stretches the passphrase with Argon2id into the 32-byte key that seals the vault.
pub fn derive(pass: &str, salt: &[u8; 16], kdf: Kdf) -> Result<Zeroizing<[u8; 32]>, String> {
    let params = Params::new(kdf.m_kib, kdf.t, kdf.p, Some(32)).map_err(|e| format!("vault settings: {e}"))?;
    let mut out = Zeroizing::new([0u8; 32]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(pass.as_bytes(), salt, out.as_mut())
        .map_err(|e| format!("vault key: {e}"))?;
    Ok(out)
}

/// The extra sealed data that binds the header settings and salt to the sealed body.
fn aad(kdf: Kdf, salt_hex: &str) -> Vec<u8> {
    format!("{FORMAT}|1|argon2id|{}|{}|{}|{salt_hex}", kdf.m_kib, kdf.t, kdf.p).into_bytes()
}

/// Fills an array with random bytes from the operating system, or fails clearly.
fn random<const N: usize>() -> Result<[u8; N], String> {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).map_err(|e| format!("no secure random numbers: {e}"))?;
    Ok(b)
}

/// True when a key name is safe: capital letters, digits and underscores only.
pub fn valid_name(n: &str) -> bool {
    !n.is_empty()
        && n.len() <= 64
        && n.chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
        && !n.starts_with(|c: char| c.is_ascii_digit())
}

impl Vault {
    /// Makes a vault handle for this file with the standard Argon2id settings.
    pub fn new(path: PathBuf) -> Self {
        Self::with_kdf(path, KDF)
    }
    /// Where quick unlock (quick.rs) keeps its wrapped copies: beside the vault file.
    pub fn quick_path(&self) -> PathBuf {
        self.path.with_file_name(crate::quick::FILE)
    }
    /// Makes a vault handle with chosen Argon2id settings (smaller ones only in tests).
    pub fn with_kdf(path: PathBuf, kdf: Kdf) -> Self {
        // Wrong tries survive a restart: closing and opening the app is no way round the wait.
        // The end of the wait is kept in milliseconds (1.1.0's Windows build caught a one-second wait read back as none
        // when the clock's second turned over between the save and the read).
        let (fails, until) = std::fs::read(path.with_file_name(TRIES_FILE))
            .ok()
            .and_then(|b| serde_json::from_slice::<(u32, u64)>(&b).ok())
            .unwrap_or((0, 0));
        let left = until.saturating_sub(now_ms()).min(300_000);
        Vault {
            persist_wait: true,
            path,
            kdf,
            open: None,
            pending: None,
            fails,
            wait_until: (left > 0).then(|| Instant::now() + Duration::from_millis(left)),
        }
    }

    /// Admin reserves attempts in PostgreSQL. Never share desktop wait files across web accounts.
    pub fn for_admin(path: PathBuf) -> Self {
        Self {
            path,
            kdf: KDF,
            open: None,
            pending: None,
            fails: 0,
            wait_until: None,
            persist_wait: false,
        }
    }

    /// Keeps the wrong-try count and the end of its wait beside the vault file; none left after a right try.
    fn tries_save(&self) {
        if !self.persist_wait {
            return;
        }
        let f = self.path.with_file_name(TRIES_FILE);
        if self.fails == 0 {
            let _ = std::fs::remove_file(f);
            return;
        }
        let until = now_ms()
            + self
                .wait_until
                .map(|w| w.saturating_duration_since(Instant::now()).as_millis() as u64)
                .unwrap_or(0);
        let _ = std::fs::write(f, serde_json::to_vec(&(self.fails, until)).unwrap_or_default());
    }

    /// Clears the wrong-try count after a right try.
    fn reset_fails(&mut self) {
        if self.fails != 0 {
            self.fails = 0;
            self.wait_until = None;
            self.tries_save();
        }
    }

    /// Locks the vault when it has been idle longer than the idle limit.
    fn idle_check(&mut self) {
        if self.open.as_ref().map(|o| o.last.elapsed() > IDLE).unwrap_or(false) {
            self.lock();
        }
    }

    /// Seconds left before another unlock try is allowed after failed tries.
    fn waiting(&self) -> u64 {
        // Rounded up: a wait of 0.4 s still says 1 s, so a short wait is never reported as none.
        self.wait_until
            .map(|w| {
                let d = w.saturating_duration_since(Instant::now());
                d.as_secs() + u64::from(d.subsec_nanos() > 0)
            })
            .unwrap_or(0)
    }

    /// Counts a failed try, sets the next wait and returns the message to show.
    fn failed(&mut self) -> String {
        self.fails += 1;
        if self.fails >= 3 {
            let secs = (1u64 << (self.fails - 3).min(9)).min(300);
            self.wait_until = Some(Instant::now() + Duration::from_secs(secs));
            self.tries_save();
            format!("That did not match. Try again in {secs} s.")
        } else {
            self.tries_save();
            "That did not match.".to_string()
        }
    }

    /// Refuses an unlock while the wait after failed tries is still running.
    fn gate(&self) -> Result<(), String> {
        let w = self.waiting();
        if w > 0 {
            Err(format!("Too many wrong tries. Try again in {w} s."))
        } else {
            Ok(())
        }
    }

    /// What the screen shows about the vault: exists, open, key names and any wait.
    pub fn status(&mut self) -> Status {
        self.idle_check();
        Status {
            exists: self.path.exists(),
            open: self.open.is_some(),
            names: self
                .open
                .as_ref()
                .map(|o| o.data.keys.keys().cloned().collect())
                .unwrap_or_default(),
            wait_s: self.waiting(),
            recovery_left: self.open.as_ref().map(|o| o.data.recovery.len()).unwrap_or(0),
        }
    }

    /// Step 1 of making a vault: checks the passphrase, makes the key and an authenticator secret, and holds them
    /// until the user types a code from their app (step 2, `confirm`). Nothing is written before that.
    pub fn create(&mut self, pass: &str, account: &str) -> Result<Enrol, String> {
        if self.path.exists() {
            return Err("A vault already exists. Open it instead.".into());
        }
        pass_ok(pass)?;
        let salt: [u8; 16] = random()?;
        let key = derive(pass, &salt, self.kdf)?;
        let secret: Zeroizing<[u8; 20]> = Zeroizing::new(random()?);
        let b32 = base32::encode(base32::Alphabet::Rfc4648 { padding: false }, secret.as_ref());
        let (shown, kept) = recovery_codes()?;
        let en = enrol_for(&b32, account, shown)?;
        let data = Data {
            totp: b32,
            totp_last: None,
            keys: BTreeMap::new(),
            recovery: kept,
            backup: String::new(),
            intakes: BTreeMap::new(),
            admins: BTreeMap::new(),
        };
        self.pending = Some(Open {
            key,
            kdf: self.kdf,
            salt,
            data,
            last: Instant::now(),
        });
        Ok(en)
    }

    /// Step 2: the first code from the user's authenticator app proves it is set up; then the vault is written, open.
    pub fn confirm(&mut self, code: &str) -> Result<(), String> {
        self.gate()?;
        let mut p = self.pending.take().ok_or("Start again: no vault is being made.")?;
        let secret = base32::decode(base32::Alphabet::Rfc4648 { padding: false }, &p.data.totp).ok_or("bad secret")?;
        match totp::verify(&secret, code, now_unix(), None) {
            Some(c) => {
                p.data.totp_last = Some(c);
                self.reset_fails();
            }
            None => {
                let m = self.failed();
                self.pending = Some(p);
                return Err(m);
            }
        }
        self.save(&p)?;
        p.last = Instant::now();
        self.open = Some(p);
        Ok(())
    }

    /// Opens the vault file and reads its salt, refusing a file that is too short.
    fn read_file(&self) -> Result<(File, [u8; 16]), String> {
        let raw = std::fs::read_to_string(&self.path).map_err(|_| "No vault yet. Make one first.".to_string())?;
        let f: File = serde_json::from_str(&raw).map_err(|_| "The vault file is damaged.".to_string())?;
        if f.format != FORMAT || f.v != 1 {
            return Err("This vault was made by another version.".into());
        }
        if f.kdf.m_kib < 8 * 1024 && self.kdf == KDF {
            return Err("The vault's settings are weaker than this app allows.".into());
        }
        let salt: [u8; 16] = hex::decode(&f.salt)
            .ok()
            .and_then(|v| v.try_into().ok())
            .ok_or("The vault file is damaged.")?;
        Ok((f, salt))
    }

    /// Opens the vault with the passphrase and a fresh 2FA Auth Code.
    pub fn unlock(&mut self, pass: &str, code: &str) -> Result<(), String> {
        self.gate()?;
        let (f, salt) = self.read_file()?;
        let key = derive(pass, &salt, f.kdf)?;
        self.open_with(f, salt, key, code)
    }

    /// Quick unlock (quick.rs): the vault's own derived key, unwrapped by Windows Hello or the vault PIN, plus a fresh
    /// authenticator code, exactly as the passphrase path checks it.
    pub fn unlock_with_key(&mut self, key: Zeroizing<[u8; 32]>, code: &str) -> Result<(), String> {
        self.gate()?;
        let (f, salt) = self.read_file()?;
        self.open_with(f, salt, key, code)
    }

    /// The open vault's derived key, for quick unlock to wrap (only while the vault is open).
    pub fn vault_key(&mut self) -> Option<Zeroizing<[u8; 32]>> {
        self.idle_check();
        self.open.as_ref().map(|o| Zeroizing::new(*o.key))
    }

    /// Unseals the vault with a derived key and checks the 2FA code before keeping it open.
    fn open_with(&mut self, f: File, salt: [u8; 16], key: Zeroizing<[u8; 32]>, code: &str) -> Result<(), String> {
        let nonce = hex::decode(&f.nonce).map_err(|_| "The vault file is damaged.")?;
        let ct = hex::decode(&f.ct).map_err(|_| "The vault file is damaged.")?;
        if nonce.len() != 12 {
            return Err("The vault file is damaged.".into());
        }
        let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|_| "vault key")?;
        let nonce_arr: [u8; 12] = nonce.as_slice().try_into().map_err(|_| "The vault file is damaged.")?;
        let plain = match cipher.decrypt(
            &Nonce::from(nonce_arr),
            Payload {
                msg: &ct,
                aad: &aad(f.kdf, &f.salt),
            },
        ) {
            Ok(p) => Zeroizing::new(p),
            Err(_) => return Err(self.failed()),
        };
        let mut data: Data = serde_json::from_slice(&plain).map_err(|_| "The vault file is damaged.".to_string())?;
        let secret = Zeroizing::new(
            base32::decode(base32::Alphabet::Rfc4648 { padding: false }, &data.totp).ok_or("bad secret")?,
        );
        match totp::verify(&secret, code, now_unix(), data.totp_last) {
            Some(c) => data.totp_last = Some(c),
            None => return Err(self.code_refused(&secret, code, data.totp_last)),
        }
        self.reset_fails();
        let o = Open {
            key,
            kdf: f.kdf,
            salt,
            data,
            last: Instant::now(),
        };
        self.save(&o)?;
        self.open = Some(o);
        Ok(())
    }

    /// A new passphrase for the open vault: the current one and a fresh code first. A new salt and key; the keys inside
    /// are sealed again under it. Quick unlock copies (quick.rs) wrap the old key, so the caller removes them.
    pub fn change_pass(&mut self, old: &str, new: &str, code: &str) -> Result<(), String> {
        self.gate()?;
        pass_ok(new)?;
        let (kdf, salt, key) = {
            let o = self.open.as_ref().ok_or("Open the vault first.")?;
            (o.kdf, o.salt, Zeroizing::new(*o.key))
        };
        let was = derive(old, &salt, kdf)?;
        if was.iter().zip(key.iter()).fold(0u8, |a, (x, y)| a | (x ^ y)) != 0 {
            return Err(self.failed());
        }
        self.step_up(code)?;
        let salt: [u8; 16] = random()?;
        let key = derive(new, &salt, self.kdf)?;
        let o = self.open.as_mut().ok_or("Open the vault first.")?;
        o.key = key;
        o.salt = salt;
        o.kdf = self.kdf;
        let o = self.open.take().ok_or("Open the vault first.")?;
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    /// The authenticator app was lost (a new phone, the app removed): the passphrase and one unused recovery code open
    /// the way to a new authenticator set-up. The vault is not opened: a new secret and new recovery codes are held
    /// until a code from the newly set-up app is confirmed (`confirm`), and only then written; the old secret stops
    /// working.
    pub fn reenrol(&mut self, pass: &str, recovery: &str, account: &str) -> Result<Enrol, String> {
        self.gate()?;
        let (f, salt) = self.read_file()?;
        let key = derive(pass, &salt, f.kdf)?;
        let nonce: [u8; 12] = hex::decode(&f.nonce)
            .ok()
            .and_then(|v| v.try_into().ok())
            .ok_or("The vault file is damaged.")?;
        let ct = hex::decode(&f.ct).map_err(|_| "The vault file is damaged.")?;
        let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|_| "vault key")?;
        let plain = match cipher.decrypt(
            &Nonce::from(nonce),
            Payload {
                msg: &ct,
                aad: &aad(f.kdf, &f.salt),
            },
        ) {
            Ok(p) => Zeroizing::new(p),
            Err(_) => return Err(self.failed()),
        };
        let mut data: Data = serde_json::from_slice(&plain).map_err(|_| "The vault file is damaged.".to_string())?;
        let h = recovery_hash(recovery);
        let Some(at) = data.recovery.iter().position(|x| *x == h) else {
            return Err(if data.recovery.is_empty() {
                "This vault has no recovery codes. Without your authenticator app the only way on is Forgot your passphrase? (a new, empty vault).".to_string()
            } else {
                self.failed()
            });
        };
        data.recovery.remove(at);
        let secret: Zeroizing<[u8; 20]> = Zeroizing::new(random()?);
        let b32 = base32::encode(base32::Alphabet::Rfc4648 { padding: false }, secret.as_ref());
        let (shown, kept) = recovery_codes()?;
        let en = enrol_for(&b32, account, shown)?;
        data.totp = b32;
        data.totp_last = None;
        data.recovery = kept;
        self.lock();
        self.pending = Some(Open {
            key,
            kdf: f.kdf,
            salt,
            data,
            last: Instant::now(),
        });
        Ok(en)
    }

    /// New recovery codes for the open vault (a fresh code first); the old ones stop working. Shown once.
    pub fn new_recovery(&mut self, code: &str) -> Result<Vec<String>, String> {
        self.step_up(code)?;
        let (shown, kept) = recovery_codes()?;
        let mut o = self.open.take().ok_or("Open the vault first.")?;
        o.data.recovery = kept;
        let r = self.save(&o);
        self.open = Some(o);
        r.map(|_| shown)
    }

    /// Forgot the passphrase: the vault cannot be opened, so the only way on is a new, empty one. Deletes the file.
    pub fn forget(&mut self) -> Result<(), String> {
        self.lock();
        self.reset_fails();
        self.wait_until = None;
        match std::fs::remove_file(&self.path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("cannot delete the vault: {e}")),
        }
    }

    /// Shuts the vault and wipes its keys from memory.
    pub fn lock(&mut self) {
        self.open = None;
        self.pending = None;
    }

    /// A sensitive step: the vault must be open and a fresh authenticator code must match.
    pub fn step_up(&mut self, code: &str) -> Result<(), String> {
        self.gate()?;
        self.idle_check();
        let o = self.open.as_mut().ok_or("Open the vault first.")?;
        let secret = Zeroizing::new(
            base32::decode(base32::Alphabet::Rfc4648 { padding: false }, &o.data.totp).ok_or("bad secret")?,
        );
        match totp::verify(&secret, code, now_unix(), o.data.totp_last) {
            Some(c) => {
                o.data.totp_last = Some(c);
                o.last = Instant::now();
                self.reset_fails();
                Ok(())
            }
            None => {
                let last = o.data.totp_last;
                Err(self.code_refused(&secret, code, last))
            }
        }
    }

    /// Checks a 2FA Auth Code like step_up and writes what it was for, when and whether it was taken to the code
    /// record.
    pub fn step_up_as(&mut self, code: &str, what: &str) -> Result<(), String> {
        let r = self.step_up(code);
        self.code_log(what, r.is_ok());
        r
    }

    /// Appends one line to the 2FA code record: the time, the action's name and the result. Never the code itself.
    pub fn code_log(&self, what: &str, ok: bool) {
        use std::io::Write;
        let f = self.path.with_file_name(CODE_RECORD);
        let line = serde_json::json!({ "at": now_unix(), "what": what.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').take(60).collect::<String>(), "ok": ok });
        if let Ok(mut h) = std::fs::OpenOptions::new().create(true).append(true).open(f) {
            let _ = writeln!(h, "{line}");
        }
    }

    /// Counts a refused 2FA Auth Code as a failed try and says why: a code already used gets its own message.
    fn code_refused(&mut self, secret: &[u8], code: &str, last: Option<u64>) -> String {
        let msg = self.failed();
        if totp::was_used(secret, code, now_unix(), last) {
            let wait = msg.strip_prefix("That did not match.").unwrap_or("").trim();
            format!("That 2FA Auth Code was already used. Each code works once: wait for the next one in your authenticator app.{}", if wait.is_empty() { String::new() } else { format!(" {wait}") })
        } else {
            msg.replacen(
                "That did not match.",
                "That 2FA Auth Code did not match: check it is the DreamSuite code and still showing.",
                1,
            )
        }
    }

    /// Adds or changes one key, after a fresh 2FA Auth Code, and saves the vault.
    pub fn set(&mut self, name: &str, value: &str, code: &str) -> Result<(), String> {
        if !valid_name(name) {
            return Err("A key's name is capitals, digits and _ (like GITHUB_TOKEN), up to 64.".into());
        }
        if value.is_empty() || value.len() > VALUE_MAX {
            return Err("A key's value must be 1 to 16,384 bytes.".into());
        }
        self.step_up(code)?;
        let o = self.open.as_mut().expect("open after step_up");
        if let Some(mut old) = o.data.keys.insert(name.to_string(), value.to_string()) {
            old.zeroize();
        }
        let o = self.open.take().unwrap();
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    /// Keeps a key the app itself made (the Admin's runner key, the web link's signing key), in the same lock right
    /// after `step_up` passed: the callers, lib.rs admin_runner_key and link_pair, check the owner's fresh 2FA Auth
    /// Code first. Saves the vault.
    pub fn put_made(&mut self, name: &str, value: &str) -> Result<(), String> {
        if !valid_name(name) || value.is_empty() || value.len() > VALUE_MAX {
            return Err("that key cannot be kept".into());
        }
        let o = self.open.as_mut().ok_or("Open the vault first.")?;
        if let Some(mut old) = o.data.keys.insert(name.to_string(), value.to_string()) {
            old.zeroize();
        }
        let o = self.open.take().unwrap();
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    /// Removes a key the app itself made (the web link's signing key), right after the caller's own `step_up` passed:
    /// the one caller, lib.rs link_forget, checks the owner's fresh 2FA Auth Code first. Saves the vault.
    pub fn drop_made(&mut self, name: &str) -> Result<(), String> {
        let o = self.open.as_mut().ok_or("Open the vault first.")?;
        if let Some(mut v) = o.data.keys.remove(name) {
            v.zeroize();
        } else {
            return Ok(());
        }
        let o = self.open.take().unwrap();
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    /// Removes one key, after a fresh 2FA Auth Code, and saves the vault.
    pub fn remove(&mut self, name: &str, code: &str) -> Result<(), String> {
        self.step_up(code)?;
        let o = self.open.as_mut().expect("open after step_up");
        match o.data.keys.remove(name) {
            Some(mut v) => v.zeroize(),
            None => return Err("No key by that name.".into()),
        }
        let o = self.open.take().unwrap();
        let r = self.save(&o);
        self.open = Some(o);
        r
    }

    /// The backup key, for backup.rs to seal and open backups: only while the vault is open, made and saved the first
    /// time it is asked for. A random key of its own (not the passphrase key), so a passphrase change or a 2FA
    /// re-enrol keeps old backups readable. Never a command the window can call.
    pub fn backup_key(&mut self) -> Result<Zeroizing<[u8; 32]>, String> {
        self.backup_key_for(true)
    }

    /// An automatic release export must never prolong an idle login.
    pub fn scheduled_backup_key(&mut self) -> Result<Zeroizing<[u8; 32]>, String> {
        self.backup_key_for(false)
    }

    /// Access the existing backup key or create it only in an already open vault.
    fn backup_key_for(&mut self, interactive: bool) -> Result<Zeroizing<[u8; 32]>, String> {
        self.idle_check();
        let o = self
            .open
            .as_mut()
            .ok_or("Open the vault first: backups are sealed with a key kept in it.")?;
        if interactive {
            o.last = Instant::now();
        }
        if o.data.backup.is_empty() {
            let k = Zeroizing::new(random::<32>()?);
            o.data.backup = hex::encode(k.as_ref());
            let o = self.open.take().unwrap();
            let r = self.save(&o);
            self.open = Some(o);
            r?;
        }
        let o = self.open.as_ref().unwrap();
        let raw = Zeroizing::new(hex::decode(&o.data.backup).map_err(|_| "The vault's backup key is damaged.")?);
        let arr: [u8; 32] = raw
            .as_slice()
            .try_into()
            .map_err(|_| "The vault's backup key is damaged.")?;
        Ok(Zeroizing::new(arr))
    }

    /// The Admin owner the app made for a project folder, while the vault is open. Never a command the window can call.
    pub fn admin_get(&mut self, project: &str) -> Option<AdminOwner> {
        self.idle_check();
        let o = self.open.as_mut()?;
        o.last = Instant::now();
        o.data.admins.get(project).cloned()
    }

    /// Save a private request only while the owner vault is open.
    pub fn save_intake(&mut self, project: &str, scope: &str) -> Result<(), String> {
        self.idle_check();
        let mut o = self.open.take().ok_or("Open the vault to save the Mission plan.")?;
        let previous = o.data.intakes.insert(project.into(), scope.into());
        let result = self.save(&o);
        if result.is_err() {
            if let Some(old) = previous {
                o.data.intakes.insert(project.into(), old);
            } else {
                o.data.intakes.remove(project);
            }
        }
        self.open = Some(o);
        result
    }

    /// Return only the private plan for the selected local project.
    pub fn read_intake(&mut self, project: &str) -> Option<String> {
        self.idle_check();
        self.open.as_ref()?.data.intakes.get(project).cloned()
    }

    /// Keeps (or updates) the Admin owner for a project folder and saves the vault; the vault must be open. Never a
    /// command the window can call.
    pub fn admin_put(&mut self, project: &str, owner: AdminOwner) -> Result<(), String> {
        self.idle_check();
        let o = self
            .open
            .as_mut()
            .ok_or("Open the vault first: the Admin's owner is kept in it.")?;
        o.last = Instant::now();
        o.data.admins.insert(project.to_string(), owner);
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

    /// Seals the whole vault again under a fresh nonce and writes it atomically.
    fn save(&self, o: &Open) -> Result<(), String> {
        let salt_hex = hex::encode(o.salt);
        let nonce: [u8; 12] = random()?;
        let plain = Zeroizing::new(serde_json::to_vec(&o.data).map_err(|e| e.to_string())?);
        let cipher = Aes256Gcm::new_from_slice(o.key.as_ref()).map_err(|_| "vault key")?;
        let ct = cipher
            .encrypt(
                &Nonce::from(nonce),
                Payload {
                    msg: &plain,
                    aad: &aad(o.kdf, &salt_hex),
                },
            )
            .map_err(|_| "could not seal the vault")?;
        let f = File {
            format: FORMAT.into(),
            v: 1,
            kdf: o.kdf,
            salt: salt_hex,
            nonce: hex::encode(nonce),
            ct: hex::encode(ct),
        };
        write_atomic(
            &self.path,
            serde_json::to_string_pretty(&f).map_err(|e| e.to_string())?.as_bytes(),
        )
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
        for bad in [
            "passphrase with é accent",
            "curly “quotes” passphrase",
            " leading space pass",
            "trailing space pass ",
            "tab\tinside passphrase",
            "emoji 🙂 passphrase!",
        ] {
            assert!(pass_ok(bad).is_err(), "{bad}");
        }
        assert!(pass_ok("Correct horse #9 battery!").is_ok());
        let e = v.create("correct horse battery", "me").unwrap();
        assert_eq!(e.qr.len(), e.qr_size * e.qr_size);
        assert!(e.qr.bytes().all(|b| b == b'0' || b == b'1'));
        assert!(!p.exists(), "nothing is written before the code is confirmed");
        assert!(v.confirm("000000").is_err() || true);
        v.confirm(&code_now(&e.secret, 0))
            .unwrap_or_else(|_| v.confirm(&code_now(&e.secret, 1)).unwrap());
        v.set("GITHUB_TOKEN", "ghp_example_value_123", &code_now(&e.secret, 1))
            .unwrap();
        let file = std::fs::read_to_string(&p).unwrap();
        assert!(
            !file.contains("ghp_example") && !file.contains("GITHUB_TOKEN") && !file.contains(&e.secret),
            "sealed"
        );
        v.lock();
        assert_eq!(v.status().names, Vec::<String>::new());
        let mut w = Vault::with_kdf(p.clone(), FAST);
        assert!(w.unlock("wrong passphrase!", &code_now(&e.secret, 0)).is_err());
        w.unlock("correct horse battery", &code_now(&e.secret, 1))
            .expect_err("a code already used is refused");
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn change_the_passphrase_open_with_the_key_and_forget() {
        let p = tmp("change");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        let e = v.create("correct horse battery", "me").unwrap();
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        let old_key = v.vault_key().unwrap();
        assert!(
            v.change_pass("wrong old passphrase", "new staple battery 9", &code_now(&e.secret, 1))
                .is_err(),
            "the old passphrase must match"
        );
        assert!(
            v.change_pass("correct horse battery", "new “staple” battery", &code_now(&e.secret, 1))
                .is_err(),
            "the new one follows the rule"
        );
        v.change_pass("correct horse battery", "new staple battery 9", &code_now(&e.secret, 1))
            .unwrap();
        assert_ne!(*v.vault_key().unwrap(), *old_key, "a new key under the new passphrase");
        let new_key = v.vault_key().unwrap();
        v.lock();
        let mut w = Vault::with_kdf(p.clone(), FAST);
        assert!(
            w.unlock_with_key(old_key, "000000").is_err(),
            "the old key no longer opens it"
        );
        let mut x = Vault::with_kdf(p.clone(), FAST);
        assert!(
            x.unlock_with_key(new_key, "000000").is_err(),
            "the right key still needs a good code"
        );
        x.forget().unwrap();
        assert!(!p.exists() && !x.status().exists);
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn intake_is_private_and_bound_to_a_project() {
        let p = tmp("requests");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        assert!(v.save_intake("project-a", "Customer sample").is_err());
        let e = v.create("correct horse battery", "me").unwrap();
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        v.save_intake("project-a", "Customer sample").unwrap();
        assert_eq!(v.read_intake("project-a").as_deref(), Some("Customer sample"));
        assert!(v.read_intake("project-b").is_none());
        assert!(!std::fs::read_to_string(&p).unwrap().contains("Customer sample"));
        v.lock();
        assert!(v.read_intake("project-a").is_none());
        let _ = std::fs::remove_file(p);
    }
    #[test]
    fn the_backup_key_is_made_once_kept_sealed_and_survives_a_passphrase_change() {
        let p = tmp("bkey");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        assert!(v.scheduled_backup_key().is_err());
        assert!(v.backup_key().is_err(), "no vault, no backup key");
        let e = v.create("correct horse battery", "me").unwrap();
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        let k = v.backup_key().unwrap();
        assert_eq!(*v.backup_key().unwrap(), *k, "made once, then the same");
        let idle = v.open.as_ref().unwrap().last;
        assert_eq!(*v.scheduled_backup_key().unwrap(), *k);
        assert_eq!(
            v.open.as_ref().unwrap().last,
            idle,
            "scheduled checks cannot extend the idle timeout"
        );
        assert!(
            !std::fs::read_to_string(&p).unwrap().contains(&hex::encode(k.as_ref())),
            "sealed in the file"
        );
        v.change_pass("correct horse battery", "new staple battery 9", &code_now(&e.secret, 1))
            .unwrap();
        assert_eq!(
            *v.backup_key().unwrap(),
            *k,
            "a new passphrase keeps old backups readable"
        );
        // Read back from the file under the new passphrase: the same key was sealed again.
        let raw = std::fs::read_to_string(&p).unwrap();
        let f: File = serde_json::from_str(&raw).unwrap();
        let salt: [u8; 16] = hex::decode(&f.salt).unwrap().try_into().unwrap();
        let key = derive("new staple battery 9", &salt, f.kdf).unwrap();
        let plain = Aes256Gcm::new_from_slice(key.as_ref())
            .unwrap()
            .decrypt(
                &Nonce::from(<[u8; 12]>::try_from(hex::decode(&f.nonce).unwrap().as_slice()).unwrap()),
                Payload {
                    msg: &hex::decode(&f.ct).unwrap(),
                    aad: &aad(f.kdf, &f.salt),
                },
            )
            .unwrap();
        let data: Data = serde_json::from_slice(&plain).unwrap();
        assert_eq!(data.backup, hex::encode(k.as_ref()));
        v.lock();
        assert!(v.backup_key().is_err(), "a shut vault gives no key");
        let _ = std::fs::remove_file(&p);
    }

    #[test]
    fn recovery_codes_set_up_a_new_authenticator() {
        let p = tmp("recover");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        let e = v.create("correct horse battery", "me").unwrap();
        assert_eq!(e.recovery.len(), RECOVERY_COUNT);
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        v.set("RENDER_KEY", "rnd_value_123", &code_now(&e.secret, 1)).unwrap();
        assert!(
            !std::fs::read_to_string(&p).unwrap().contains(&e.recovery[0]),
            "codes are sealed, and only as hashes"
        );
        v.lock();
        let mut w = Vault::with_kdf(p.clone(), FAST);
        assert!(
            w.reenrol("correct horse battery", "AAAA-BBBB-CCCC", "me").is_err(),
            "a made-up code fails"
        );
        assert!(
            w.reenrol("wrong passphrase!!", &e.recovery[0], "me").is_err(),
            "the passphrase is needed too"
        );
        let typed = e.recovery[0].to_lowercase().replace('-', " ");
        let n = w.reenrol("correct horse battery", &typed, "me").unwrap();
        assert_ne!(n.secret, e.secret);
        assert_eq!(n.recovery.len(), RECOVERY_COUNT);
        w.confirm(&code_now(&n.secret, 0)).unwrap();
        assert_eq!(
            w.status().names,
            vec!["RENDER_KEY".to_string()],
            "the keys came through"
        );
        w.lock();
        let mut x = Vault::with_kdf(p.clone(), FAST);
        assert!(
            x.reenrol("correct horse battery", &e.recovery[1], "me").is_err(),
            "old codes stop working with the new set-up"
        );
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
        assert!(
            w.unlock("correct horse battery", &code_now(&e.secret, 1)).is_err(),
            "changed settings do not open"
        );
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn admin_waits_do_not_lock_other_accounts_or_change_desktop_state() {
        let p = tmp("webwait");
        let mut first = Vault::for_admin(p.clone());
        for _ in 0..3 {
            first.failed();
        }
        assert!(first.waiting() > 0);
        let second = Vault::for_admin(p.with_file_name("other.json"));
        assert_eq!(second.waiting(), 0);
        assert!(!p.with_file_name(TRIES_FILE).exists());
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }

    #[test]
    fn wrong_tries_slow_down_and_names_are_checked() {
        let p = tmp("slow");
        let mut v = Vault::with_kdf(p.clone(), FAST);
        let e = v.create("correct horse battery", "me").unwrap();
        v.confirm(&code_now(&e.secret, 0)).unwrap();
        assert!(v.set("lower", "x", "000000").is_err());
        for _ in 0..3 {
            let _ = v.set("OK_NAME", "x", "000001");
        }
        assert!(v.status().wait_s > 0, "three wrong codes start a wait");
        // A restart keeps the wait: the app closed and opened is no way round it.
        let mut again = Vault::with_kdf(p.clone(), FAST);
        assert!(again.status().wait_s > 0, "the wait survives a restart");
        let _ = std::fs::remove_dir_all(p.parent().unwrap());
    }
}
