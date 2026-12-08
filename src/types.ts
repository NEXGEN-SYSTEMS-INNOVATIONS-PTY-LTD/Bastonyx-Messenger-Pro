export type ChannelType = 'direct' | 'group' | 'channel';

export type AttachmentCategory = 'image' | 'document' | 'audio' | 'archive' | 'other';

export interface Contact {
  id: string;
  name: string;
  handle: string;
  email?: string;
  phone?: string;
  publicKeyFingerprint: string;
  verified: boolean;
  addedAt: string;
}

export interface ChatInvite {
  id: string;
  code: string;
  recipientLabel: string;
  targetChannelType: 'direct' | 'group';
  createdAt: string;
  status: 'pending' | 'accepted';
}

export interface ThreadEncryptionInfo {
  protocol: 'CNSA-ECDH-P384-AES-256-GCM' | 'ECDH-P256-AES-256-GCM';
  safetyNumber: string;
  keyEpoch: number;
  createdAt: string;
  lastRotatedAt: string;
}

export interface ConversationThread {
  id: string;
  title: string;
  channelType: ChannelType;
  participants: string[];
  participantContactIds?: string[];
  pendingInvites?: ChatInvite[];
  encryption?: ThreadEncryptionInfo;
  messageCount: number;
  lastMessageAt: string;
  isCloudRoom?: boolean;
  inviteCode?: string;
  roomSeedBase64?: string;
}

export interface MessageE2EEMetadata {
  cipher: 'AES-256-GCM';
  keyEpoch: number;
  ivHex: string;
  tagBits: 128;
  signedP384?: boolean;
  saltHex?: string;
  ciphertextHex?: string;
  signatureHex?: string;
  aadLabel?: string;
  verified?: boolean;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  senderName: string;
  senderHandle: string;
  senderUid?: string;
  timestamp: string;
  body: string;
  attachmentIds: string[];
  isSystem?: boolean;
  expiresAt?: number;
  replyToId?: string;
  replyPreview?: string;
  isCloudSynced?: boolean;
  e2ee?: MessageE2EEMetadata;
}

export interface AttachmentFile {
  id: string;
  threadId: string;
  threadTitle: string;
  name: string;
  mimeType: string;
  category: AttachmentCategory;
  sizeBytes: number;
  createdAt: string;
  hasMemoryBlob: boolean;
}

export type BackupProtectionMode = 'password' | 'passphrase' | 'key';

export interface BackupSelection {
  includeChats: boolean;
  includeMedia: boolean;
  includeWorkspace: boolean;
}

export interface BackupHeaderInfo {
  version: number;
  mode: BackupProtectionMode;
  includeChats: boolean;
  includeMedia: boolean;
  includeWorkspace: boolean;
  createdAt: string;
  iterations: number;
  salt: Uint8Array;
  iv: Uint8Array;
  headerBytes: Uint8Array;
  ciphertextBytes: Uint8Array;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  size?: string;
  modifiedTime?: string;
  appProperties?: Record<string, string>;
}

export interface ToastNotification {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  detail?: string;
}

export type ActiveView = 'transcripts' | 'contacts' | 'files' | 'import' | 'backup' | 'themes';
