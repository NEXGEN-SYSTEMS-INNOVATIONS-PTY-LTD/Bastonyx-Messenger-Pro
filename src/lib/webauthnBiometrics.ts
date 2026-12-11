/**
 * Real WebAuthn / FIDO2 Biometric & Passkey (Keypass) Login.
 *
 * Supports two WebAuthn credential modes:
 * - 'biometric': Platform authenticator (`authenticatorAttachment: 'platform'`,
 *   `userVerification: 'required'`) — Face ID, Touch ID, Windows Hello, Android Biometrics.
 * - 'passkey': Discoverable passkey / security key (`residentKey: 'required'`,
 *   `userVerification: 'required'`, any attachment) — iCloud Keychain, Google Password Manager,
 *   QR cross-device passkeys, password managers, and USB/NFC FIDO2 hardware keys.
 *
 * Security invariants:
 * - Private keys never leave the authenticator hardware or OS passkey vault.
 * - Only credential ID, SPKI public key, COSE algorithm, RP ID, transports, and signCount are persisted.
 * - Every login/unlock ceremony generates a fresh 32-byte CSPRNG challenge and cryptographically verifies:
 *   1. Returned credential ID strictly matches an enrolled credential for the current host (`rpId`).
 *   2. `clientDataJSON.type === 'webauthn.get'`, exact challenge match, and exact origin match.
 *   3. `authenticatorData` RP ID SHA-256 hash match (constant-time comparison).
 *   4. User Present (`0x01`) AND User Verified (`0x04`) flags.
 *   5. Monotonic `signCount` anti-cloning check when non-zero counters are reported.
 *   6. Web Crypto signature verification over `authenticatorData || SHA-256(clientDataJSON)`
 *      (including ASN.1 DER -> IEEE P1363 conversion for ECDSA P-256).
 */

export type BiometricPublicKeyAlg = -7 | -257;
export type LoginCredentialKind = 'biometric' | 'passkey';

export interface BiometricCredentialRecord {
  credentialIdBase64Url: string;
  publicKeySpkiBase64: string;
  publicKeyAlg: BiometricPublicKeyAlg;
  rpId: string;
  signCount: number;
  label: string;
  kind?: LoginCredentialKind;
  transports?: AuthenticatorTransport[];
  enrolledAt: string;
}

export interface BiometricSupportStatus {
  supported: boolean;
  platformAvailable: boolean;
  passkeySupported: boolean;
  reason?: string;
}

export interface VerifiedCredentialResult {
  verified: true;
  credentialIdBase64Url: string;
  nextSignCount: number;
  matchedLabel: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return base64ToBytes(normalized + padding);
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function detectPlatformBiometricLabel(): string {
  if (typeof navigator === 'undefined') return 'Device Biometrics';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad/i.test(ua)) return 'Face ID / Touch ID';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Touch ID';
  if (/Android/i.test(ua)) return 'Fingerprint / Face Unlock';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Face ID / Fingerprint';
}

export function getBiometricAlgorithmLabel(alg: BiometricPublicKeyAlg): string {
  return alg === -7 ? 'ECDSA P-256 (ES256)' : 'RSA-SHA256 (RS256)';
}

/**
 * Returns all deduplicated WebAuthn credentials (platform biometrics + passkeys) for an account.
 */
export function getEnrolledLoginCredentials(account: {
  biometricCredential?: BiometricCredentialRecord | null;
  passkeys?: BiometricCredentialRecord[];
} | null | undefined): BiometricCredentialRecord[] {
  if (!account) return [];
  const seen = new Set<string>();
  const result: BiometricCredentialRecord[] = [];

  for (const cred of account.passkeys ?? []) {
    if (cred && cred.credentialIdBase64Url && !seen.has(cred.credentialIdBase64Url)) {
      seen.add(cred.credentialIdBase64Url);
      result.push(cred);
    }
  }
  if (account.biometricCredential && !seen.has(account.biometricCredential.credentialIdBase64Url)) {
    seen.add(account.biometricCredential.credentialIdBase64Url);
    result.push(account.biometricCredential);
  }
  return result;
}

