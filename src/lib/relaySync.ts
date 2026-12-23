import { deleteUser } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { reauthenticateGoogleWorkspace } from './driveBackupAuth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  createEncryptedChatInvite,
  decryptRelayPacket,
  decryptRoomSeedWithInviteSecret,
  deriveCloudRoomSession,
  encryptAndVerifyChatMessage,
  encryptRoomSeedWithInviteSecret,
  generateInviteSecret,
  generateRoomSeedBase64,
  unwrapRoomSeedForMember,
  wrapRoomSeedForMember,
  type RelayIdentityBundle,
  type ThreadCryptoSession,
} from './e2ee';
import type { ChannelType, ChatMessage, ConversationThread } from '../types';

export interface CloudRoomRef {
  roomId: string;
  title: string;
  channelType: ChannelType;
  inviteCode: string;
  role: 'owner' | 'member';
}

export interface CloudCallSignal {
  id: string;
  roomId: string;
  callId: string;
  senderUid: string;
  senderName: string;
  signalType: 'offer' | 'answer' | 'ice' | 'hangup';
  mode: 'voice' | 'video';
  payload: string;
  createdAtMs: number;
}

export interface AccountDeletionReport {
  deletedRoomRefs: number;
  leftRooms: number;
  deletedOwnedRooms: number;
  deletedProfile: boolean;
  deletedAuthAccount: boolean;
}

