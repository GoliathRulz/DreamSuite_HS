// A sample that meets the Post-quantum level for the crypto selftest.
// Flow: crypto-scan.mjs reads this file as text and must find nothing; nothing runs it.
// Works with: selftest/run.mjs.
const api = 'https://api.shop-sample.com/v1';
const local = 'http://localhost:8080';
const t = { minVersion: 'TLSv1.3', ecdhCurve: 'X25519MLKEM768:X25519' };
// crypto-level: allow file checksum for cache names only, never security
const etag = createHash('sha1');