/**
 * Updates the monotonic signCount for a verified credential across both `passkeys` and legacy `biometricCredential`.
 */
export function applyVerifiedSignCount<
  T extends {
    biometricCredential?: BiometricCredentialRecord | null;
    passkeys?: BiometricCredentialRecord[];
  },
>(account: T, credentialIdBase64Url: string, nextSignCount: number): T {
  const existing = getEnrolledLoginCredentials(account);
  const updatedList = existing.map((cred) =>
    cred.credentialIdBase64Url === credentialIdBase64Url
      ? { ...cred, signCount: nextSignCount }
      : cred
  );
  return {
    ...account,
    passkeys: updatedList,
    biometricCredential:
      account.biometricCredential?.credentialIdBase64Url === credentialIdBase64Url
        ? { ...account.biometricCredential, signCount: nextSignCount }
        : account.biometricCredential ?? updatedList[0] ?? null,
  };
}

/**
 * Checks whether the current browser context supports WebAuthn passkeys and whether a built-in
 * user-verifying platform biometric authenticator (Face ID, Touch ID, Windows Hello, Fingerprint) is available.
 */
export async function getBiometricSupportStatus(): Promise<BiometricSupportStatus> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      platformAvailable: false,
      passkeySupported: false,
      reason: 'Browser environment unavailable.',
    };
  }

  if (!window.isSecureContext) {
    return {
      supported: false,
      platformAvailable: false,
      passkeySupported: false,
      reason: 'Biometric & Passkey login requires a secure HTTPS or localhost origin.',
    };
  }

  if (
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials ||
    typeof navigator.credentials.create !== 'function' ||
    typeof navigator.credentials.get !== 'function'
  ) {
    return {
      supported: false,
      platformAvailable: false,
      passkeySupported: false,
      reason: 'This browser does not support WebAuthn Biometric or Passkey credentials.',
    };
  }

  try {
    const platformAvailable =
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
        ? await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        : false;

    if (!platformAvailable) {
      return {
        supported: true,
        platformAvailable: false,
        passkeySupported: true,
        reason:
          'No built-in biometric sensor detected, but cross-device Passkeys and USB/NFC security keys are supported.',
      };
    }

    return { supported: true, platformAvailable: true, passkeySupported: true };
  } catch {
    return {
      supported: true,
      platformAvailable: false,
      passkeySupported: true,
      reason: 'Unable to query built-in biometrics in this frame; Passkeys may still work in a top-level tab.',
    };
  }
}

/**
 * Converts an ASN.1 DER-encoded ECDSA signature (`SEQUENCE { INTEGER r, INTEGER s }`)
 * into the fixed-length IEEE P1363 `r || s` format required by Web Crypto `crypto.subtle.verify`.
 */
function derSignatureToP1363(der: Uint8Array, coordinateBytes = 32): Uint8Array {
  let offset = 0;
  if (der.byteLength < 8 || der[offset++] !== 0x30) {
    throw new Error('Invalid ECDSA DER signature header.');
  }

  let seqLen = der[offset++];
  if (seqLen & 0x80) {
    const numLenBytes = seqLen & 0x7f;
    if (numLenBytes === 0 || numLenBytes > 2 || offset + numLenBytes > der.byteLength) {
      throw new Error('Malformed ECDSA DER sequence length.');
    }
    seqLen = 0;
    for (let i = 0; i < numLenBytes; i++) {
      seqLen = (seqLen << 8) | der[offset++];
    }
  }

  if (offset + seqLen !== der.byteLength) {
    throw new Error('ECDSA DER signature length mismatch.');
  }

  const readInteger = (): Uint8Array => {
    if (offset >= der.byteLength || der[offset++] !== 0x02) {
      throw new Error('Expected ASN.1 INTEGER tag in ECDSA signature.');
    }
    if (offset >= der.byteLength) {
      throw new Error('Unexpected end of ECDSA signature.');
    }
    const intLen = der[offset++];
    if (intLen === 0 || offset + intLen > der.byteLength) {
      throw new Error('Invalid ASN.1 INTEGER length in ECDSA signature.');
    }

    let raw = der.subarray(offset, offset + intLen);
    offset += intLen;

    // Strip a single positive-sign leading zero byte if present
    if (raw.byteLength === coordinateBytes + 1 && raw[0] === 0x00) {
      raw = raw.subarray(1);
    }

    if (raw.byteLength > coordinateBytes) {
      throw new Error('ECDSA signature integer exceeds P-256 coordinate size.');
    }

    const padded = new Uint8Array(coordinateBytes);
    padded.set(raw, coordinateBytes - raw.byteLength);
    return padded;
  };

  const r = readInteger();
  const s = readInteger();

  if (offset !== der.byteLength) {
    throw new Error('Unexpected trailing bytes in ECDSA DER signature.');
  }

  return concatBytes(r, s);
}

