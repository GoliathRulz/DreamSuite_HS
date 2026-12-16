//! SIGNING KEYS FOR PUBLIC RELEASES.
//!
//! The app makes the key pair itself, the same way as tauri-cli 2.13's `signer generate` (its
//! crates/tauri-cli/src/helpers/updater_signature.rs: minisign `generate_encrypted_keypair`, each box as text, then
//! base64), with minisign 0.10.0, the version tauri-cli 2.13.0 locks, so the Tauri updater reads the public key. The
//! private key is sealed to the public repository's own secrets key (libsodium sealed box, as GitHub's REST docs for
//! "Create or update a repository secret" require) and sent straight to GitHub as two Actions secrets: it never reaches
//! the clipboard, a log or the window. A copy stays in the key vault; the public key is shown to share.
//! Flow: lib.rs signing_key_make -> name_ok / pass_ok -> generate -> seal for each secret -> GitHub API.
//! Works with: lib.rs (signing_key_status, signing_key_make), vault.rs (put_made), updates.rs (verify_sig, in tests).
use base64::Engine;
use zeroize::Zeroizing;

/// The secret names Tauri's own build reads for signing (Tauri's updater docs), offered first.
pub const KEY_NAME: &str = "TAURI_SIGNING_PRIVATE_KEY";
/// The password's secret name to go with KEY_NAME.
pub const PASS_NAME: &str = "TAURI_SIGNING_PRIVATE_KEY_PASSWORD";
/// The secret name for the post-quantum (ML-DSA-65) half of the release key, which a release run signs with.
pub const PQ_KEY_NAME: &str = "RELEASE_PQ_SIGNING_KEY";
/// Shortest password taken for the key.
pub const PASS_MIN: usize = 12;

/// A new key pair, base64 like `tauri signer generate` writes it. The private half is encrypted with the password.
pub struct Pair {
    pub public: String,
    pub private: Zeroizing<String>,
}

/// A secret's name: capitals, digits and _, up to 60, not starting with a digit or GITHUB_ (GitHub's naming rules).
pub fn name_ok(n: &str) -> bool {
    !n.is_empty()
        && n.len() <= 60
        && n.bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
        && !n.as_bytes()[0].is_ascii_digit()
        && !n.starts_with("GITHUB_")
}

/// The key's password: at least PASS_MIN characters, at most 256, typed the same twice.
pub fn pass_ok(a: &str, b: &str) -> Result<(), String> {
    if a != b {
        return Err("The two passwords are not the same.".into());
    }
    let n = a.chars().count();
    if !(PASS_MIN..=256).contains(&n) {
        return Err(format!("Pick a password of {PASS_MIN} to 256 characters."));
    }
    Ok(())
}

/// Makes a password-encrypted key pair in tauri-cli's form.
pub fn generate(password: &str) -> Result<Pair, String> {
    let b = base64::engine::general_purpose::STANDARD;
    let kp = minisign::KeyPair::generate_encrypted_keypair(Some(password.to_string()))
        .map_err(|e| format!("the key could not be made: {e}"))?;
    let pk = kp
        .pk
        .to_box()
        .map_err(|e| format!("the public key could not be written: {e}"))?
        .to_string();
    let sk = Zeroizing::new(
        kp.sk
            .to_box(None)
            .map_err(|e| format!("the private key could not be written: {e}"))?
            .to_string(),
    );
    Ok(Pair {
        public: b.encode(pk),
        private: Zeroizing::new(b.encode(sk.as_bytes())),
    })
}

/// The post-quantum half of a release key: ML-DSA-65 (FIPS 204) as PEM, the public key as SubjectPublicKeyInfo and the
/// private key as PKCS#8 (its seed), which Node.js 24 and OpenSSL 3.5 read. The private PEM is not password-encrypted:
/// it only ever travels sealed to GitHub's secrets key and into the vault, both encrypted.
pub struct PqPair {
    pub public_pem: String,
    pub private_pem: Zeroizing<String>,
}

/// The first line of every text a Mission's post-quantum release signature covers, so it cannot pass for another.
pub const PQ_LABEL: &str = "release-mldsa65/1";

/// Writes DER bytes as PEM with the given label, 64 characters a line.
fn pem(label: &str, der: &[u8]) -> String {
    let b = base64::engine::general_purpose::STANDARD.encode(der);
    let mut out = format!("-----BEGIN {label}-----\n");
    for chunk in b.as_bytes().chunks(64) {
        out.push_str(std::str::from_utf8(chunk).unwrap_or_default());
        out.push('\n');
    }
    out.push_str(&format!("-----END {label}-----\n"));
    out
}

