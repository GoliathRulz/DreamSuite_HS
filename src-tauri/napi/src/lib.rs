//! The DreamSuite core for Node.js: the web edition's server (web/server) calls the same Rust modules as the desktop
//! app through this add-on. It offers only what the server needs, each as a fixed function with plain arguments: no
//! path, program or flag comes from a browser through here, because the server picks every path from its own config.
//! Flow: web/server/lib/core.mjs loads the built add-on (dreamsuite.node); its routes call Vault, catalogue and
//! missions_list; each call runs the core's own checks (Argon2id + AES-256-GCM vault, RFC 6238 codes, wait after
//! wrong tries) exactly as on desktop.
//! Works with: src-tauri/core (dreamsuite-core), web/server (the Node.js server), docs/WEB-EDITION.md.

use dreamsuite_core::{link, manifest, missions, security, stack, vault, workspace};
use napi::bindgen_prelude::*;
use napi_derive::napi;
use std::path::PathBuf;

/// Turns a core error (a plain sentence) into a JavaScript error with the same words.
fn js(e: String) -> Error {
    Error::new(Status::GenericFailure, e)
}

/// Turns anything the core can serialize into a plain JavaScript value.
fn val<T: serde::Serialize>(v: &T) -> Result<serde_json::Value> {
    serde_json::to_value(v).map_err(|e| js(e.to_string()))
}

/// Match an account vault's password cost for an unavailable account without opening any vault.
#[napi]
pub fn dummy_password(pass: String) -> Result<()> {
    let _key = vault::derive(&pass, &[0; 16], vault::KDF).map_err(js)?;
    Ok(())
}

/// The core's version, the same as the desktop app's.
#[napi]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// True when sig is the device key pk's ML-DSA-65 (FIPS 204) signature of text, all base64url: the post-quantum half
/// of a linked device's hybrid signature (web/server/lib/link.mjs checks the Ed25519 half with Node's own crypto).
#[napi]
pub fn pq_verify(pk: String, text: String, sig: String) -> bool {
    link::pq_verify(&pk, &text, &sig)
}

/// The kinds of key found in a text, line by line, never the text itself: the same scanner as Security's scan and
/// Publish to public. Team chat refuses a message with any.
#[napi]
pub fn secret_kinds(text: String) -> Vec<String> {
    let mut out: Vec<String> = text.lines().flat_map(|l| security::shapes_in(l, &[])).collect();
    out.sort();
    out.dedup();
    out
}

/// A screenshot drawn again from its pixels: the fresh WebP bytes and its size.
#[napi(object)]
pub struct CleanImage {
    pub webp: Buffer,
    pub width: u32,
    pub height: u32,
}

/// The widest or tallest picture taken in, in pixels, before it is decoded.
const IMAGE_MAX_SIDE: u32 = 4096;
/// The longest side a kept screenshot has; larger pictures are scaled down to it.
const IMAGE_KEEP_SIDE: u32 = 2000;
/// The most memory one decode may take, in bytes.
const IMAGE_MAX_ALLOC: u64 = 64 * 1024 * 1024;
/// The largest WebP kept, in bytes.
const IMAGE_MAX_OUT: usize = 3 * 1024 * 1024;

/// Decodes a PNG, JPEG or WebP (nothing else, size-limited) and draws it again as a fresh lossless WebP from its
/// pixels only, so nothing hidden in the original (place, camera, comments, extra chunks) survives.
#[napi]
pub fn image_clean(raw: Buffer) -> Result<CleanImage> {
    use image::{ImageFormat, ImageReader, Limits};
    let bytes: &[u8] = &raw;
    let mut reader = ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|_| Error::from_reason("That file is not a picture DreamSuite can read."))?;
    match reader.format() {
        Some(ImageFormat::Png) | Some(ImageFormat::Jpeg) | Some(ImageFormat::WebP) => {}
        _ => return Err(Error::from_reason("Screenshots are PNG, JPEG or WebP pictures only.")),
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(IMAGE_MAX_SIDE);
    limits.max_image_height = Some(IMAGE_MAX_SIDE);
    limits.max_alloc = Some(IMAGE_MAX_ALLOC);
    reader.limits(limits);
    let picture = reader
        .decode()
        .map_err(|_| Error::from_reason("That picture could not be read, or it is larger than 4096 pixels a side."))?;
    let picture = if picture.width() > IMAGE_KEEP_SIDE || picture.height() > IMAGE_KEEP_SIDE {
        picture.resize(IMAGE_KEEP_SIDE, IMAGE_KEEP_SIDE, image::imageops::FilterType::Triangle)
    } else {
        picture
    };
    let rgba = picture.to_rgba8();
    let (width, height) = rgba.dimensions();
    let mut out: Vec<u8> = Vec::new();
    image::codecs::webp::WebPEncoder::new_lossless(&mut out)
        .encode(rgba.as_raw(), width, height, image::ExtendedColorType::Rgba8)
        .map_err(|_| Error::from_reason("That picture could not be saved."))?;
    if out.len() > IMAGE_MAX_OUT {
        return Err(Error::from_reason(
            "That screenshot is too detailed to keep: crop it smaller and paste it again.",
        ));
    }
    Ok(CleanImage {
        webp: out.into(),
        width,
        height,
    })
}