async function importBiometricPublicKey(
  spkiBase64: string,
  alg: BiometricPublicKeyAlg
): Promise<CryptoKey> {
  const spkiBytes = base64ToBytes(spkiBase64);
  if (alg === -7) {
    return crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
  }
  if (alg === -257) {
    return crypto.subtle.importKey(
      'spki',
      toArrayBuffer(spkiBytes),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
  }
  throw new Error(`Unsupported WebAuthn public key algorithm: ${String(alg)}`);
}

interface ParsedClientData {
  type?: string;
  challenge?: string;
  origin?: string;
}

function verifyClientDataJson(
  clientDataBytes: Uint8Array,
  expectedType: 'webauthn.create' | 'webauthn.get',
  expectedChallengeBase64Url: string
): void {
  let parsed: ParsedClientData;
  try {
    parsed = JSON.parse(textDecoder.decode(clientDataBytes)) as ParsedClientData;
  } catch {
    throw new Error('Malformed WebAuthn clientDataJSON payload.');
  }

  if (parsed.type !== expectedType) {
    throw new Error(`Unexpected WebAuthn ceremony type: ${parsed.type ?? 'unknown'}.`);
  }
  if (parsed.challenge !== expectedChallengeBase64Url) {
    throw new Error('WebAuthn challenge mismatch.');
  }
  if (parsed.origin !== window.location.origin) {
    throw new Error('WebAuthn origin verification failed.');
  }
}

async function verifyAuthenticatorDataHeader(
  authData: Uint8Array,
  expectedRpId: string
): Promise<{ signCount: number }> {
  if (authData.byteLength < 37) {
    throw new Error('Authenticator data is truncated.');
  }

  const expectedRpIdHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(textEncoder.encode(expectedRpId)))
  );
  const actualRpIdHash = authData.subarray(0, 32);
  if (!constantTimeEqual(actualRpIdHash, expectedRpIdHash)) {
    throw new Error('Authenticator RP ID hash mismatch.');
  }

  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw new Error('User verification (biometric or passkey PIN) was not confirmed by the authenticator.');
  }

  const view = new DataView(authData.buffer, authData.byteOffset, authData.byteLength);
  const signCount = view.getUint32(33, false);
  return { signCount };
}

/**
 * Registers either a platform biometric credential (`mode: 'biometric'`) or a discoverable
 * Passkey / Security Key (`mode: 'passkey'`) for the active Bastonyx identity.
 */
