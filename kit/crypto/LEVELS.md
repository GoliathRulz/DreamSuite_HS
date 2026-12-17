# Encryption levels

A project picks one level in `crypto.config.json` (no file means **Post-quantum**). `crypto-scan.mjs` holds its code
and settings to that level and `crypto-server.mjs` checks a live server against it. A part that cannot reach the level
(an old database, a partner's server) gets a **step-down** of its own, with the reason written down; the rest of the
project keeps its level. Nothing ever goes below the floor.

## The floor (every level, never waived)

| Rule | What is refused |
|---|---|
| F1-plaintext | `http://` or `ws://` to another machine (localhost and the reserved test names are fine) |
| F2-old-tls | SSL, TLS 1.0 or TLS 1.1 |
| F3-broken-cipher | RC4, DES, 3DES, NULL, EXPORT and anonymous suites |
| F4-broken-hash | MD5 or SHA-1 for a signature, password or key (a checksum that guards nothing may be waived, with its reason) |
| F5-no-cert-check | certificate checking turned off |

The floor follows NIST SP 800-52 Rev. 2 (TLS 1.2 or newer) and RFC 8996 (TLS 1.0 and 1.1 deprecated). Every level
also refuses CBC suites and RSA key transport, so what remains is AEAD with forward secrecy.

## The levels

| Level | What it asks | Blocks on |
|---|---|---|
| **Post-quantum** (default) | TLS 1.3 with the hybrid key exchange X25519MLKEM768 offered; AES-256-GCM or ChaCha20-Poly1305; hybrid signatures (Ed25519 with ML-DSA-65) where the platform has them | the floor, CBC or RSA key transport, TLS 1.2 as the lowest version, a key exchange list without X25519MLKEM768, Go's `tlsmlkem=0` |
| **Modern** | TLS 1.3; post-quantum when the platform offers it | the floor, CBC or RSA key transport, TLS 1.2 as the lowest version (a list without ML-KEM only warns) |
| **Compatible** | TLS 1.2 or 1.3 with AEAD suites and forward secrecy only | the floor, CBC or RSA key transport |

A server that still accepts TLS 1.2 for older visitors meets every level with a warning: the level is about what the
project offers and asks for, and TLS 1.3 clients still get the post-quantum handshake.

## Platform limits, said plainly

- Node.js offers X25519MLKEM768 by default from Node.js 24 (OpenSSL 3.5); older versions cannot.
- Go offers it by default from Go 1.24 when `CurvePreferences` is not set; `GODEBUG=tlsmlkem=0` turns it off.
- OpenSSL 3.5 and newer offer X25519MLKEM768 and X25519 key shares by default; Python and most servers use the
  system's OpenSSL, so the server's OpenSSL decides.
- A hosting edge (a CDN or load balancer) answers TLS for you: `crypto-server.mjs` checks what visitors really get.
- A company network proxy that inspects TLS answers in the server's place; `crypto-server.mjs` prints the
  certificate's issuer so you can tell, and the check should then be run from another network.

Never describe any level as "quantum-proof": post-quantum means the key exchange resists the attacks known today.

## Sources

- NIST SP 800-52 Rev. 2, Guidelines for TLS implementations: https://csrc.nist.gov/pubs/sp/800/52/r2/final
- RFC 8996, Deprecating TLS 1.0 and 1.1: https://www.rfc-editor.org/rfc/rfc8996
- FIPS 203 (ML-KEM): https://csrc.nist.gov/pubs/fips/203/final
- OpenSSL 3.5 release notes: https://openssl-library.org/news/openssl-3.5-notes
- Go 1.24 release notes (crypto/tls): https://go.dev/doc/go1.24
