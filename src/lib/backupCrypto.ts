import JSZip from 'jszip';
import type {
  AttachmentFile,
  BackupHeaderInfo,
  BackupProtectionMode,
  BackupSelection,
  ChatMessage,
  Contact,
  ConversationThread,
} from '../types';
import { isValidHexColor, type AppThemeColors } from './themes';

export const BASTONYX_BACKUP_EXTENSION = '.bstx';
export const BASTONYX_BACKUP_MIME = 'application/x-bastonyx-encrypted-backup';

const MAGIC_BYTES = new Uint8Array([0x42, 0x53, 0x54, 0x58]); // "BSTX"
const FORMAT_VERSION = 1;
const HEADER_LENGTH = 48; // 4 magic + 1 ver + 1 mode + 1 flags + 1 reserved + 8 ts + 4 iter + 16 salt + 12 iv
const PBKDF2_ITERATIONS = 600_000;

const FLAG_CHATS = 0x01;
const FLAG_MEDIA = 0x02;
const FLAG_WORKSPACE = 0x04;

const MODE_TO_BYTE: Record<BackupProtectionMode, number> = {
  password: 0x01,
  passphrase: 0x02,
  key: 0x03,
};

const BYTE_TO_MODE: Record<number, BackupProtectionMode> = {
  0x01: 'password',
  0x02: 'passphrase',
  0x03: 'key',
};

// High-clarity, distinct diceware-style wordlist for cryptographically random passphrases
const PASSPHRASE_WORDS = [
  'amber', 'anchor', 'anvil', 'apricot', 'arch', 'atlas', 'autumn', 'badger',
  'bamboo', 'beacon', 'birch', 'bison', 'boulder', 'breeze', 'bridge', 'bronze',
  'canyon', 'caravan', 'cedar', 'cinder', 'citadel', 'clover', 'cobalt', 'comet',
  'compass', 'copper', 'coral', 'crater', 'crest', 'crimson', 'crystal', 'cypress',
  'dagger', 'delta', 'desert', 'dolphin', 'drift', 'dune', 'echo', 'ember',
  'emerald', 'falcon', 'fern', 'fjord', 'flint', 'forest', 'fossil', 'frost',
  'galley', 'garnet', 'geyser', 'glacier', 'granite', 'grove', 'harbor', 'hawk',
  'hazel', 'hearth', 'helium', 'horizon', 'indigo', 'island', 'ivory', 'jasper',
  'juniper', 'kestrel', 'lagoon', 'lantern', 'larch', 'laurel', 'lichen', 'linden',
  'lotus', 'lynx', 'magnet', 'maple', 'marble', 'meadow', 'mercury', 'meteor',
  'mica', 'mistral', 'monarch', 'monsoon', 'moss', 'nebula', 'nickel', 'north',
  'obsidian', 'ochre', 'olive', 'onyx', 'opal', 'orbit', 'orchard', 'osprey',
  'otter', 'palace', 'panther', 'pebble', 'pelican', 'pepper', 'pewter', 'phoenix',
  'pine', 'planet', 'plover', 'poplar', 'prairie', 'prism', 'pulsar', 'quartz',
  'quiver', 'raven', 'redwood', 'reef', 'ridge', 'river', 'robin', 'rowan',
  'saffron', 'salmon', 'sapphire', 'sequoia', 'shale', 'sierra', 'silver', 'slate',
  'solstice', 'sparrow', 'spruce', 'starling', 'summit', 'sundial', 'talon', 'tamarack',
  'tempest', 'thistle', 'timber', 'topaz', 'torrent', 'trident', 'tundra', 'umber',
  'valley', 'velvet', 'verbena', 'vertex', 'walnut', 'warden', 'willow', 'zephyr',
];

export interface BackupPayloadInput {
  threads: ConversationThread[];
  messages: ChatMessage[];
  attachments: AttachmentFile[];
  blobMap: Map<string, Blob>;
  selectedThreadId: string | null;
  contacts?: Contact[];
  themeColors?: AppThemeColors;
  themePresetId?: string | null;
}