export async function registerLoginCredential(
  identity: {
    displayName: string;
    identifier: string;
  },
  mode: LoginCredentialKind = 'biometric',
  options?: {
    label?: string;
    excludeCredentialIds?: string[];
  }
): Promise<BiometricCredentialRecord> {
  const status = await getBiometricSupportStatus();
  if (!status.supported) {
    throw new Error(status.reason || 'WebAuthn is not supported in this browser.');
  }
  if (mode === 'biometric' && !status.platformAvailable) {
    throw new Error(
      status.reason ||
        'No built-in biometric sensor detected. Try registering a Passkey / Security Key instead.'
    );
  }

  const rpId = window.location.hostname;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const expectedChallengeBase64Url = bytesToBase64Url(challenge);

  // Derive an opaque 32-byte WebAuthn user handle from the account identifier
  const userHandleBuffer = await crypto.subtle.digest(
    'SHA-256',
    toArrayBuffer(textEncoder.encode(`bastonyx-webauthn-v1:${identity.identifier.toLowerCase()}`))
  );

  const excludeCredentials: PublicKeyCredentialDescriptor[] = (
    options?.excludeCredentialIds ?? []
  ).map((id) => ({
    type: 'public-key',
    id: toArrayBuffer(base64UrlToBytes(id)),
  }));

  const authenticatorSelection: AuthenticatorSelectionCriteria =
    mode === 'biometric'
      ? {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        }
      : {
          residentKey: 'required',
          requireResidentKey: true,
          userVerification: 'required',
        };

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rp: {
        name: 'Bastonyx Messenger',
        id: rpId,
      },
      user: {
        id: userHandleBuffer,
        name: identity.identifier,
        displayName: identity.displayName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection,
      excludeCredentials,
      attestation: 'none',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Credential registration returned no response.');
  }

  const attestationResponse = credential.response as AuthenticatorAttestationResponse;
  verifyClientDataJson(
    new Uint8Array(attestationResponse.clientDataJSON),
    'webauthn.create',
    expectedChallengeBase64Url
  );

  if (
    typeof attestationResponse.getPublicKey !== 'function' ||
    typeof attestationResponse.getPublicKeyAlgorithm !== 'function'
  ) {
    throw new Error(
      'This browser does not expose WebAuthn Level 2 public key export (getPublicKey).'
    );
  }

  const spkiBuffer = attestationResponse.getPublicKey();
  const alg = attestationResponse.getPublicKeyAlgorithm();
  if (!spkiBuffer || (alg !== -7 && alg !== -257)) {
    throw new Error(
      'Authenticator returned an unsupported public key algorithm (expected ES256 or RS256).'
    );
  }

  let initialSignCount = 0;
  if (typeof attestationResponse.getAuthenticatorData === 'function') {
    const authDataBuf = attestationResponse.getAuthenticatorData();
    const { signCount } = await verifyAuthenticatorDataHeader(new Uint8Array(authDataBuf), rpId);
    initialSignCount = signCount;
  }

  const transports =
    typeof attestationResponse.getTransports === 'function'
      ? (attestationResponse.getTransports() as AuthenticatorTransport[])
      : mode === 'biometric'
        ? (['internal'] as AuthenticatorTransport[])
        : undefined;

  const publicKeySpkiBase64 = bytesToBase64(new Uint8Array(spkiBuffer));
  // Verify the exported SPKI key imports cleanly into Web Crypto before persisting
  await importBiometricPublicKey(publicKeySpkiBase64, alg);

  const trimmedCustomLabel = options?.label?.trim();
  const defaultLabel =
    mode === 'biometric' ? detectPlatformBiometricLabel() : 'Passkey / Security Key';

  return {
    credentialIdBase64Url: bytesToBase64Url(new Uint8Array(credential.rawId)),
    publicKeySpkiBase64,
    publicKeyAlg: alg,
    rpId,
    signCount: initialSignCount,
    label: trimmedCustomLabel || defaultLabel,
    kind: mode,
    transports: transports && transports.length > 0 ? transports : undefined,
    enrolledAt: new Date().toISOString(),
  };
}

/**
 * Backwards-compatible wrapper for platform biometric registration.
 */
export async function registerBiometricCredential(identity: {
  displayName: string;
  identifier: string;
}): Promise<BiometricCredentialRecord> {
  return registerLoginCredential(identity, 'biometric');
}

/**
 * Prompts the browser for any matching enrolled Biometric or Passkey credential and performs full
 * cryptographic verification (challenge, origin, RP ID hash, UP+UV flags, monotonic signCount, signature).
 */
