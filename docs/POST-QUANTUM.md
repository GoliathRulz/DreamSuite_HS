# Post-quantum cryptography in DreamSuite

What this page is: the list of every place DreamSuite uses cryptography, which of those a future quantum computer
could break, what DreamSuite does about each one, and what has been tested. It is not a certification. DreamSuite is
"post-quantum ready" in the parts listed as hybrid below, nothing more; no one can honestly call software
"quantum-proof".

## The short version

- A large quantum computer, if one is ever built, could break the public-key methods most software uses today (RSA,
  elliptic curves such as X25519 and Ed25519) with Shor's algorithm. It would not break AES-256 or SHA-256 in any
  practical way: Grover's algorithm at most halves their strength, and 256 bits halved is still 128.
- The worry today is "record now, decrypt later": someone keeps a copy of encrypted traffic and opens it once such a
  machine exists. Key exchange is what protects traffic, so key exchange is the first thing to change.
- NIST published the first post-quantum standards in August 2024: FIPS 203 (ML-KEM, key exchange) and FIPS 204
  (ML-DSA, signatures). The draft NIST IR 8547 sets out the move away from RSA and elliptic curves, with them no longer allowed
  after 2035.
- DreamSuite uses hybrids: the classic method and the post-quantum one together, so an attacker has to break both. If
  a flaw is ever found in the new method, the classic one still holds, and the other way round.

## Inventory

| Where | What it does | Method | Quantum risk | Status in 1.9 |
| --- | --- | --- | --- | --- |
| PC to GitHub, the web Admin and every other HTTPS call (reqwest, rustls) | Keeps traffic private | TLS 1.3 key exchange | Classic X25519 alone: yes (record now, decrypt later) | **Hybrid.** The app installs the aws-lc-rs provider at start; its first offer is X25519MLKEM768 (ML-KEM-768 + X25519). A server that does not offer it gets X25519 as before. |
| PC to web Admin link (link.rs, web lib/link.mjs) | Proves each call comes from that PC | Ed25519 signature | Yes (forgery) | **Hybrid.** Every call carries an Ed25519 and an ML-DSA-65 (FIPS 204) signature; the web checks both once a device has given its ML-DSA key, and then refuses a call without it or with a different key. |
| Web Admin HTTPS (Render, or Caddy when self-hosted) | Keeps browser traffic private | TLS 1.3 key exchange | As above | Render: the live sites negotiated X25519MLKEM768 in a device test. Caddy 2.10 and later offer X25519MLKEM768 by default (its release notes); not tested here. |
| Vault, backups, Move to a new PC (vault.rs, backup.rs, movepc.rs) | Keeps keys and data private at rest | AES-256-GCM, key from Argon2id | Grover only: 128-bit strength left | No change needed. |
| Screen lock (lock.rs) | Checks the PIN | Argon2id hash | Grover only | No change needed. |
| Web chat and client fields (sealbox.mjs) | Keeps text private in the database | AES-256-GCM | Grover only | No change needed. |
| Web sessions and codes (auth.mjs) | Signs people in | Random tokens, SHA-256 | Grover only | No change needed. |
| 2FA Auth Codes (totp.rs) | Second factor | HMAC-SHA1 (RFC 6238) | Grover only on a 30-second code | No change needed; it is what authenticator apps read. |
| App updates (Tauri updater) | Proves an update is ours | minisign Ed25519, plus ML-DSA-65 on each release | Yes (a forged update) | **Second signature shipping.** Every release's installer carries `<installer>.mldsa`, an ML-DSA-65 (FIPS 204) signature made in the release run with the owner's key (GitHub environment `release-signing`) and checked there against the public key the app carries (`src-tauri/keys/release-mldsa65.pub.pem`) before anything is published. Installed clients through 2.0.4 check minisign only. This Windows updater additionally requires the same ML-DSA signature in the platform entry of latest.json. It verifies the versioned filename and exact downloaded bytes before installation. Publish the updated feed together with this build. |
| Mission release keys (signkey.rs) | Signs a Mission's public releases | minisign Ed25519, sent to GitHub sealed with libsodium (X25519) | Yes | Not changed: GitHub's secrets API requires the libsodium sealed box, and the Tauri updater requires minisign. |
| Data connections (dataconn.rs) | Talks to Databricks or Snowflake | TLS 1.3 as above | As above | Hybrid offered; whether those services accept it is theirs. |

## A Mission's encryption level

Each Mission picks a level on Security > Post-quantum, from the kit's `crypto/` part (its `LEVELS.md` says what each
asks, with sources):

- **Post-quantum** (the default): TLS 1.3 with the hybrid key exchange X25519MLKEM768 offered.
- **Modern**: TLS 1.3; post-quantum when the platform offers it.
- **Compatible**: TLS 1.2 or 1.3, only AEAD ciphers with forward secrecy.

Every level sits above a floor nobody can go below: no unencrypted links to other machines, nothing older than TLS 1.2,
no RC4, DES, 3DES or NULL suites, no MD5 or SHA-1 for signatures, passwords or keys, and certificate checks always on.
A part of the Mission that cannot reach its level (an old database, a partner's server) gets a step-down of its own in
`crypto.config.json`, with the reason written down. A level is applied with **Apply this level**; a lower one first says
what it gives up and takes the 2FA Auth Code, and each change is written to the security record (Security, Agent keys).
A level the kit does not know shows as an error, never as Post-quantum. Applying a level adds the `check:crypto` suite, which reads the
Mission's code and settings (it runs nothing and connects nowhere). **Check my server** opens TLS handshakes to the
host typed and says which versions it takes, whether it offers X25519MLKEM768 and who issued the certificate, so a
company proxy that inspects traffic shows itself.

## What was tested

- The link: a Rust test signs with ML-DSA-65 and writes a vector; the web checks it with the add-on and with Node's own
  ML-DSA (Node 24 and later), both ways (web/test/link-vector.test.mjs). The web suite pairs devices with and without
  the post-quantum key, and refuses a missing, wrong or swapped key (web/test/web.test.mjs).
- TLS: a Rust test checks that the provider's first key-exchange group is X25519MLKEM768 (src-tauri/src/pqtls.rs). The
  PC's Security > Post-quantum tab connects to any host and shows the group the server actually picked, so the owner
  can see it on their own network.
- Not tested here: a live handshake from this build machine (its network proxy ends TLS itself), Caddy, and Databricks
  or Snowflake.

## Libraries

- aws-lc-rs 1.19 (not its FIPS build): ML-KEM in TLS, ML-DSA-65
  signing and checking on the PC and in the web add-on.
- rustls 0.23 with the aws-lc-rs provider.
- Not used: the RustCrypto ml-dsa crate, because its README says it has not been audited.

## Works with

src-tauri/src/pqtls.rs, src-tauri/src/link.rs, src-tauri/src/commands/pq.rs, src-tauri/src/commands/crypto.rs, ui/pq.js, web/server/lib/link.mjs,
docs/THREAT-MODEL.md.
