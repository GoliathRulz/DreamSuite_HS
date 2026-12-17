// An old database link that can only do TLS 1.2, stepped down in crypto.config.json.
// Flow: crypto-scan.mjs reads this file as text and judges it at its step-down level; nothing runs it.
// Works with: selftest/run.mjs, selftest/sample/crypto.config.json.
const db = { minVersion: 'TLSv1.2' };