export async function verifyAnyEnrolledCredential(
  credentials: BiometricCredentialRecord[]
): Promise<VerifiedCredentialResult> {
  const status = await getBiometricSupportStatus();
  if (!status.supported) {
    throw new Error(status.reason || 'WebAuthn is not supported in this browser.');
  }

  const currentHost = window.location.hostname;
  const hostCredentials = credentials.filter((c) => c.rpId === currentHost);
  if (hostCredentials.length === 0) {
    throw new Error(
      `No enrolled Biometric or Passkey credentials match "${currentHost}". Re-enroll on this host or sign in with your passphrase.`
    );
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const expectedChallengeBase64Url = bytesToBase64Url(challenge);

  const allowCredentials: PublicKeyCredentialDescriptor[] = hostCredentials.map((cred) => ({
    type: 'public-key',
    id: toArrayBuffer(base64UrlToBytes(cred.credentialIdBase64Url)),
    ...(cred.transports && cred.transports.length > 0 ? { transports: cred.transports } : {}),
  }));

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: toArrayBuffer(challenge),
      rpId: currentHost,
      allowCredentials,
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Biometric / Passkey verification returned no assertion.');
  }

  const returnedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
  const matchedRecord = hostCredentials.find((c) => c.credentialIdBase64Url === returnedId);
  if (!matchedRecord) {
    throw new Error('Returned WebAuthn credential ID does not match any enrolled identity.');
  }

  const assertionResponse = assertion.response as AuthenticatorAssertionResponse;
  const clientDataBytes = new Uint8Array(assertionResponse.clientDataJSON);
  verifyClientDataJson(clientDataBytes, 'webauthn.get', expectedChallengeBase64Url);

  const authDataBytes = new Uint8Array(assertionResponse.authenticatorData);
  const { signCount } = await verifyAuthenticatorDataHeader(authDataBytes, matchedRecord.rpId);

  // Anti-cloning check: when both stored and reported counters are non-zero, signCount must advance
  if (matchedRecord.signCount > 0 && signCount > 0 && signCount <= matchedRecord.signCount) {
    throw new Error(
      'Authenticator signature counter did not advance. Sign in with your passphrase and re-enroll this passkey.'
    );
  }

  const clientDataHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(clientDataBytes))
  );
  const signedPayload = concatBytes(authDataBytes, clientDataHash);
  const rawSignature = new Uint8Array(assertionResponse.signature);

  const publicKey = await importBiometricPublicKey(
    matchedRecord.publicKeySpkiBase64,
    matchedRecord.publicKeyAlg
  );

  let signatureValid = false;
  if (matchedRecord.publicKeyAlg === -7) {
    const p1363Signature = derSignatureToP1363(rawSignature, 32);
    signatureValid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      toArrayBuffer(p1363Signature),
      toArrayBuffer(signedPayload)
    );
  } else {
    signatureValid = await crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      publicKey,
      toArrayBuffer(rawSignature),
      toArrayBuffer(signedPayload)
    );
  }

  if (!signatureValid) {
    throw new Error('Biometric / Passkey cryptographic signature verification failed.');
  }

  return {
    verified: true,
    credentialIdBase64Url: matchedRecord.credentialIdBase64Url,
    nextSignCount: Math.max(matchedRecord.signCount, signCount),
    matchedLabel: matchedRecord.label,
  };
}

/**
 * Verifies a single specific enrolled Biometric or Passkey credential.
 */
export async function verifyBiometricAssertion(
  record: BiometricCredentialRecord
): Promise<{ verified: true; nextSignCount: number }> {
  const result = await verifyAnyEnrolledCredential([record]);
  return {
    verified: true,
    nextSignCount: result.nextSignCount,
  };
}

/**
 * Translates WebAuthn DOMExceptions into clear, actionable messages without leaking raw internals.
 */
export function formatWebAuthnError(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
        return 'Biometric / Passkey prompt was cancelled, timed out, or blocked by an embedded browser frame. You can retry or use your passphrase.';
      case 'SecurityError':
        return 'WebAuthn Passkeys are restricted in this embedded frame or origin. Open Bastonyx in a top-level HTTPS tab or installed PWA to use Biometric / Passkey login.';
      case 'InvalidStateError':
        return 'This Biometric or Passkey authenticator is already registered for your identity.';
      case 'NotSupportedError':
        return 'This authenticator does not support ES256/RS256 Passkey verification.';
      case 'AbortError':
        return 'Biometric / Passkey authentication was interrupted. Please try again.';
      default:
        return err.message || 'Biometric / Passkey authentication failed.';
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Biometric / Passkey authentication failed.';
}