export interface DecryptedBackupData {
  header: BackupHeaderInfo;
  threads: ConversationThread[];
  messages: ChatMessage[];
  attachments: AttachmentFile[];
  blobs: Array<{ id: string; blob: Blob }>;
  selectedThreadId: string | null;
  contacts?: Contact[];
  themeColors?: AppThemeColors;
  themePresetId?: string | null;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function isValidBackupFilename(filename: string): boolean {
  return filename.trim().toLowerCase().endsWith(BASTONYX_BACKUP_EXTENSION);
}

export function buildBackupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}`;
  return `bastonyx-vault-${stamp}${BASTONYX_BACKUP_EXTENSION}`;
}

export function generateRandomPassphrase(wordCount = 6): string {
  const buf = new Uint32Array(wordCount);
  crypto.getRandomValues(buf);
  const chosen: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    chosen.push(PASSPHRASE_WORDS[buf[i] % PASSPHRASE_WORDS.length]);
  }
  return chosen.join('-');
}

export function generateEncryptionKeyString(): string {
  const bytes = new Uint8Array(32); // 256 bits
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const groups = hex.match(/.{1,8}/g) || [hex];
  return `BSTX-${groups.join('-')}`;
}

export function parseEncryptionKeyBytes(formattedKey: string): Uint8Array | null {
  const cleaned = formattedKey.trim().toUpperCase().replace(/^BSTX-?/, '').replace(/[^0-9A-F]/g, '');
  if (cleaned.length !== 64) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const byte = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) return null;
    out[i] = byte;
  }
  return out;
}

export function evaluatePasswordStrength(secret: string, mode: BackupProtectionMode): {
  valid: boolean;
  label: string;
  tone: 'weak' | 'fair' | 'strong';
  message: string;
} {
  if (mode === 'key') {
    const parsed = parseEncryptionKeyBytes(secret);
    if (!parsed) {
      return {
        valid: false,
        label: 'Invalid key',
        tone: 'weak',
        message: 'Key must be a valid 256-bit Bastonyx encryption key (64 hex characters).',
      };
    }
    return {
      valid: true,
      label: '256-bit key',
      tone: 'strong',
      message: 'Cryptographically random 256-bit AES key ready.',
    };
  }

  if (mode === 'passphrase') {
    const tokens = secret
      .trim()
      .split(/[\s\-_]+/)
      .filter(Boolean);
    if (secret.trim().length < 16 || tokens.length < 4) {
      return {
        valid: false,
        label: 'Too short',
        tone: 'weak',
        message: 'Use at least 4 words and 16+ characters for a passphrase.',
      };
    }
    if (tokens.length >= 6 && secret.trim().length >= 28) {
      return {
        valid: true,
        label: 'Strong passphrase',
        tone: 'strong',
        message: 'High-entropy passphrase protected with 600,000 PBKDF2-SHA256 rounds.',
      };
    }
    return {
      valid: true,
      label: 'Acceptable',
      tone: 'fair',
      message: 'Valid passphrase. Adding more words increases resistance against brute force.',
    };
  }

  // Password mode
  if (secret.length < 8) {
    return {
      valid: false,
      label: 'Too short',
      tone: 'weak',
      message: 'Password must be at least 8 characters.',
    };
  }
  let variety = 0;
  if (/[a-z]/.test(secret)) variety += 1;
  if (/[A-Z]/.test(secret)) variety += 1;
  if (/[0-9]/.test(secret)) variety += 1;
  if (/[^a-zA-Z0-9]/.test(secret)) variety += 1;

  if (secret.length >= 14 && variety >= 3) {
    return {
      valid: true,
      label: 'Strong password',
      tone: 'strong',
      message: 'Protected with AES-256-GCM and 600,000 PBKDF2-SHA256 rounds.',
    };
  }
  return {
    valid: true,
    label: 'Fair password',
    tone: 'fair',
    message: 'Usable password. Consider 14+ characters mixing letters, numbers, and symbols.',
  };
}

async function deriveAesGcmKey(params: {
  mode: BackupProtectionMode;
  credential: string;
  salt: Uint8Array;
  iterations: number;
  usage: 'encrypt' | 'decrypt';
}): Promise<CryptoKey> {
  if (params.mode === 'key') {
    const keyBytes = parseEncryptionKeyBytes(params.credential);
    if (!keyBytes) {
      throw new Error('Invalid 256-bit Bastonyx encryption key format.');
    }
    const baseKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(keyBytes),
      'HKDF',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: toArrayBuffer(params.salt),
        info: toArrayBuffer(new TextEncoder().encode('bastonyx-bstx-v1-aes256gcm')),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      [params.usage]
    );
  }

  const normalizedSecret =
    params.mode === 'passphrase' ? params.credential.trim() : params.credential;
  if (!normalizedSecret) {
    throw new Error('A credential is required.');
  }

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(normalizedSecret)),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(params.salt),
      iterations: Math.max(100_000, params.iterations),
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [params.usage]
  );
}

export async function createEncryptedBackupFile(params: {
  data: BackupPayloadInput;
  selection: BackupSelection;
  mode: BackupProtectionMode;
  credential: string;
}): Promise<{ blob: Blob; filename: string; byteLength: number; createdAt: string }> {
  if (
    !params.selection.includeChats &&
    !params.selection.includeMedia &&
    !params.selection.includeWorkspace
  ) {
    throw new Error('Select at least one category to include in the encrypted backup.');
  }

  // 1. Pack selected data into an internal binary container (never written unencrypted)
  const innerZip = new JSZip();
  const createdMs = Date.now();
  const createdAt = new Date(createdMs).toISOString();

  const includedThreads = params.selection.includeChats ? params.data.threads : [];
  const includedMessages = params.selection.includeChats ? params.data.messages : [];
  const includedAttachments = params.selection.includeMedia ? params.data.attachments : [];

  const manifest = {
    schema: 'bastonyx-encrypted-vault-1',
    createdAt,
    selection: params.selection,
    selectedThreadId: params.selection.includeWorkspace ? params.data.selectedThreadId : null,
    themeColors: params.selection.includeWorkspace ? params.data.themeColors ?? null : null,
    themePresetId: params.selection.includeWorkspace ? params.data.themePresetId ?? null : null,
    contacts: params.selection.includeChats || params.selection.includeWorkspace
      ? params.data.contacts ?? []
      : [],
    threads: includedThreads,
    messages: includedMessages,
    attachments: includedAttachments,
  };

  innerZip.file('manifest.json', JSON.stringify(manifest));

  if (params.selection.includeMedia) {
    const mediaFolder = innerZip.folder('blobs');
    for (const att of includedAttachments) {
      const blob = params.data.blobMap.get(att.id);
      if (blob) {
        mediaFolder?.file(att.id, await blob.arrayBuffer());
      }
    }
  }

  const plaintextBytes = await innerZip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  // 2. Construct authenticated 48-byte BSTX binary header
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const iterations = params.mode === 'key' ? 0 : PBKDF2_ITERATIONS;
  let flags = 0;
  if (params.selection.includeChats) flags |= FLAG_CHATS;
  if (params.selection.includeMedia) flags |= FLAG_MEDIA;
  if (params.selection.includeWorkspace) flags |= FLAG_WORKSPACE;

  const header = new Uint8Array(HEADER_LENGTH);
  const view = new DataView(header.buffer);
  header.set(MAGIC_BYTES, 0);
  view.setUint8(4, FORMAT_VERSION);
  view.setUint8(5, MODE_TO_BYTE[params.mode]);
  view.setUint8(6, flags);
  view.setUint8(7, 0x00);
  view.setBigUint64(8, BigInt(createdMs), false);
  view.setUint32(16, iterations, false);
  header.set(salt, 20);
  header.set(iv, 36);

  // 3. Derive AES-256-GCM key and encrypt with header bound as AAD
  const cryptoKey = await deriveAesGcmKey({
    mode: params.mode,
    credential: params.credential,
    salt,
    iterations,
    usage: 'encrypt',
  });

  const encryptedBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(header),
      tagLength: 128,
    },
    cryptoKey,
    toArrayBuffer(plaintextBytes)
  );

  // 4. Assemble opaque .bstx binary container
  const ciphertext = new Uint8Array(encryptedBuf);
  const combined = new Uint8Array(HEADER_LENGTH + ciphertext.byteLength);
  combined.set(header, 0);
  combined.set(ciphertext, HEADER_LENGTH);

  const filename = buildBackupFilename(new Date(createdMs));
  const blob = new Blob([combined], { type: BASTONYX_BACKUP_MIME });
  return { blob, filename, byteLength: combined.byteLength, createdAt };
}

export function inspectEncryptedBackupBytes(
  buffer: ArrayBuffer,
  filename: string
): BackupHeaderInfo {
  if (!isValidBackupFilename(filename)) {
    throw new Error(
      `Unsupported file extension. Only Bastonyx encrypted backup files (${BASTONYX_BACKUP_EXTENSION}) can be opened here.`
    );
  }

  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength <= HEADER_LENGTH + 16) {
    throw new Error('This file is too small or corrupted to be a valid Bastonyx (.bstx) backup.');
  }

  for (let i = 0; i < MAGIC_BYTES.length; i++) {
    if (bytes[i] !== MAGIC_BYTES[i]) {
      throw new Error(
        'Invalid Bastonyx backup signature. This file cannot be opened as a Bastonyx encrypted backup.'
      );
    }
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(4);
  if (version !== FORMAT_VERSION) {
    throw new Error(`Unsupported Bastonyx backup format version (${version}).`);
  }

  const modeByte = view.getUint8(5);
  const mode = BYTE_TO_MODE[modeByte];
  if (!mode) {
    throw new Error('Unrecognized encryption mode in backup header.');
  }

  const flags = view.getUint8(6);
  const createdMs = Number(view.getBigUint64(8, false));
  const iterations = view.getUint32(16, false);
  const salt = bytes.slice(20, 36);
  const iv = bytes.slice(36, 48);
  const headerBytes = bytes.slice(0, HEADER_LENGTH);
  const ciphertextBytes = bytes.slice(HEADER_LENGTH);

  return {
    version,
    mode,
    includeChats: Boolean(flags & FLAG_CHATS),
    includeMedia: Boolean(flags & FLAG_MEDIA),
    includeWorkspace: Boolean(flags & FLAG_WORKSPACE),
    createdAt: Number.isFinite(createdMs) ? new Date(createdMs).toISOString() : '',
    iterations,
    salt,
    iv,
    headerBytes,
    ciphertextBytes,
  };
}

export async function decryptEncryptedBackup(
  header: BackupHeaderInfo,
  credential: string
): Promise<DecryptedBackupData> {
  const cryptoKey = await deriveAesGcmKey({
    mode: header.mode,
    credential,
    salt: header.salt,
    iterations: header.iterations,
    usage: 'decrypt',
  });

  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(header.iv),
        additionalData: toArrayBuffer(header.headerBytes),
        tagLength: 128,
      },
      cryptoKey,
      toArrayBuffer(header.ciphertextBytes)
    );
  } catch {
    throw new Error(
      'Decryption failed. The password, passphrase, or encryption key is incorrect, or the backup file was altered. Credentials on sealed backups cannot be changed or recovered.'
    );
  }

  const zip = await JSZip.loadAsync(decryptedBuf);
  const manifestEntry = zip.file('manifest.json');
  if (!manifestEntry) {
    throw new Error('Decrypted backup container is missing its internal manifest.');
  }

  const rawManifest = JSON.parse(await manifestEntry.async('string')) as Record<string, unknown>;
  if (rawManifest.schema !== 'bastonyx-encrypted-vault-1') {
    throw new Error('Unrecognized Bastonyx vault payload schema.');
  }

  const asObj = (v: unknown): Record<string, unknown> | null =>
    typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

  const threads: ConversationThread[] = (
    Array.isArray(rawManifest.threads) ? rawManifest.threads : []
  )
    .map(asObj)
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t.id === 'string'))
    .map((t) => {
      const ch = String(t.channelType || 'direct');
      const rawEnc = asObj(t.encryption);
      const rawInvites = Array.isArray(t.pendingInvites)
        ? t.pendingInvites
            .map(asObj)
            .filter((i): i is Record<string, unknown> => Boolean(i && typeof i.code === 'string'))
            .map((i) => ({
              id: String(i.id || crypto.randomUUID()).slice(0, 64),
              code: String(i.code).slice(0, 80),
              recipientLabel: String(i.recipientLabel || 'Invited Contact').slice(0, 120),
              targetChannelType: (i.targetChannelType === 'group' ? 'group' : 'direct') as
                | 'direct'
                | 'group',
              createdAt: String(i.createdAt || header.createdAt || new Date().toISOString()),
              status: (i.status === 'accepted' ? 'accepted' : 'pending') as 'pending' | 'accepted',
            }))
        : undefined;

      return {
        id: String(t.id).slice(0, 128),
        title: String(t.title || 'Restored Conversation').slice(0, 200),
        channelType: ch === 'group' || ch === 'channel' ? ch : 'direct',
        participants: Array.isArray(t.participants)
          ? t.participants.map((p) => String(p).slice(0, 120)).slice(0, 100)
          : ['You'],
        participantContactIds: Array.isArray(t.participantContactIds)
          ? t.participantContactIds.map((c) => String(c).slice(0, 64)).slice(0, 100)
          : undefined,
        pendingInvites: rawInvites,
        encryption:
          rawEnc && typeof rawEnc.safetyNumber === 'string'
            ? {
                protocol: 'ECDH-P256-AES-256-GCM',
                safetyNumber: String(rawEnc.safetyNumber).slice(0, 120),
                keyEpoch: Math.max(1, Number(rawEnc.keyEpoch) || 1),
                createdAt: String(rawEnc.createdAt || header.createdAt || new Date().toISOString()),
                lastRotatedAt: String(
                  rawEnc.lastRotatedAt || header.createdAt || new Date().toISOString()
                ),
              }
            : undefined,
        messageCount: Math.max(0, Number(t.messageCount) || 0),
        lastMessageAt: String(t.lastMessageAt || header.createdAt || new Date().toISOString()),
      };
    });

  const messages: ChatMessage[] = (
    Array.isArray(rawManifest.messages) ? rawManifest.messages : []
  )
    .map(asObj)
    .filter(
      (m): m is Record<string, unknown> =>
        Boolean(m && typeof m.id === 'string' && typeof m.threadId === 'string')
    )
    .map((m) => {
      const rawE2ee = asObj(m.e2ee);
      return {
        id: String(m.id).slice(0, 128),
        threadId: String(m.threadId).slice(0, 128),
        senderName: String(m.senderName || 'Member').slice(0, 120),
        senderHandle: String(m.senderHandle || '@member').slice(0, 120),
        timestamp: String(m.timestamp || header.createdAt || new Date().toISOString()),
        body: String(m.body || '').slice(0, 20000),
        attachmentIds: Array.isArray(m.attachmentIds)
          ? m.attachmentIds.map((a) => String(a).slice(0, 128))
          : [],
        isSystem: Boolean(m.isSystem) || undefined,
        e2ee:
          rawE2ee && typeof rawE2ee.ivHex === 'string'
            ? {
                cipher: 'AES-256-GCM',
                keyEpoch: Math.max(1, Number(rawE2ee.keyEpoch) || 1),
                ivHex: String(rawE2ee.ivHex).slice(0, 64),
                tagBits: 128,
              }
            : undefined,
      };
    });

  const restoredContacts: Contact[] = (
    Array.isArray(rawManifest.contacts) ? rawManifest.contacts : []
  )
    .map(asObj)
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c.id === 'string'))
    .map((c) => ({
      id: String(c.id).slice(0, 64),
      name: String(c.name || 'Contact').slice(0, 120),
      handle: String(c.handle || '@contact').slice(0, 80),
      email: typeof c.email === 'string' ? c.email.slice(0, 160) : undefined,
      publicKeyFingerprint: String(c.publicKeyFingerprint || '').slice(0, 120),
      verified: Boolean(c.verified),
      addedAt: String(c.addedAt || header.createdAt || new Date().toISOString()),
    }));

  const rawAttachments = (
    Array.isArray(rawManifest.attachments) ? rawManifest.attachments : []
  )
    .map(asObj)
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a.id === 'string'));

  const blobs: Array<{ id: string; blob: Blob }> = [];
  const attachments: AttachmentFile[] = [];

  for (const a of rawAttachments) {
    const id = String(a.id).slice(0, 128);
    const cat = String(a.category || 'other');
    const validCat =
      cat === 'image' || cat === 'document' || cat === 'audio' || cat === 'archive'
        ? cat
        : 'other';
    const mimeType = String(a.mimeType || 'application/octet-stream').slice(0, 120);
    const baseAtt: AttachmentFile = {
      id,
      threadId: String(a.threadId || 'restored').slice(0, 128),
      threadTitle: String(a.threadTitle || 'Restored Chat').slice(0, 200),
      name: String(a.name || `file-${id.slice(0, 8)}`).slice(0, 240),
      mimeType,
      category: validCat,
      sizeBytes: Math.max(0, Number(a.sizeBytes) || 0),
      createdAt: String(a.createdAt || header.createdAt || new Date().toISOString()),
      hasMemoryBlob: false,
    };

    const blobEntry = zip.file(`blobs/${id}`);
    if (blobEntry) {
      const ab = await blobEntry.async('arraybuffer');
      const blob = new Blob([ab], { type: mimeType });
      blobs.push({ id, blob });
      attachments.push({ ...baseAtt, sizeBytes: blob.size, hasMemoryBlob: true });
    } else {
      attachments.push(baseAtt);
    }
  }

  const rawTheme = asObj(rawManifest.themeColors);
  let restoredTheme: AppThemeColors | undefined;
  if (
    rawTheme &&
    typeof rawTheme.bg === 'string' &&
    typeof rawTheme.surface === 'string' &&
    typeof rawTheme.surfaceSubtle === 'string' &&
    typeof rawTheme.border === 'string' &&
    typeof rawTheme.text === 'string' &&
    typeof rawTheme.textMuted === 'string' &&
    typeof rawTheme.accent === 'string' &&
    typeof rawTheme.buttonBg === 'string' &&
    isValidHexColor(rawTheme.bg) &&
    isValidHexColor(rawTheme.surface) &&
    isValidHexColor(rawTheme.surfaceSubtle) &&
    isValidHexColor(rawTheme.border) &&
    isValidHexColor(rawTheme.text) &&
    isValidHexColor(rawTheme.textMuted) &&
    isValidHexColor(rawTheme.accent) &&
    isValidHexColor(rawTheme.buttonBg)
  ) {
    restoredTheme = {
      bg: rawTheme.bg.trim().toLowerCase(),
      surface: rawTheme.surface.trim().toLowerCase(),
      surfaceSubtle: rawTheme.surfaceSubtle.trim().toLowerCase(),
      border: rawTheme.border.trim().toLowerCase(),
      text: rawTheme.text.trim().toLowerCase(),
      textMuted: rawTheme.textMuted.trim().toLowerCase(),
      accent: rawTheme.accent.trim().toLowerCase(),
      buttonBg: rawTheme.buttonBg.trim().toLowerCase(),
    };
  }

  return {
    header,
    threads,
    messages,
    attachments,
    blobs,
    selectedThreadId:
      typeof rawManifest.selectedThreadId === 'string'
        ? rawManifest.selectedThreadId.slice(0, 128)
        : null,
    contacts: restoredContacts.length > 0 ? restoredContacts : undefined,
    themeColors: restoredTheme,
    themePresetId:
      typeof rawManifest.themePresetId === 'string'
        ? rawManifest.themePresetId.slice(0, 64)
        : null,
  };
}
