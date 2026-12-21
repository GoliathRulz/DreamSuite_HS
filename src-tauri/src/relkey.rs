//! THE POST-QUANTUM RELEASE KEY, the checking side. The publisher makes an ML-DSA-65 (FIPS 204) key with OpenSSL 3.5
//! or later (standard encrypted PKCS#8); the release run signs each download with it beside today's Ed25519 update
//! signature (tools/pq-sign.mjs), so a forged update needs both keys. The app holds only the public half and checks
//! with it here; nothing in the app or the repository ever holds the private half.
//! Flow: tools/pq-sign.mjs (release run) writes <file>.mldsa; the updater calls verify before it installs.
//! Works with: link.rs (the same ML-DSA-65 check for linked PCs), docs/POST-QUANTUM.md (how the key is made and kept).

/// The first line of every signed text, so a release signature can never be taken for any other DreamSuite signature.
pub const SIGN_LABEL: &str = "dreamsuite-release-mldsa65/1";

/// The publisher's release public key (made 2026-12-16 checked; SHA-256 of its DER begins 1e17e09ba1a62816).
/// This pin is independent of the update feed. Earlier builds shipped it without enforcing the second signature.
pub const RELEASE_PUBLIC_PEM: &str = include_str!("../keys/release-mldsa65.pub.pem");

/// The DER header of an ML-DSA-65 public key (SubjectPublicKeyInfo, OID 2.16.840.1.101.3.4.3.18) before its 1,952
/// raw bytes, as RFC 9881 and OpenSSL write it.
const SPKI_HEAD: [u8; 22] = [
    0x30, 0x82, 0x07, 0xb2, 0x30, 0x0b, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x12, 0x03, 0x82,
    0x07, 0xa1, 0x00,
];

/// The raw public key (base64url) from an OpenSSL "PUBLIC KEY" PEM, refused unless it is exactly an ML-DSA-65 key.
pub fn public_from_pem(pem: &str) -> Result<String, String> {
    use base64::Engine;
    let body: String = pem
        .lines()
        .map(str::trim)
        .skip_while(|l| *l != "-----BEGIN PUBLIC KEY-----")
        .skip(1)
        .take_while(|l| *l != "-----END PUBLIC KEY-----")
        .collect();
    let der = base64::engine::general_purpose::STANDARD
        .decode(body)
        .map_err(|_| "this is not a PEM public key".to_string())?;
    let raw = der
        .strip_prefix(&SPKI_HEAD[..])
        .filter(|r| r.len() == aws_lc_rs::signature::ML_DSA_65_SIGNING.public_key_len())
        .ok_or("this is not an ML-DSA-65 public key")?;
    Ok(crate::link::b64(raw))
}

/// The text a release signature covers: the label, the file's name and the SHA-256 (hex) of its bytes, one per line.
pub fn signed_text(name: &str, sha256_hex: &str) -> String {
    format!("{SIGN_LABEL}\n{name}\n{sha256_hex}\n")
}

/// True when sig (base64url) is the public key's (base64url) release signature of the file with this name and bytes.
pub fn verify(public: &str, name: &str, bytes: &[u8], sig: &str) -> bool {
    use sha2::Digest;
    let h = hex::encode(sha2::Sha256::digest(bytes));
    crate::link::pq_verify(public, &signed_text(name, &h), sig)
}

/// Bind the claimed Windows version to the publisher's signed installer name and downloaded bytes.
pub fn check_update(version: &str, bytes: &[u8], feed: &serde_json::Value) -> Result<(), String> {
    let key = public_from_pem(RELEASE_PUBLIC_PEM)?;
    if matches_update(&key, version, bytes, feed) {
        Ok(())
    } else {
        Err("The second update signature is missing or invalid. Nothing was installed.".into())
    }
}

/// The same sidecar checked during release is carried in the platform entry of latest.json.
fn matches_update(key: &str, version: &str, bytes: &[u8], feed: &serde_json::Value) -> bool {
    let name = format!("DreamSuite-Harness-Studio_{version}_x64-setup.exe");
    feed.pointer("/platforms/windows-x86_64/mldsa")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|sig| sig.len() < 8192 && verify(key, &name, bytes, sig))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A throwaway key and signature made by Node.js 24 (OpenSSL 3.5), the way a release run signs.
    const VECTOR: &str = include_str!("relkey_vector.json");

    #[test]
    fn reads_an_openssl_key_and_checks_its_signature() {
        let v: serde_json::Value = serde_json::from_str(VECTOR).unwrap();
        let pk = public_from_pem(v["public_pem"].as_str().unwrap()).unwrap();
        let text = signed_text(v["name"].as_str().unwrap(), v["sha256"].as_str().unwrap());
        let sig = v["sig"].as_str().unwrap();
        assert!(crate::link::pq_verify(&pk, &text, sig));
        assert!(!crate::link::pq_verify(&pk, &signed_text("g.exe", "abc"), sig));
    }

    #[test]
    fn the_shipped_release_key_is_an_ml_dsa_65_key() {
        assert!(public_from_pem(RELEASE_PUBLIC_PEM).is_ok());
    }

    #[test]
    fn refuses_what_is_not_an_ml_dsa_65_public_key() {
        assert!(public_from_pem("nothing").is_err());
        assert!(public_from_pem("-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA\n-----END PUBLIC KEY-----").is_err());
    }

    #[test]
    fn checks_a_file_by_name_and_bytes() {
        let seed = [9u8; 32];
        let pk = crate::link::pq_public(&seed).unwrap();
        use sha2::Digest;
        let h = hex::encode(sha2::Sha256::digest(b"bytes"));
        let sig = crate::link::pq_sign(&seed, &signed_text("a.exe", &h)).unwrap();
        let name = "DreamSuite-Harness-Studio_2.0.5_x64-setup.exe";
        let proof = crate::link::pq_sign(&seed, &signed_text(name, &h)).unwrap();
        let feed = serde_json::json!({"platforms":{"windows-x86_64":{"mldsa":proof}}});
        assert!(matches_update(&pk, "2.0.5", b"bytes", &feed));
        assert!(!matches_update(&pk, "2.0.6", b"bytes", &feed));
        assert!(!matches_update(&pk, "2.0.5", b"changed", &feed));
        assert!(!matches_update(&pk, "2.0.5", b"bytes", &serde_json::Value::Null));
        assert!(check_update("2.0.5", b"bytes", &feed).is_err());
        assert!(verify(&pk, "a.exe", b"bytes", &sig));
        assert!(!verify(&pk, "a.exe", b"other", &sig));
        assert!(!verify(&pk, "b.exe", b"bytes", &sig));
    }
}
