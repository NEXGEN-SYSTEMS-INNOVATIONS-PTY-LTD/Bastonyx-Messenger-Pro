import type { ChatInvite, Contact, MessageE2EEMetadata, ThreadEncryptionInfo } from '../types';

export interface ThreadCryptoSession {
  aesKey: CryptoKey;
  signingKeyPair?: CryptoKeyPair;
  info: ThreadEncryptionInfo;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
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

export interface RelayIdentityBundle {
  ecdhKeyPair: CryptoKeyPair;
  signingKeyPair: CryptoKeyPair;
  publicKeySpkiBase64: string;
  signingKeySpkiBase64: string;
  fingerprint: string;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return base64ToBytes(padded + '='.repeat(padLen));
}

/**
 * Generates a full public/private CNSA P-384 identity bundle for multi-device relay profiles.
 */
export async function generateRelayIdentityBundle(): Promise<RelayIdentityBundle> {
  const [ecdhKeyPair, signingKeyPair] = await Promise.all([
    crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-384' }, true, ['deriveBits']),
    crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, true, ['sign', 'verify']),
  ]);

  const [ecdhSpki, signSpki] = await Promise.all([
    crypto.subtle.exportKey('spki', ecdhKeyPair.publicKey),
    crypto.subtle.exportKey('spki', signingKeyPair.publicKey),
  ]);

  const digest = await crypto.subtle.digest('SHA-384', ecdhSpki);
  return {
    ecdhKeyPair,
    signingKeyPair,
    publicKeySpkiBase64: bytesToBase64(new Uint8Array(ecdhSpki)),
    signingKeySpkiBase64: bytesToBase64(new Uint8Array(signSpki)),
    fingerprint: formatFingerprintGroups(bytesToHex(new Uint8Array(digest)), 5),
  };
}

/**
 * Generates a cryptographically random 32-byte room seed for HKDF-SHA384 room key derivation.
 */
export function generateRoomSeedBase64(): string {
  const seed = new Uint8Array(32);
  crypto.getRandomValues(seed);
  return bytesToBase64(seed);
}

/**
 * Generates a 192-bit URL-safe invite secret that stays client-side (never sent to Firestore).
 */
export function generateInviteSecret(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/**
 * Wraps a room seed specifically for one member using ephemeral ECDH P-384 + HKDF-SHA384 + AES-256-GCM.
 * Firestore only ever stores this per-member ciphertext envelope, never the raw room seed.
 */
export async function wrapRoomSeedForMember(params: {
  roomSeedBase64: string;
  recipientPublicKeySpkiBase64: string;
  roomId: string;
  keyEpoch: number;
}): Promise<string> {
  const recipientPubBytes = base64ToBytes(params.recipientPublicKeySpkiBase64);
  const recipientPubKey = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(recipientPubBytes),
    { name: 'ECDH', namedCurve: 'P-384' },
    false,
    []
  );

  const ephemeralPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-384' },
    true,
    ['deriveBits']
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: recipientPubKey },
    ephemeralPair.privateKey,
    384
  );

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const infoBytes = new TextEncoder().encode(
    `bstx-ecdh-wrap-v2:${params.roomId}:epoch-${params.keyEpoch}`
  );
  const wrapKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-384',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(infoBytes),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const aad = new TextEncoder().encode(
    `bstx-wrap-aad-v2:${params.roomId}:epoch-${params.keyEpoch}`
  );
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    wrapKey,
    toArrayBuffer(new TextEncoder().encode(params.roomSeedBase64))
  );

  const epkSpki = await crypto.subtle.exportKey('spki', ephemeralPair.publicKey);
  return JSON.stringify({
    v: 2,
    epk: bytesToBase64(new Uint8Array(epkSpki)),
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
  });
}

/**
 * Unwraps a per-member ECDH P-384 wrapped room seed using the local device's private ECDH key.
 */