/// Makes an ML-DSA-65 key pair and proves it before handing it over: it signs a test text and checks the signature
/// with the public key, so a key that does not work never reaches GitHub.
pub fn generate_pq() -> Result<PqPair, String> {
    use aws_lc_rs::encoding::AsDer;
    use aws_lc_rs::signature::{KeyPair, PqdsaKeyPair, UnparsedPublicKey, ML_DSA_65, ML_DSA_65_SIGNING};
    let kp = PqdsaKeyPair::generate(&ML_DSA_65_SIGNING).map_err(|_| "the post-quantum key could not be made")?;
    let public_der = kp
        .public_key()
        .as_der()
        .map_err(|_| "the post-quantum public key could not be written")?;
    let private_der = Zeroizing::new(
        kp.to_pkcs8v1()
            .map_err(|_| "the post-quantum private key could not be written")?
            .as_ref()
            .to_vec(),
    );
    let test = format!("{PQ_LABEL}\nkey-test\n");
    let mut sig = vec![0u8; ML_DSA_65_SIGNING.signature_len()];
    let n = kp
        .sign(test.as_bytes(), &mut sig)
        .map_err(|_| "the post-quantum key could not sign its test")?;
    UnparsedPublicKey::new(&ML_DSA_65, public_der.as_ref())
        .verify(test.as_bytes(), &sig[..n])
        .map_err(|_| "the post-quantum key failed its own test")?;
    Ok(PqPair {
        public_pem: pem("PUBLIC KEY", public_der.as_ref()),
        private_pem: Zeroizing::new(pem("PRIVATE KEY", &private_der)),
    })
}

/// Seals a secret's value to a repository's public secrets key (base64, from GitHub), as base64 for the API.
pub fn seal(repo_key_b64: &str, value: &[u8]) -> Result<String, String> {
    let b = base64::engine::general_purpose::STANDARD;
    let raw = b
        .decode(repo_key_b64.trim())
        .map_err(|_| "GitHub's secrets key is not base64".to_string())?;
    let pk: dryoc::classic::crypto_box::PublicKey = raw
        .as_slice()
        .try_into()
        .map_err(|_| "GitHub's secrets key is not 32 bytes".to_string())?;
    let mut sealed = vec![0u8; value.len() + dryoc::constants::CRYPTO_BOX_SEALBYTES];
    dryoc::classic::crypto_box::crypto_box_seal(&mut sealed, value, &pk)
        .map_err(|_| "the secret could not be sealed".to_string())?;
    Ok(b.encode(sealed))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_made_post_quantum_key_is_pem_and_proves_itself() {
        let p = generate_pq().unwrap();
        assert!(p.public_pem.starts_with("-----BEGIN PUBLIC KEY-----\n"));
        assert!(p.private_pem.starts_with("-----BEGIN PRIVATE KEY-----\n"));
        assert!(p.public_pem.lines().all(|l| l.len() <= 64 || l.starts_with("-----")));
        assert!(crate::relkey::public_from_pem(&p.public_pem).is_ok());
        let q = generate_pq().unwrap();
        assert_ne!(p.public_pem, q.public_pem);
        if let Ok(dir) = std::env::var("DS_PQ_KEY_OUT") {
            std::fs::write(format!("{dir}/pub.pem"), &p.public_pem).unwrap();
            std::fs::write(format!("{dir}/priv.pem"), p.private_pem.as_str()).unwrap();
        }
    }

    #[test]
    fn a_made_key_signs_what_the_updater_accepts_and_needs_its_password() {
        let p = generate("correct horse battery").unwrap();
        let b = base64::engine::general_purpose::STANDARD;
        let sk_text = String::from_utf8(b.decode(p.private.as_str()).unwrap()).unwrap();
        let bx = minisign::SecretKeyBox::from_string(&sk_text).unwrap();
        assert!(minisign::SecretKeyBox::from_string(&sk_text)
            .unwrap()
            .into_secret_key(Some("wrong password".into()))
            .is_err());
        let sk = bx.into_secret_key(Some("correct horse battery".into())).unwrap();
        let sig = minisign::sign(None, &sk, std::io::Cursor::new(b"release"), None, None).unwrap();
        // The same check the app's updates use (minisign-verify), on the base64 forms tauri uses.
        crate::updates::verify_sig(b"release", &b.encode(sig.to_string()), &p.public).unwrap();
        assert!(crate::updates::verify_sig(b"other", &b.encode(sig.to_string()), &p.public).is_err());
    }

    #[test]
    fn a_sealed_secret_opens_only_with_the_repository_key() {
        let (pk, sk) = dryoc::classic::crypto_box::crypto_box_keypair();
        let b = base64::engine::general_purpose::STANDARD;
        let sealed = b.decode(seal(&b.encode(pk), b"secret value").unwrap()).unwrap();
        let mut out = vec![0u8; sealed.len() - dryoc::constants::CRYPTO_BOX_SEALBYTES];
        dryoc::classic::crypto_box::crypto_box_seal_open(&mut out, &sealed, &pk, &sk).unwrap();
        assert_eq!(out, b"secret value");
        let (pk2, sk2) = dryoc::classic::crypto_box::crypto_box_keypair();
        assert!(
            dryoc::classic::crypto_box::crypto_box_seal_open(&mut out, &sealed, &pk2, &sk2).is_err(),
            "another key cannot open it"
        );
        assert!(seal("not base64!", b"x").is_err());
    }

    #[test]
    fn names_and_passwords_are_checked() {
        assert!(name_ok(KEY_NAME) && name_ok(PASS_NAME) && name_ok("AMAZING3D_APP_SIGNING_KEY"));
        for bad in ["", "lower", "GITHUB_TOKEN", "1ABC", "A-B", &"A".repeat(61)] {
            assert!(!name_ok(bad), "{bad}");
        }
        assert!(pass_ok("short", "short").is_err());
        assert!(pass_ok("long enough pass", "long enough pasS").is_err());
        assert!(pass_ok("long enough pass", "long enough pass").is_ok());
    }
}
