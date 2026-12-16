//! Time-based one-time codes (RFC 6238, HMAC-SHA1, 30 s steps, 6 digits: what every authenticator app reads from an
//! otpauth:// QR code). Used to open the vault and before every sensitive step.
//! Flow: vault.rs makes the secret at enrolment and calls verify for every code; codes one step either side count.
//! Works with: vault.rs, lock.rs (2FA unlock).

use hmac::{Hmac, KeyInit, Mac};
use sha1::Sha1;

/// The authenticator code's step in seconds and its number of digits (RFC 6238 defaults).
pub const STEP: u64 = 30;
pub const DIGITS: u32 = 6;

/// The code for one 30-second counter (RFC 4226 dynamic truncation).
pub fn code_at(secret: &[u8], counter: u64) -> u32 {
    let mut mac = <Hmac<Sha1> as KeyInit>::new_from_slice(secret).expect("HMAC takes a key of any length");
    mac.update(&counter.to_be_bytes());
    let h = mac.finalize().into_bytes();
    let o = (h[h.len() - 1] & 0x0f) as usize;
    let bin = ((h[o] as u32 & 0x7f) << 24) | ((h[o + 1] as u32) << 16) | ((h[o + 2] as u32) << 8) | (h[o + 3] as u32);
    bin % 10u32.pow(DIGITS)
}

/// Checks a typed code against now and one step either side (clock drift), never the same step twice: `last_used`
/// is the counter of the last code accepted, so a code seen over a shoulder cannot be replayed. Returns the counter.
pub fn verify(secret: &[u8], typed: &str, unix_now: u64, last_used: Option<u64>) -> Option<u64> {
    let t = typed.trim().replace(' ', "");
    if t.len() != DIGITS as usize || !t.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let want: u32 = t.parse().ok()?;
    let now = unix_now / STEP;
    for c in [now.saturating_sub(1), now, now + 1] {
        if last_used.map(|l| c <= l).unwrap_or(false) {
            continue;
        }
        // Compare without an early exit on the first differing digit.
        if constant_eq(code_at(secret, c), want) {
            return Some(c);
        }
    }
    None
}

/// True when the typed code is right but its step was already used (the reason a correct-looking code is refused), so
/// the screen can say "wait for the next code" instead of "did not match". Call only after verify returned None and the
/// vault key itself has proven the user (the secret is inside the sealed vault, so nobody else can ask).
pub fn was_used(secret: &[u8], typed: &str, unix_now: u64, last_used: Option<u64>) -> bool {
    let Some(l) = last_used else { return false };
    let t = typed.trim().replace(' ', "");
    let Ok(want) = t.parse::<u32>() else { return false };
    if t.len() != DIGITS as usize {
        return false;
    }
    let now = unix_now / STEP;
    [now.saturating_sub(1), now, now + 1]
        .into_iter()
        .any(|c| c <= l && constant_eq(code_at(secret, c), want))
}

/// Compares two codes without stopping early, so timing tells nothing.
fn constant_eq(a: u32, b: u32) -> bool {
    (a ^ b) == 0
}

/// The otpauth URI an authenticator app reads (the QR code holds this).
pub fn uri(secret_b32: &str, account: &str) -> String {
    let enc = |s: &str| {
        s.bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() || b == b'-' || b == b'.' || b == b'_' {
                    (b as char).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect::<String>()
    };
    format!(
        "otpauth://totp/{}:{}?secret={}&issuer={}&algorithm=SHA1&digits={}&period={}",
        enc("DreamSuite"),
        enc(account),
        secret_b32,
        enc("DreamSuite"),
        DIGITS,
        STEP
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_reused_code_is_named_as_used_not_wrong() {
        let secret = b"12345678901234567890";
        let now = 59 * STEP;
        let c = verify(secret, &format!("{:06}", code_at(secret, 59)), now, None).unwrap();
        let again = format!("{:06}", code_at(secret, 59));
        assert!(verify(secret, &again, now, Some(c)).is_none());
        assert!(was_used(secret, &again, now, Some(c)));
        assert!(!was_used(secret, "000000", now, Some(c)) || code_at(secret, 59) == 0);
        assert!(!was_used(secret, &again, now, None));
    }

    // RFC 6238 Appendix B, SHA1 column (8-digit values; the last 6 digits are the 6-digit code).
    const K: &[u8] = b"12345678901234567890";

    #[test]
    fn rfc6238_vectors() {
        for (t, eight) in [
            (59u64, 94287082u32),
            (1111111109, 7081804),
            (1111111111, 14050471),
            (1234567890, 89005924),
            (2000000000, 69279037),
        ] {
            assert_eq!(code_at(K, t / STEP), eight % 1_000_000, "t={t}");
        }
    }

    #[test]
    fn verify_takes_drift_and_refuses_replay_and_junk() {
        let now = 1_234_567_890u64;
        let c = format!("{:06}", code_at(K, now / STEP));
        let used = verify(K, &c, now, None).expect("current code");
        assert!(
            verify(K, &c, now, Some(used)).is_none(),
            "the same code twice is refused"
        );
        let prev = format!("{:06}", code_at(K, now / STEP - 1));
        assert!(verify(K, &prev, now, None).is_some(), "one step of drift");
        let old = format!("{:06}", code_at(K, now / STEP - 3));
        assert!(verify(K, &old, now, None).is_none(), "three steps old");
        assert!(verify(K, "12345", now, None).is_none());
        assert!(verify(K, "abcdef", now, None).is_none());
    }

    #[test]
    fn uri_shape() {
        assert_eq!(
            uri("ABC", "me@x"),
            "otpauth://totp/DreamSuite:me%40x?secret=ABC&issuer=DreamSuite&algorithm=SHA1&digits=6&period=30"
        );
    }
}