/// Checks a new passphrase by the desktop rules (12 to 256 keyboard characters); the error says what is wrong.
#[napi]
pub fn pass_ok(pass: String) -> Result<()> {
    vault::pass_ok(&pass).map_err(js)
}

/// The platform's stack catalogue, id and name, as on desktop.
#[napi]
pub fn catalogue() -> Result<serde_json::Value> {
    val(&stack::CATALOGUE
        .iter()
        .map(|(id, name)| serde_json::json!({ "id": id, "name": name }))
        .collect::<Vec<_>>())
}

/// The Harness Kit the server ships (its kit folder, chosen by the server): version and source commit, after the
/// kit's file list is checked file for file as on desktop.
#[napi]
pub fn kit_source(kit: String) -> Result<serde_json::Value> {
    let k = PathBuf::from(kit);
    manifest::verify(&k).map_err(js)?;
    let s = manifest::read_source(&k).map_err(js)?;
    Ok(serde_json::json!({ "version": s.version, "commit": s.sotc_commit }))
}

/// The Missions in a workspace folder the server chose (never a path from a browser), with the picked one.
#[napi]
pub fn missions_list(root: String, current: Option<String>) -> Result<serde_json::Value> {
    let ws = workspace::Workspace::open(&PathBuf::from(root)).map_err(js)?;
    val(&missions::list(&ws, current.as_deref()).map_err(js)?)
}

/// One person's key vault, sealed in a file the server names from its own data folder: the desktop vault, unchanged.
/// It opens only with the passphrase and a 2FA Auth Code, holds keys only in memory while open, and waits after
/// wrong tries (the wait is kept beside the vault, so a restart does not reset it).
#[napi]
pub struct Vault {
    inner: vault::Vault,
}

#[napi]
impl Vault {
    /// A vault handle for one file; nothing is read or made until a method asks.
    #[napi(constructor)]
    pub fn new(path: String) -> Self {
        Self {
            inner: vault::Vault::for_admin(PathBuf::from(path)),
        }
    }

    /// Whether the vault exists and is open, its key names (never values), the wait after wrong tries and recovery
    /// codes left.
    #[napi]
    pub fn status(&mut self) -> Result<serde_json::Value> {
        val(&self.inner.status())
    }

    /// Makes a new vault: returns the authenticator secret, its QR modules and the recovery codes, shown once.
    #[napi]
    pub fn create(&mut self, pass: String, account: String) -> Result<serde_json::Value> {
        val(&self.inner.create(&pass, &account).map_err(js)?)
    }

    /// Confirms a new vault with the first code from the authenticator.
    #[napi]
    pub fn confirm(&mut self, code: String) -> Result<()> {
        self.inner.confirm(&code).map_err(js)
    }

    /// Opens the vault with the passphrase and a fresh 2FA Auth Code.
    #[napi]
    pub fn unlock(&mut self, pass: String, code: String) -> Result<()> {
        self.inner.unlock(&pass, &code).map_err(js)
    }

    /// Closes the vault: every key leaves memory.
    #[napi]
    pub fn lock(&mut self) {
        self.inner.lock();
    }

    /// Checks a fresh 2FA Auth Code for one named step (logged by name, never the code).
    #[napi]
    pub fn step_up(&mut self, code: String, what: String) -> Result<()> {
        self.inner.step_up_as(&code, &what).map_err(js)
    }

    /// Saves or replaces one key with a fresh code; the value never comes back out through this add-on.
    #[napi]
    pub fn set(&mut self, name: String, value: String, code: String) -> Result<()> {
        self.inner.set(&name, &value, &code).map_err(js)
    }

    /// Removes one key with a fresh code.
    #[napi]
    pub fn remove(&mut self, name: String, code: String) -> Result<()> {
        self.inner.remove(&name, &code).map_err(js)
    }

    /// A lost authenticator: the passphrase and one unused recovery code start a new authenticator set-up (new secret,
    /// new recovery codes, shown once); `confirm` with a code from the new app writes it. The old secret stops working
    /// then.
    #[napi]
    pub fn reenrol(&mut self, pass: String, recovery: String, account: String) -> Result<serde_json::Value> {
        val(&self.inner.reenrol(&pass, &recovery, &account).map_err(js)?)
    }

    /// New recovery codes for the open vault, with a fresh code; the old ones stop working. Shown once.
    #[napi]
    pub fn new_recovery(&mut self, code: String) -> Result<Vec<String>> {
        self.inner.new_recovery(&code).map_err(js)
    }

    /// Changes the passphrase of the open vault, with the old passphrase and a fresh code.
    #[napi]
    pub fn change_pass(&mut self, old: String, new: String, code: String) -> Result<()> {
        self.inner.change_pass(&old, &new, &code).map_err(js)
    }
}