const CALL_SIGNAL_TTL_MS = 10 * 60 * 1000; // 10 minutes server-side TTL

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function tsToIso(val: unknown): string {
  if (val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

/**
 * Splits a zero-knowledge shareable invite token formatted as "<LOOKUP_CODE>.<INVITE_SECRET>"
 * where only LOOKUP_CODE is ever queried in Firestore and INVITE_SECRET stays strictly client-side.
 */
export function parseZeroKnowledgeInviteToken(rawInput: string): {
  lookupCode: string;
  inviteSecret: string | null;
} {
  const trimmed = rawInput.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx === -1) {
    return {
      lookupCode: sanitizeId(trimmed.toUpperCase()),
      inviteSecret: null,
    };
  }
  return {
    lookupCode: sanitizeId(trimmed.slice(0, dotIdx).toUpperCase()),
    inviteSecret: trimmed.slice(dotIdx + 1).replace(/[^a-zA-Z0-9_-]/g, ''),
  };
}

export async function publishPublicKeyProfile(params: {
  uid: string;
  displayName: string;
  handle: string;
  publicKeySpkiBase64: string;
  signingKeySpkiBase64: string;
  fingerprint: string;
}): Promise<void> {
  const uid = sanitizeId(params.uid);
  const path = `profiles/${uid}`;
  try {
    await setDoc(doc(db, 'profiles', uid), {
      uid,
      displayName: params.displayName.trim().slice(0, 80) || 'Bastonyx User',
      handle: params.handle.trim().slice(0, 48) || '@user',
      publicKeySpkiBase64: params.publicKeySpkiBase64.slice(0, 512),
      signingKeySpkiBase64: params.signingKeySpkiBase64.slice(0, 512),
      fingerprint: params.fingerprint.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createCloudRelayRoom(params: {
  title: string;
  channelType: ChannelType;
  displayName: string;
  handle: string;
  identity: RelayIdentityBundle;
}): Promise<{
  thread: ConversationThread;
  session: ThreadCryptoSession;
  inviteCode: string;
  shareableInviteToken: string;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to create a cloud-synced encrypted room.');

  const roomId = sanitizeId(`room_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`);
  const invite = createEncryptedChatInvite({
    recipientLabel: params.title,
    targetChannelType: params.channelType === 'group' ? 'group' : 'direct',
  });
  const inviteCode = sanitizeId(invite.code);
  const inviteSecret = generateInviteSecret();
  const shareableInviteToken = `${inviteCode}.${inviteSecret}`;
  const roomSeedBase64 = generateRoomSeedBase64();
  const cleanTitle = params.title.trim().slice(0, 120) || 'Encrypted Cloud Room';

  // Zero-knowledge key wrapping: wrap room seed for owner via ECDH P-384, and encrypt invite copy with client-only secret
  const [ownerWrappedRoomKey, encryptedRoomSeed] = await Promise.all([
    wrapRoomSeedForMember({
      roomSeedBase64,
      recipientPublicKeySpkiBase64: params.identity.publicKeySpkiBase64,
      roomId,
      keyEpoch: 1,
    }),
    encryptRoomSeedWithInviteSecret({
      roomSeedBase64,
      inviteSecret,
      inviteCode,
      roomId,
    }),
  ]);

  const batch = writeBatch(db);
  const roomRef = doc(db, 'relayRooms', roomId);
  const memberRef = doc(db, 'relayRooms', roomId, 'members', user.uid);
  const inviteRef = doc(db, 'roomInvites', inviteCode);
  const userRoomRef = doc(db, 'users', user.uid, 'roomRefs', roomId);

  // NOTE: Raw roomSeedBase64 is NEVER stored in Firestore
  batch.set(roomRef, {
    id: roomId,
    title: cleanTitle,
    channelType: params.channelType,
    ownerUid: user.uid,
    inviteCode,
    keyEpoch: 1,
    keyExchangeMode: 'ecdh-p384-wrapped',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    uid: user.uid,
    displayName: params.displayName.trim().slice(0, 80) || 'You',
    handle: params.handle.trim().slice(0, 48) || '@you',
    fingerprint: params.identity.fingerprint.slice(0, 120),
    publicKeySpkiBase64: params.identity.publicKeySpkiBase64.slice(0, 512),
    wrappedRoomKey: ownerWrappedRoomKey.slice(0, 2048),
    wrappedKeyEpoch: 1,
    role: 'owner',
    inviteCode,
    joinedAt: serverTimestamp(),
  });

  batch.set(inviteRef, {
    code: inviteCode,
    roomId,
    roomTitle: cleanTitle,
    channelType: params.channelType,
    creatorUid: user.uid,
    encryptedRoomSeed: encryptedRoomSeed.slice(0, 2048),
    status: 'active',
    createdAt: serverTimestamp(),
  });

  batch.set(userRoomRef, {
    roomId,
    title: cleanTitle,
    channelType: params.channelType,
    inviteCode,
    role: 'owner',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `relayRooms/${roomId}`);
  }

  const session = await deriveCloudRoomSession({
    roomId,
    roomSeedBase64,
    keyEpoch: 1,
    signingKeyPair: params.identity.signingKeyPair,
  });

  const nowIso = new Date().toISOString();
  const thread: ConversationThread = {
    id: roomId,
    title: cleanTitle,
    channelType: params.channelType,
    participants: [params.displayName || 'You'],
    encryption: session.info,
    messageCount: 0,
    lastMessageAt: nowIso,
    isCloudRoom: true,
    inviteCode: shareableInviteToken,
    roomSeedBase64,
  };

  return { thread, session, inviteCode, shareableInviteToken };
}

export async function joinCloudRoomByInviteCode(params: {
  inviteCode: string;
  displayName: string;
  handle: string;
  identity: RelayIdentityBundle;
}): Promise<{ thread: ConversationThread; session: ThreadCryptoSession }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to redeem a cloud invite code.');

  const { lookupCode, inviteSecret } = parseZeroKnowledgeInviteToken(params.inviteCode);
  if (!lookupCode) throw new Error('Enter a valid BSTX zero-knowledge invite token.');

  const invitePath = `roomInvites/${lookupCode}`;
  let inviteSnap;
  try {
    inviteSnap = await getDoc(doc(db, 'roomInvites', lookupCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, invitePath);
  }

  if (!inviteSnap.exists()) {
    throw new Error(`No active cloud room found for invite code "${lookupCode}".`);
  }

  const inviteData = inviteSnap.data() as {
    roomId: string;
    roomTitle: string;
    channelType: ChannelType;
    encryptedRoomSeed?: string;
    status: 'active' | 'revoked';
  };

  if (inviteData.status !== 'active') {
    throw new Error('This invite code has been revoked by the room owner.');
  }

  const roomId = sanitizeId(inviteData.roomId);

  // Decrypt room seed locally if zero-knowledge encryptedRoomSeed is present
  let roomSeedBase64: string | null = null;
  if (inviteData.encryptedRoomSeed) {
    if (!inviteSecret) {
      throw new Error(
        'This zero-knowledge room requires the full invite token including its ".<secret>" suffix.'
      );
    }
    roomSeedBase64 = await decryptRoomSeedWithInviteSecret({
      encryptedRoomSeed: inviteData.encryptedRoomSeed,
      inviteSecret,
      inviteCode: lookupCode,
      roomId,
    });
  }

  const existingMember = await getDoc(doc(db, 'relayRooms', roomId, 'members', user.uid)).catch(
    () => null
  );

  // Peek room metadata after ensuring membership
  if (!existingMember || !existingMember.exists()) {
    if (!roomSeedBase64) {
      throw new Error('Room invite does not contain an encrypted key envelope.');
    }
    const memberWrappedKey = await wrapRoomSeedForMember({
      roomSeedBase64,
      recipientPublicKeySpkiBase64: params.identity.publicKeySpkiBase64,
      roomId,
      keyEpoch: 1,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'relayRooms', roomId, 'members', user.uid), {
      uid: user.uid,
      displayName: params.displayName.trim().slice(0, 80) || 'Member',
      handle: params.handle.trim().slice(0, 48) || '@member',
      fingerprint: params.identity.fingerprint.slice(0, 120),
      publicKeySpkiBase64: params.identity.publicKeySpkiBase64.slice(0, 512),
      wrappedRoomKey: memberWrappedKey.slice(0, 2048),
      wrappedKeyEpoch: 1,
      role: 'member',
      inviteCode: lookupCode,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'roomRefs', roomId), {
      roomId,
      title: inviteData.roomTitle.slice(0, 120),
      channelType: inviteData.channelType,
      inviteCode: lookupCode,
      role: 'member',
      joinedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `relayRooms/${roomId}/members/${user.uid}`);
    }
  }

  const roomPath = `relayRooms/${roomId}`;
  let roomSnap;
  try {
    roomSnap = await getDoc(doc(db, 'relayRooms', roomId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, roomPath);
  }

  if (!roomSnap.exists()) {
    throw new Error('Relay room no longer exists.');
  }

  const room = roomSnap.data() as {
    title: string;
    channelType: ChannelType;
    keyEpoch: number;
    roomSeedBase64?: string;
    inviteCode: string;
    createdAt?: Timestamp;
  };

  const resolvedSeed = roomSeedBase64 ?? room.roomSeedBase64;
  if (!resolvedSeed) {
    throw new Error('Could not resolve room decryption key.');
  }

  // If member already existed (e.g. re-joining on a new session), refresh their ECDH public key & wrappedRoomKey
  if (existingMember?.exists()) {
    const refreshedWrap = await wrapRoomSeedForMember({
      roomSeedBase64: resolvedSeed,
      recipientPublicKeySpkiBase64: params.identity.publicKeySpkiBase64,
      roomId,
      keyEpoch: room.keyEpoch,
    });
    await updateDoc(doc(db, 'relayRooms', roomId, 'members', user.uid), {
      publicKeySpkiBase64: params.identity.publicKeySpkiBase64.slice(0, 512),
      fingerprint: params.identity.fingerprint.slice(0, 120),
      wrappedRoomKey: refreshedWrap.slice(0, 2048),
      wrappedKeyEpoch: room.keyEpoch,
    }).catch(() => {
      // Non-fatal if member doc predated zero-knowledge schema
    });
  }

  const session = await deriveCloudRoomSession({
    roomId,
    roomSeedBase64: resolvedSeed,
    keyEpoch: room.keyEpoch,
    signingKeyPair: params.identity.signingKeyPair,
    createdAt: tsToIso(room.createdAt),
  });

  return {
    thread: {
      id: roomId,
      title: room.title,
      channelType: room.channelType,
      participants: [params.displayName || 'You'],
      encryption: session.info,
      messageCount: 0,
      lastMessageAt: new Date().toISOString(),
      isCloudRoom: true,
      inviteCode: inviteSecret ? `${lookupCode}.${inviteSecret}` : room.inviteCode,
      roomSeedBase64: resolvedSeed,
    },
    session,
  };
}

export function subscribeUserCloudRooms(params: {
  uid: string;
  identity: RelayIdentityBundle;
  onRoomsLoaded: (rooms: Array<{ thread: ConversationThread; session: ThreadCryptoSession }>) => void;
}): Unsubscribe {
  const path = `users/${params.uid}/roomRefs`;
  const q = query(collection(db, 'users', params.uid, 'roomRefs'), limit(30));

  return onSnapshot(
    q,
    async (snap) => {
      const results: Array<{ thread: ConversationThread; session: ThreadCryptoSession }> = [];
      for (const refDoc of snap.docs) {
        const refData = refDoc.data() as CloudRoomRef;
        try {
          const [roomSnap, memberSnap] = await Promise.all([
            getDoc(doc(db, 'relayRooms', refData.roomId)),
            getDoc(doc(db, 'relayRooms', refData.roomId, 'members', params.uid)),
          ]);
          if (!roomSnap.exists() || !memberSnap.exists()) continue;

          const room = roomSnap.data() as {
            title: string;
            channelType: ChannelType;
            keyEpoch: number;
            roomSeedBase64?: string;
            inviteCode: string;
            createdAt?: Timestamp;
            updatedAt?: Timestamp;
          };
          const member = memberSnap.data() as {
            wrappedRoomKey?: string;
            wrappedKeyEpoch?: number;
          };

          let roomSeedBase64: string | null = null;
          if (member.wrappedRoomKey) {
            try {
              roomSeedBase64 = await unwrapRoomSeedForMember({
                wrappedRoomKey: member.wrappedRoomKey,
                recipientPrivateKey: params.identity.ecdhKeyPair.privateKey,
                roomId: refData.roomId,
                keyEpoch: member.wrappedKeyEpoch ?? room.keyEpoch,
              });
            } catch {
              // Wrapped for a previous ephemeral RAM session; skip until user re-redeems invite token
              roomSeedBase64 = null;
            }
          }

          if (!roomSeedBase64 && room.roomSeedBase64) {
            // Backward compatibility for legacy rooms created before per-member ECDH wrapping
            roomSeedBase64 = room.roomSeedBase64;
          }

          if (!roomSeedBase64) continue;

          const session = await deriveCloudRoomSession({
            roomId: refData.roomId,
            roomSeedBase64,
            keyEpoch: room.keyEpoch,
            signingKeyPair: params.identity.signingKeyPair,
            createdAt: tsToIso(room.createdAt),
          });
          results.push({
            thread: {
              id: refData.roomId,
              title: room.title,
              channelType: room.channelType,
              participants: ['Cloud Relay Members'],
              encryption: session.info,
              messageCount: 0,
              lastMessageAt: tsToIso(room.updatedAt ?? room.createdAt),
              isCloudRoom: true,
              inviteCode: room.inviteCode,
              roomSeedBase64,
            },
            session,
          });
        } catch {
          // Skip room if access was revoked
        }
      }
      params.onRoomsLoaded(results);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeRoomPackets(params: {
  roomId: string;
  session: ThreadCryptoSession;
  onMessages: (messages: ChatMessage[]) => void;
}): Unsubscribe {
  const path = `relayRooms/${params.roomId}/packets`;
  const q = query(
    collection(db, 'relayRooms', params.roomId, 'packets'),
    orderBy('createdAt', 'asc'),
    limit(100)
  );

  return onSnapshot(
    q,
    async (snap) => {
      const now = Date.now();
      const decryptedList: ChatMessage[] = [];
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as {
          id: string;
          roomId: string;
          senderUid: string;
          senderName: string;
          senderHandle: string;
          ciphertextBase64: string;
          ivHex: string;
          saltHex: string;
          signatureBase64: string;
          keyEpoch: number;
          replyToId?: string;
          expiresAtMs: number;
          createdAt?: Timestamp;
        };
        if (d.expiresAtMs <= now) continue;

        try {
          const dec = await decryptRelayPacket({
            session: params.session,
            roomId: d.roomId,
            keyEpoch: d.keyEpoch,
            ciphertextBase64: d.ciphertextBase64,
            ivHex: d.ivHex,
            saltHex: d.saltHex,
            signatureBase64: d.signatureBase64,
          });
          decryptedList.push({
            id: d.id,
            threadId: d.roomId,
            senderUid: d.senderUid,
            senderName: d.senderName,
            senderHandle: d.senderHandle,
            timestamp: tsToIso(d.createdAt),
            body: dec.plaintext,
            attachmentIds: [],
            expiresAt: d.expiresAtMs,
            replyToId: d.replyToId,
            isCloudSynced: true,
            e2ee: dec.e2ee,
          });
        } catch {
          decryptedList.push({
            id: d.id,
            threadId: d.roomId,
            senderUid: d.senderUid,
            senderName: d.senderName,
            senderHandle: d.senderHandle,
            timestamp: tsToIso(d.createdAt),
            body: '[Encrypted packet from previous key epoch — unable to decrypt with current epoch key]',
            attachmentIds: [],
            expiresAt: d.expiresAtMs,
            isCloudSynced: true,
          });
        }
      }
      params.onMessages(decryptedList);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function sendCloudEncryptedPacket(params: {
  roomId: string;
  session: ThreadCryptoSession;
  senderName: string;
  senderHandle: string;
  plaintext: string;
  burnSeconds: number;
  replyToId?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to send cloud relay packets.');

  const packetId = sanitizeId(`pkt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`);
  const clampedBurn = Math.min(3600, Math.max(60, params.burnSeconds));
  const expiresAtMs = Date.now() + clampedBurn * 1000;

  const encrypted = await encryptAndVerifyChatMessage({
    session: params.session,
    threadId: params.roomId,
    plaintext: params.plaintext.slice(0, 12000),
  });

  const payload: Record<string, unknown> = {
    id: packetId,
    roomId: params.roomId,
    senderUid: user.uid,
    senderName: params.senderName.trim().slice(0, 80) || 'Member',
    senderHandle: params.senderHandle.trim().slice(0, 48) || '@member',
    cipher: 'AES-256-GCM',
    ciphertextBase64: encrypted.wire.ciphertextBase64.slice(0, 32768),
    ivHex: encrypted.wire.ivHex,
    saltHex: encrypted.wire.saltHex,
    signatureBase64: encrypted.wire.signatureBase64.slice(0, 512),
    keyEpoch: params.session.info.keyEpoch,
    burnSeconds: clampedBurn,
    expiresAtMs,
    expireAt: Timestamp.fromMillis(expiresAtMs), // Firestore native TTL expiration
    createdAt: serverTimestamp(),
  };

  if (params.replyToId) {
    payload.replyToId = sanitizeId(params.replyToId);
  }

  const path = `relayRooms/${params.roomId}/packets/${packetId}`;
  try {
    await setDoc(doc(db, 'relayRooms', params.roomId, 'packets', packetId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudPacket(roomId: string, packetId: string): Promise<void> {
  const path = `relayRooms/${roomId}/packets/${packetId}`;
  try {
    await deleteDoc(doc(db, 'relayRooms', roomId, 'packets', packetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Rotates a zero-knowledge cloud room's key epoch by generating a fresh 256-bit seed in RAM
 * and atomically ECDH-wrapping it for every current room member's P-384 public key.
 * Raw room seed is never written to Firestore.
 */
export async function rotateCloudRoomKey(params: {
  roomId: string;
  currentEpoch: number;
  identity: RelayIdentityBundle;
}): Promise<{ nextEpoch: number; roomSeedBase64: string; session: ThreadCryptoSession }> {
  const nextEpoch = params.currentEpoch + 1;
  const roomSeedBase64 = generateRoomSeedBase64();
  const path = `relayRooms/${params.roomId}`;

  const membersSnap = await getDocs(
    query(collection(db, 'relayRooms', params.roomId, 'members'), limit(100))
  );

  const batch = writeBatch(db);
  batch.update(doc(db, 'relayRooms', params.roomId), {
    keyEpoch: nextEpoch,
    keyExchangeMode: 'ecdh-p384-wrapped',
    updatedAt: serverTimestamp(),
  });

  for (const memberDoc of membersSnap.docs) {
    const memberData = memberDoc.data() as { publicKeySpkiBase64?: string };
    const pubKey =
      memberData.publicKeySpkiBase64 ||
      (memberDoc.id === auth.currentUser?.uid ? params.identity.publicKeySpkiBase64 : null);
    if (!pubKey) continue;

    const wrappedRoomKey = await wrapRoomSeedForMember({
      roomSeedBase64,
      recipientPublicKeySpkiBase64: pubKey,
      roomId: params.roomId,
      keyEpoch: nextEpoch,
    });
    batch.update(memberDoc.ref, {
      wrappedRoomKey: wrappedRoomKey.slice(0, 2048),
      wrappedKeyEpoch: nextEpoch,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const session = await deriveCloudRoomSession({
    roomId: params.roomId,
    roomSeedBase64,
    keyEpoch: nextEpoch,
    signingKeyPair: params.identity.signingKeyPair,
  });

  return { nextEpoch, roomSeedBase64, session };
}

export async function publishCallSignal(params: {
  roomId: string;
  callId: string;
  senderName: string;
  signalType: 'offer' | 'answer' | 'ice' | 'hangup';
  mode: 'voice' | 'video';
  payload: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const signalId = sanitizeId(`sig_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`);
  const path = `relayRooms/${params.roomId}/callSignals/${signalId}`;
  try {
    await setDoc(doc(db, 'relayRooms', params.roomId, 'callSignals', signalId), {
      id: signalId,
      roomId: params.roomId,
      callId: sanitizeId(params.callId),
      senderUid: user.uid,
      senderName: params.senderName.trim().slice(0, 80) || 'Caller',
      signalType: params.signalType,
      mode: params.mode,
      payload: params.payload.slice(0, 16384),
      expireAt: Timestamp.fromMillis(Date.now() + CALL_SIGNAL_TTL_MS), // Server-side TTL
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeRoomCallSignals(
  roomId: string,
  onSignal: (signal: CloudCallSignal) => void
): Unsubscribe {
  const path = `relayRooms/${roomId}/callSignals`;
  const q = query(
    collection(db, 'relayRooms', roomId, 'callSignals'),
    orderBy('createdAt', 'desc'),
    limit(20)
  );
  const seen = new Set<string>();

  return onSnapshot(
    q,
    (snap) => {
      for (const change of snap.docChanges()) {
        if (change.type !== 'added') continue;
        if (seen.has(change.doc.id)) continue;
        seen.add(change.doc.id);
        const d = change.doc.data() as {
          id: string;
          roomId: string;
          callId: string;
          senderUid: string;
          senderName: string;
          signalType: 'offer' | 'answer' | 'ice' | 'hangup';
          mode: 'voice' | 'video';
          payload: string;
          createdAt?: Timestamp;
        };
        const createdAtMs =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : Date.now();
        onSignal({ ...d, createdAtMs });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

/**
 * Google Play Store Policy-compliant permanent account & cloud data deletion.
 * Paginates through all user roomRefs, purges subcollection packets/callSignals/members
 * on owned rooms (and user-authored packets/signals on joined rooms) while membership
 * authorization is still active, deletes room invites, public key profile, and Firebase Auth account.
 */
export async function deleteCloudAccountAndData(): Promise<AccountDeletionReport> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No signed-in Google account to delete.');
  }

  const uid = user.uid;
  const report: AccountDeletionReport = {
    deletedRoomRefs: 0,
    leftRooms: 0,
    deletedOwnedRooms: 0,
    deletedProfile: false,
    deletedAuthAccount: false,
  };

  // Helper: purge all documents in a subcollection for an owned room in bounded batches
  const purgeOwnedSubcollection = async (roomId: string, subcol: 'packets' | 'callSignals') => {
    for (let pass = 0; pass < 20; pass++) {
      const snap = await getDocs(query(collection(db, 'relayRooms', roomId, subcol), limit(50)));
      if (snap.empty) break;
      await Promise.all(
        snap.docs.map((d) => deleteDoc(d.ref).catch(() => {}))
      );
      if (snap.size < 50) break;
    }
  };

  // Helper: purge user's own authored documents in a joined (non-owned) room
  const purgeOwnAuthoredDocs = async (roomId: string, subcol: 'packets' | 'callSignals') => {
    try {
      const snap = await getDocs(query(collection(db, 'relayRooms', roomId, subcol), limit(100)));
      const mine = snap.docs.filter((d) => (d.data() as { senderUid?: string }).senderUid === uid);
      await Promise.all(mine.map((d) => deleteDoc(d.ref).catch(() => {})));
    } catch {
      // Room may already be deleted by owner
    }
  };

  // 1. Paginate through all user roomRefs (no 100-room cap)
  for (let page = 0; page < 50; page++) {
    const refsSnap = await getDocs(query(collection(db, 'users', uid, 'roomRefs'), limit(50)));
    if (refsSnap.empty) break;

    for (const refDoc of refsSnap.docs) {
      const refData = refDoc.data() as CloudRoomRef;

      if (refData.role === 'owner') {
        // Delete subcollections BEFORE removing owner's member doc & room doc so rules authorize list/delete
        try {
          await purgeOwnedSubcollection(refData.roomId, 'packets');
          await purgeOwnedSubcollection(refData.roomId, 'callSignals');
          const membersSnap = await getDocs(
            query(collection(db, 'relayRooms', refData.roomId, 'members'), limit(100))
          );
          for (const mDoc of membersSnap.docs) {
            if (mDoc.id !== uid) {
              await deleteDoc(mDoc.ref).catch(() => {});
            }
          }
        } catch {
          // Room may already be removed
        }

        try {
          await deleteDoc(doc(db, 'roomInvites', refData.inviteCode));
        } catch {
          // Invite may already be deleted
        }

        try {
          await deleteDoc(doc(db, 'relayRooms', refData.roomId, 'members', uid));
          report.leftRooms += 1;
        } catch {
          // Membership may already be deleted
        }

        try {
          await deleteDoc(doc(db, 'relayRooms', refData.roomId));
          report.deletedOwnedRooms += 1;
        } catch {
          // Room may already be deleted
        }
      } else {
        // Joined room: delete user's own packets & call signals before leaving membership
        await purgeOwnAuthoredDocs(refData.roomId, 'packets');
        await purgeOwnAuthoredDocs(refData.roomId, 'callSignals');

        try {
          await deleteDoc(doc(db, 'relayRooms', refData.roomId, 'members', uid));
          report.leftRooms += 1;
        } catch {
          // Membership may already be deleted
        }
      }

      try {
        await deleteDoc(refDoc.ref);
        report.deletedRoomRefs += 1;
      } catch {
        // Continue
      }
    }

    if (refsSnap.size < 50) break;
  }

  // 2. Delete public cryptographic profile
  try {
    await deleteDoc(doc(db, 'profiles', uid));
    report.deletedProfile = true;
  } catch {
    // Profile may not exist yet
  }

  // 3. Delete Firebase Authentication account (re-authenticate if session is stale)
  try {
    await deleteUser(user);
    report.deletedAuthAccount = true;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/requires-recent-login') {
      await reauthenticateGoogleWorkspace(user);
      await deleteUser(user);
      report.deletedAuthAccount = true;
    } else {
      throw err;
    }
  }

  return report;
}