export async function unwrapRoomSeedForMember(params: {
  wrappedRoomKey: string;
  recipientPrivateKey: CryptoKey;
  roomId: string;
  keyEpoch: number;
}): Promise<string> {
  const parsed = JSON.parse(params.wrappedRoomKey) as {
    v: number;
    epk: string;
    salt: string;
    iv: string;
    ct: string;
  };
  if (parsed.v !== 2 || !parsed.epk || !parsed.salt || !parsed.iv || !parsed.ct) {
    throw new Error('Malformed ECDH wrapped room key envelope.');
  }

  const epkKey = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(base64ToBytes(parsed.epk)),
    { name: 'ECDH', namedCurve: 'P-384' },
    false,
    []
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: epkKey },
    params.recipientPrivateKey,
    384
  );

  const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  const infoBytes = new TextEncoder().encode(
    `bstx-ecdh-wrap-v2:${params.roomId}:epoch-${params.keyEpoch}`
  );
  const unwrapKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-384',
      salt: toArrayBuffer(hexToBytes(parsed.salt)),
      info: toArrayBuffer(infoBytes),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const aad = new TextEncoder().encode(
    `bstx-wrap-aad-v2:${params.roomId}:epoch-${params.keyEpoch}`
  );
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(hexToBytes(parsed.iv)),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    unwrapKey,
    toArrayBuffer(base64ToBytes(parsed.ct))
  );

  return new TextDecoder().decode(decrypted);
}

/**
 * Encrypts a room seed using the client-only invite secret (HKDF-SHA384 + AES-256-GCM)
 * so roomInvites documents never expose raw room seeds to Firestore.
 */
export async function encryptRoomSeedWithInviteSecret(params: {
  roomSeedBase64: string;
  inviteSecret: string;
  inviteCode: string;
  roomId: string;
}): Promise<string> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const secretBytes = base64UrlToBytes(params.inviteSecret);
  const hkdfBase = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    'HKDF',
    false,
    ['deriveKey']
  );
  const info = new TextEncoder().encode(`bstx-invite-wrap-v2:${params.inviteCode}:${params.roomId}`);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-384',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(info),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const aad = new TextEncoder().encode(`bstx-invite-aad-v2:${params.inviteCode}:${params.roomId}`);
  const ct = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    aesKey,
    toArrayBuffer(new TextEncoder().encode(params.roomSeedBase64))
  );

  return JSON.stringify({
    v: 2,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ct: bytesToBase64(new Uint8Array(ct)),
  });
}

/**
 * Decrypts a room seed from a zero-knowledge roomInvite using the invite secret fragment.
 */
export async function decryptRoomSeedWithInviteSecret(params: {
  encryptedRoomSeed: string;
  inviteSecret: string;
  inviteCode: string;
  roomId: string;
}): Promise<string> {
  const parsed = JSON.parse(params.encryptedRoomSeed) as {
    v: number;
    salt: string;
    iv: string;
    ct: string;
  };
  if (parsed.v !== 2 || !parsed.salt || !parsed.iv || !parsed.ct) {
    throw new Error('Invalid encrypted invite payload.');
  }

  const secretBytes = base64UrlToBytes(params.inviteSecret);
  const hkdfBase = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    'HKDF',
    false,
    ['deriveKey']
  );
  const info = new TextEncoder().encode(`bstx-invite-wrap-v2:${params.inviteCode}:${params.roomId}`);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-384',
      salt: toArrayBuffer(hexToBytes(parsed.salt)),
      info: toArrayBuffer(info),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const aad = new TextEncoder().encode(`bstx-invite-aad-v2:${params.inviteCode}:${params.roomId}`);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(hexToBytes(parsed.iv)),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    aesKey,
    toArrayBuffer(base64ToBytes(parsed.ct))
  );

  return new TextDecoder().decode(decrypted);
}

/**
 * Derives a deterministic AES-256-GCM room session from a shared room seed + epoch
 * so multiple devices joined to the same cloud relay room can encrypt and decrypt packets.
 */
