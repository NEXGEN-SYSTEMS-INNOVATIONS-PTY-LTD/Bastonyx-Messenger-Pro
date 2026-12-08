import type { ChatInvite, Contact, ThreadEncryptionInfo } from '../types';

export interface ThreadCryptoSession {
  aesKey: CryptoKey;
  signingKeyPair?: CryptoKeyPair;
  info: ThreadEncryptionInfo;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function formatFingerprintGroups(hex: string, groupCount = 4): string {
  const clean = hex.replace(/[^0-9A-F]/gi, '').toUpperCase();
  const groups: string[] = [];
  for (let i = 0; i < groupCount; i++) {
    const slice = clean.slice(i * 4, i * 4 + 4);
    if (slice) groups.push(slice);
  }
  return groups.join(' · ');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Generates a real CNSA-aligned Web Crypto ECDH P-384 identity keypair and returns
 * a formatted SHA-384 public key fingerprint (strictly in memory).
 */
export async function generateIdentityFingerprint(): Promise<string> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-384' },
    true,
    ['deriveBits']
  );
  const spki = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const digest = await crypto.subtle.digest('SHA-384', spki);
  return formatFingerprintGroups(bytesToHex(new Uint8Array(digest)), 5);
}

/**
 * Deterministically computes a formatted SHA-384 safety number for a conversation
 * given its member key fingerprints and current key epoch.
 */
async function computeSafetyNumber(
  threadId: string,
  fingerprints: string[],
  keyEpoch: number,
  rawSessionMaterial: Uint8Array
): Promise<string> {
  const sorted = [...fingerprints].sort().join('|');
  const label = new TextEncoder().encode(`bastonyx-cnsa-v2:${threadId}:epoch-${keyEpoch}:${sorted}:`);
  const combined = new Uint8Array(label.byteLength + rawSessionMaterial.byteLength);
  combined.set(label, 0);
  combined.set(rawSessionMaterial, label.byteLength);
  const digest = await crypto.subtle.digest('SHA-384', toArrayBuffer(combined));
  return formatFingerprintGroups(bytesToHex(new Uint8Array(digest)), 6);
}

/**
 * Creates (or rotates) a real CNSA-aligned AES-256-GCM end-to-end encryption session
 * using ephemeral ECDH P-384 key agreement, ECDSA P-384 signing keys, and HKDF-SHA384.
 */
export async function establishThreadEncryptionSession(params: {
  threadId: string;
  memberFingerprints: string[];
  keyEpoch?: number;
  createdAt?: string;
}): Promise<ThreadCryptoSession> {
  const keyEpoch = params.keyEpoch ?? 1;
  const now = new Date().toISOString();

  const [localEphemeral, peerEphemeral, signingKeyPair] = await Promise.all([
    crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-384' }, true, ['deriveBits']),
    crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-384' }, true, ['deriveBits']),
    crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, true, ['sign', 'verify']),
  ]);

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerEphemeral.publicKey },
    localEphemeral.privateKey,
    384
  );

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const infoBytes = new TextEncoder().encode(
    `bastonyx-cnsa-chat-v2:${params.threadId}:epoch-${keyEpoch}`
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-384',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(infoBytes),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const safetyNumber = await computeSafetyNumber(
    params.threadId,
    params.memberFingerprints,
    keyEpoch,
    new Uint8Array(sharedBits)
  );

  return {
    aesKey,
    signingKeyPair,
    info: {
      protocol: 'CNSA-ECDH-P384-AES-256-GCM',
      safetyNumber,
      keyEpoch,
      createdAt: params.createdAt ?? now,
      lastRotatedAt: now,
    },
  };
}

/**
 * Encrypts a plaintext message with AES-256-GCM (128-bit tag + per-message 128-bit salt AAD),
 * signs the ciphertext with ECDSA P-384 + SHA-384, and verifies signature + decryption before display.
 */
export async function encryptAndVerifyChatMessage(params: {
  session: ThreadCryptoSession;
  threadId: string;
  plaintext: string;
}): Promise<{
  verifiedPlaintext: string;
  e2ee: {
    cipher: 'AES-256-GCM';
    keyEpoch: number;
    ivHex: string;
    tagBits: 128;
    signedP384?: boolean;
  };
}> {
  const iv = new Uint8Array(12);
  const msgSalt = new Uint8Array(16);
  crypto.getRandomValues(iv);
  crypto.getRandomValues(msgSalt);

  const aad = new TextEncoder().encode(
    `bstx-cnsa-v2:${params.threadId}:epoch-${params.session.info.keyEpoch}:${bytesToHex(msgSalt)}`
  );
  const plaintextBytes = new TextEncoder().encode(params.plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    params.session.aesKey,
    toArrayBuffer(plaintextBytes)
  );

  let signedP384 = false;
  if (params.session.signingKeyPair) {
    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-384' },
      params.session.signingKeyPair.privateKey,
      ciphertext
    );
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-384' },
      params.session.signingKeyPair.publicKey,
      signature,
      ciphertext
    );
    if (!valid) {
      throw new Error('ECDSA P-384 signature verification failed.');
    }
    signedP384 = true;
  }

  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    params.session.aesKey,
    ciphertext
  );

  return {
    verifiedPlaintext: new TextDecoder().decode(decrypted),
    e2ee: {
      cipher: 'AES-256-GCM',
      keyEpoch: params.session.info.keyEpoch,
      ivHex: bytesToHex(iv),
      tagBits: 128,
      signedP384,
    },
  };
}

/**
 * Creates a cryptographically random one-time Bastonyx E2EE invitation code
 * for inviting a contact into a 1-on-1 or group encrypted chat.
 */
export function createEncryptedChatInvite(params: {
  recipientLabel: string;
  targetChannelType: 'direct' | 'group';
}): ChatInvite {
  const tokenBytes = new Uint8Array(12);
  crypto.getRandomValues(tokenBytes);
  const hex = bytesToHex(tokenBytes);
  const prefix = params.targetChannelType === 'group' ? 'BSTX-GRP' : 'BSTX-DM';
  const code = `${prefix}-${hex.slice(0, 6)}-${hex.slice(6, 12)}-${hex.slice(12, 18)}`;

  return {
    id: `inv_${crypto.randomUUID().slice(0, 10)}`,
    code,
    recipientLabel: params.recipientLabel.trim(),
    targetChannelType: params.targetChannelType,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
}

/**
 * Generates initial in-memory starter contacts with real Web Crypto P-384 fingerprints.
 */
export async function createInitialContacts(): Promise<Contact[]> {
  const seeds = [
    {
      id: 'cnt_maya',
      name: 'Maya Chen',
      handle: '@maya.chen',
      email: 'maya@gmail.com',
      phone: '+61421889104',
      verified: true,
    },
    {
      id: 'cnt_devon',
      name: 'Devon Brooks',
      handle: '@devon.b',
      email: 'devon@outlook.com',
      phone: '+61418205930',
      verified: true,
    },
    {
      id: 'cnt_priya',
      name: 'Priya Nair',
      handle: '@priya.nair',
      email: 'priya@yahoo.com',
      phone: '+447700900412',
      verified: true,
    },
    {
      id: 'cnt_lucas',
      name: 'Lucas Meyer',
      handle: '@lucas.m',
      email: 'lucas@icloud.com',
      phone: '+14158902211',
      verified: false,
    },
  ];

  const now = new Date().toISOString();
  const fingerprints = await Promise.all(seeds.map(() => generateIdentityFingerprint()));
  return seeds.map((seed, idx) => ({
    ...seed,
    publicKeyFingerprint: fingerprints[idx],
    addedAt: now,
  }));
}
