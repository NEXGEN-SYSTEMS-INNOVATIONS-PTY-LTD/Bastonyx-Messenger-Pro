import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_STORAGE_KEY,
  DENSITY_STORAGE_KEY_REF,
  FONT_STORAGE_KEY,
  buildOtpAuthUri,
  clearAllLocalStorageData,
  computeTotpCode,
  createInitialShieldState,
  decodeBase32Secret,
  evaluatePassphrase,
  generateBase32Secret,
  verifyTotpCode,
} from './autonomousShield';

// Official RFC 6238 Appendix B ASCII seed "12345678901234567890" encoded in RFC 4648 Base32
const RFC6238_BASE32_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('decodeBase32Secret decodes RFC 4648 Base32 secret accurately', () => {
  const decoded = new TextDecoder().decode(decodeBase32Secret(RFC6238_BASE32_SECRET));
  assert.equal(decoded, '12345678901234567890');
});

test('computeTotpCode matches official IETF RFC 6238 HMAC-SHA1 test vectors', async () => {
  // t = 59s -> 8-digit RFC 6238 vector is 94287082 -> 6-digit TOTP is 287082
  const code59 = await computeTotpCode(RFC6238_BASE32_SECRET, 59_000);
  assert.equal(code59, '287082');

  // t = 1111111109s -> 8-digit RFC 6238 vector is 07081804 -> 6-digit TOTP is 081804
  const code1111 = await computeTotpCode(RFC6238_BASE32_SECRET, 1_111_111_109_000);
  assert.equal(code1111, '081804');
});

test('verifyTotpCode accepts ±1 30s clock-skew window and rejects stale or invalid codes', async () => {
  const secret = generateBase32Secret();
  const baseTime = 1_735_000_000_000;
  const currentCode = await computeTotpCode(secret, baseTime);

  assert.equal(await verifyTotpCode(secret, currentCode, baseTime), true);
  // +30s (+1 step) still accepted for clock-skew tolerance
  assert.equal(await verifyTotpCode(secret, currentCode, baseTime + 30_000), true);
  // -30s (-1 step) still accepted for clock-skew tolerance
  assert.equal(await verifyTotpCode(secret, currentCode, baseTime - 30_000), true);
  // +90s (+3 steps) rejected
  assert.equal(await verifyTotpCode(secret, currentCode, baseTime + 90_000), false);
  assert.equal(await verifyTotpCode(secret, 'not-6d', baseTime), false);
});

test('buildOtpAuthUri produces standards-compliant otpauth://totp URI', () => {
  const uri = buildOtpAuthUri('alice@gmail.com', 'JBSWY3DPEHPK3PXP');
  assert.ok(uri.startsWith('otpauth://totp/Bastonyx%20Messenger%3Aalice%40gmail.com?'));
  assert.ok(uri.includes('secret=JBSWY3DPEHPK3PXP'));
  assert.ok(uri.includes('algorithm=SHA1'));
  assert.ok(uri.includes('digits=6'));
  assert.ok(uri.includes('period=30'));
});

test('createInitialShieldState exposes only genuine session fingerprint and rotation counter', () => {
  const state = createInitialShieldState('A1B2-C3D4-E5F6');
  assert.equal(state.sessionFingerprint, 'A1B2-C3D4-E5F6');
  assert.equal(state.keyRotations, 0);
  assert.equal('maskedIp' in state, false);
  assert.equal('virtualMac' in state, false);
});

test('evaluatePassphrase and clearAllLocalStorageData enforce exact policy invariants', () => {
  assert.equal(evaluatePassphrase('Bastonyx9!').valid, true);
  assert.equal(evaluatePassphrase('BASTONYX9!').valid, false);

  const backing = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
      removeItem: (k: string) => {
        backing.delete(k);
      },
    },
  });

  try {
    globalThis.localStorage.setItem(ACCOUNT_STORAGE_KEY, '{"displayName":"Alice"}');
    globalThis.localStorage.setItem(FONT_STORAGE_KEY, '{"fontSizePx":15}');
    globalThis.localStorage.setItem(DENSITY_STORAGE_KEY_REF, 'compact');

    clearAllLocalStorageData();

    assert.equal(globalThis.localStorage.getItem(ACCOUNT_STORAGE_KEY), null);
    assert.equal(globalThis.localStorage.getItem(FONT_STORAGE_KEY), null);
    assert.equal(globalThis.localStorage.getItem(DENSITY_STORAGE_KEY_REF), null);
  } finally {
    if (prevStorage !== undefined) {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  }
});
