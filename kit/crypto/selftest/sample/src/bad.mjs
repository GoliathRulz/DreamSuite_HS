// A sample with planted faults for the crypto selftest; never real code.
// Flow: crypto-scan.mjs reads this file as text and must find each planted fault; nothing runs it.
// Works with: selftest/run.mjs.
const api = 'http://api.shop-sample.com/v1';
const t = { minVersion: 'TLSv1', rejectUnauthorized: false };
const h = createHash('md5');
const k = { ecdhCurve: 'X25519:P-256' };