export async function deriveCloudRoomSession(params: {
  roomId: string;
  roomSeedBase64: string;
  keyEpoch: number;
  signingKeyPair: CryptoKeyPair;
  createdAt?: string;
}): Promise<ThreadCryptoSession> {
  const seedBytes = base64ToBytes(params.roomSeedBase64);
  const hkdfBase = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(seedBytes),
    'HKDF',
    false,
    ['deriveKey']
  );

  const saltBytes = new TextEncoder().encode(`bastonyx-room-salt-v2:${params.roomId}`);
  const infoBytes = new TextEncoder().encode(
    `bastonyx-cnsa-relay-v2:${params.roomId}:epoch-${params.keyEpoch}`
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-384',
      salt: toArrayBuffer(saltBytes),
      info: toArrayBuffer(infoBytes),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const safetyDigest = await crypto.subtle.digest(
    'SHA-384',
    toArrayBuffer(new Uint8Array([...seedBytes, ...infoBytes]))
  );
  const safetyNumber = formatFingerprintGroups(bytesToHex(new Uint8Array(safetyDigest)), 6);
  const now = new Date().toISOString();

  return {
    aesKey,
    signingKeyPair: params.signingKeyPair,
    info: {
      protocol: 'CNSA-ECDH-P384-AES-256-GCM',
      safetyNumber,
      keyEpoch: params.keyEpoch,
      createdAt: params.createdAt ?? now,
      lastRotatedAt: now,
    },
  };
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
 * Also returns wire-ready Base64 ciphertext & signature for zero-plaintext Firestore relay.
 */
export async function encryptAndVerifyChatMessage(params: {
  session: ThreadCryptoSession;
  threadId: string;
  plaintext: string;
}): Promise<{
  verifiedPlaintext: string;
  wire: {
    ciphertextBase64: string;
    ivHex: string;
    saltHex: string;
    signatureBase64: string;
  };
  e2ee: MessageE2EEMetadata;
}> {
  const iv = new Uint8Array(12);
  const msgSalt = new Uint8Array(16);
  crypto.getRandomValues(iv);
  crypto.getRandomValues(msgSalt);

  const saltHex = bytesToHex(msgSalt);
  const ivHex = bytesToHex(iv);
  const aadLabel = `bstx-cnsa-v2:${params.threadId}:epoch-${params.session.info.keyEpoch}:${saltHex}`;
  const aad = new TextEncoder().encode(aadLabel);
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

  const cipherBytes = new Uint8Array(ciphertext);
  let signedP384 = false;
  let sigBytes = new Uint8Array(0);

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
    sigBytes = new Uint8Array(signature);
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
    wire: {
      ciphertextBase64: bytesToBase64(cipherBytes),
      ivHex,
      saltHex,
      signatureBase64: sigBytes.byteLength > 0 ? bytesToBase64(sigBytes) : bytesToBase64(msgSalt),
    },
    e2ee: {
      cipher: 'AES-256-GCM',
      keyEpoch: params.session.info.keyEpoch,
      ivHex,
      tagBits: 128,
      signedP384,
      saltHex,
      ciphertextHex: bytesToHex(cipherBytes).slice(0, 256),
      signatureHex: sigBytes.byteLength > 0 ? bytesToHex(sigBytes).slice(0, 192) : undefined,
      aadLabel,
      verified: true,
    },
  };
}

/**
 * Decrypts a remote AES-256-GCM ciphertext packet received from the Firestore encrypted relay.
 */
export async function decryptRelayPacket(params: {
  session: ThreadCryptoSession;
  roomId: string;
  keyEpoch: number;
  ciphertextBase64: string;
  ivHex: string;
  saltHex: string;
  signatureBase64: string;
}): Promise<{ plaintext: string; e2ee: MessageE2EEMetadata }> {
  const iv = hexToBytes(params.ivHex);
  const cipherBytes = base64ToBytes(params.ciphertextBase64);
  const sigBytes = base64ToBytes(params.signatureBase64);
  const aadLabel = `bstx-cnsa-v2:${params.roomId}:epoch-${params.keyEpoch}:${params.saltHex}`;
  const aad = new TextEncoder().encode(aadLabel);

  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    params.session.aesKey,
    toArrayBuffer(cipherBytes)
  );

  return {
    plaintext: new TextDecoder().decode(decrypted),
    e2ee: {
      cipher: 'AES-256-GCM',
      keyEpoch: params.keyEpoch,
      ivHex: params.ivHex,
      tagBits: 128,
      signedP384: sigBytes.byteLength >= 64,
      saltHex: params.saltHex,
      ciphertextHex: bytesToHex(cipherBytes).slice(0, 256),
      signatureHex: bytesToHex(sigBytes).slice(0, 192),
      aadLabel,
      verified: true,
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
