import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  Fingerprint,
  FolderOpen,
  Globe,
  Lock,
  Menu,
  MessageSquare,
  Palette,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import AuthPage, { type AuthPageInitialMode } from './components/AuthPage';
import BackupView from './components/BackupView';
import ContactsView from './components/ContactsView';
import FilesView from './components/FilesView';
import GlobalSearchModal from './components/GlobalSearchModal';
import HelpAboutModal from './components/HelpAboutModal';
import ImportView from './components/ImportView';
import LockScreen from './components/LockScreen';
import OfflineIndicator from './components/OfflineIndicator';
import OnboardingFlow from './components/OnboardingFlow';
import SplashSequence from './components/SplashSequence';
import ThemesView from './components/ThemesView';
import TranscriptsView from './components/TranscriptsView';
import WebsiteHome from './components/WebsiteHome';
import {
  FONT_OPTIONS,
  applyFontPreference,
  clearAllLocalStorageData,
  clearLocalAccount,
  createInitialShieldState,
  loadFontPreference,
  loadLocalAccount,
  saveLocalAccount,
  type AutonomousShieldState,
  type FontPreference,
  type LocalAccountRecord,
} from './lib/autonomousShield';
import { BRAND_LOGO_URL } from './lib/brand';
import {
  clearDisplayDensityPreference,
  loadDisplayDensityPreference,
  saveDisplayDensityPreference,
  useAdaptiveDisplay,
  type DisplayDensityMode,
} from './hooks/useAdaptiveDisplay';
import type { DecryptedBackupData } from './lib/backupCrypto';
import {
  initDriveAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
} from './lib/driveBackupAuth';
import {
  createInitialContacts,
  deriveCloudRoomSession,
  encryptAndVerifyChatMessage,
  establishThreadEncryptionSession,
  generateIdentityFingerprint,
  generateRelayIdentityBundle,
  type RelayIdentityBundle,
  type ThreadCryptoSession,
} from './lib/e2ee';
import { classifyAttachment, guessMimeType, type ParsedImportResult } from './lib/importParser';
import {
  createCloudRelayRoom,
  deleteCloudAccountAndData,
  deleteCloudPacket,
  joinCloudRoomByInviteCode,
  publishPublicKeyProfile,
  rotateCloudRoomKey,
  sendCloudEncryptedPacket,
  subscribeRoomPackets,
  subscribeUserCloudRooms,
} from './lib/relaySync';
import {
  DEFAULT_THEME_PRESET,
  THEME_PRESETS,
  applyThemeToDocument,
  type AppThemeColors,
} from './lib/themes';
import { getEnrolledLoginCredentials } from './lib/webauthnBiometrics';
import type {
  ActiveView,
  AttachmentFile,
  ChannelType,
  ChatInvite,
  ChatMessage,
  Contact,
  ConversationThread,
  ToastNotification,
} from './types';

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof MessageSquare }> = [
  { id: 'transcripts', label: 'Chats', icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'import', label: 'Import', icon: Upload },
  { id: 'backup', label: 'Backups', icon: Archive },
  { id: 'themes', label: 'Appearance', icon: Palette },
];

const VALID_VIEWS = new Set<ActiveView>([
  'transcripts',
  'contacts',
  'files',
  'import',
  'backup',
  'themes',
]);

function getInitialViewFromUrl(): ActiveView {
  try {
    const param = new URLSearchParams(window.location.search).get('view') as ActiveView | null;
    if (param && VALID_VIEWS.has(param)) return param;
  } catch {
    // Ignore malformed URLs
  }
  return 'transcripts';
}

type SurfaceMode = 'splash' | 'auth' | 'website' | 'app';

function getInitialSurfaceMode(): SurfaceMode {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('page') === 'home' || params.get('page') === 'website') {
      return 'website';
    }
    if (
      params.get('app') === '1' ||
      params.get('autostart') === '1' ||
      (params.get('view') && VALID_VIEWS.has(params.get('view') as ActiveView))
    ) {
      return 'app';
    }
  } catch {
    // Ignore malformed URLs
  }
  return 'splash';
}

export default function App() {
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>(() => getInitialSurfaceMode());
  const [authInitialMode, setAuthInitialMode] = useState<AuthPageInitialMode>('signup');
  const [splashRunKey, setSplashRunKey] = useState(0);
  const [activeView, setActiveView] = useState<ActiveView>(() => getInitialViewFromUrl());
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [burnSeconds, setBurnSeconds] = useState<number>(900);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [themeColors, setThemeColors] = useState<AppThemeColors>(DEFAULT_THEME_PRESET.colors);
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_THEME_PRESET.id);
  const [fontPref, setFontPref] = useState<FontPreference>(() => loadFontPreference());
  const [densityMode, setDensityMode] = useState<DisplayDensityMode>(() =>
    loadDisplayDensityPreference()
  );
  const display = useAdaptiveDisplay(densityMode);

  const [account, setAccount] = useState<LocalAccountRecord | null>(() => loadLocalAccount());
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const saved = loadLocalAccount();
    return Boolean(saved?.requireLoginOnStart);
  });
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [privacyBlurEnabled, setPrivacyBlurEnabled] = useState(true);
  const [isBlurred, setIsBlurred] = useState(false);

  // Auto-dismiss mobile drawer when viewport expands to tablet/desktop
  useEffect(() => {
    if (display.width >= 768 && mobileMenuOpen) {
      setMobileMenuOpen(false);
    }
  }, [display.width, mobileMenuOpen]);

  const handleUpdateDensity = useCallback((mode: DisplayDensityMode) => {
    setDensityMode(mode);
    saveDisplayDensityPreference(mode);
  }, []);

  // Firebase Auth & In-Memory Google Drive Access Token
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(null);
  const [relayIdentityReady, setRelayIdentityReady] = useState(false);

  const [shield, setShield] = useState<AutonomousShieldState>(() => createInitialShieldState());

  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [blobVersion, setBlobVersion] = useState(0);

  // Volatile in-memory maps for binary blobs, CryptoKey sessions, and relay P-384 identity
  const blobMapRef = useRef<Map<string, Blob>>(new Map());
  const sessionMapRef = useRef<Map<string, ThreadCryptoSession>>(new Map());
  const selfFingerprintRef = useRef<string>('');
  const relayIdentityRef = useRef<RelayIdentityBundle | null>(null);
  const publishedUidRef = useRef<string | null>(null);

  const notify = useCallback(
    (type: ToastNotification['type'], title: string, detail?: string) => {
      const id = `toast_${crypto.randomUUID().slice(0, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Subscribe to Firebase Auth & in-memory Drive OAuth state
  useEffect(() => {
    const unsubscribe = initDriveAuth((user, token) => {
      setGoogleUser(user);
      setDriveAccessToken(token);
      if (!user) {
        publishedUidRef.current = null;
      }
    });
    return () => unsubscribe();
  }, []);

  // Global keyboard shortcuts (Cmd/Ctrl+K for global search, Escape to close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLocked) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowGlobalSearch(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocked]);

  // Bootstrap starter in-memory P-384 identity bundle, contacts, and encrypted threads
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const [identityBundle, initialContacts] = await Promise.all([
        generateRelayIdentityBundle(),
        createInitialContacts(),
      ]);
      if (cancelled) return;

      relayIdentityRef.current = identityBundle;
      selfFingerprintRef.current = identityBundle.fingerprint;
      setShield((prev) => ({
        ...prev,
        sessionFingerprint: identityBundle.fingerprint,
        lastRotatedAt: new Date().toISOString(),
      }));
      setRelayIdentityReady(true);
      setContacts(initialContacts);

      const maya = initialContacts[0];
      const devon = initialContacts[1];
      const priya = initialContacts[2];

      const [session1, session2] = await Promise.all([
        establishThreadEncryptionSession({
          threadId: 'thr_maya_direct',
          memberFingerprints: [identityBundle.fingerprint, maya.publicKeyFingerprint],
          keyEpoch: 1,
        }),
        establishThreadEncryptionSession({
          threadId: 'thr_secops_group',
          memberFingerprints: [
            identityBundle.fingerprint,
            maya.publicKeyFingerprint,
            devon.publicKeyFingerprint,
            priya.publicKeyFingerprint,
          ],
          keyEpoch: 2,
        }),
      ]);
      if (cancelled) return;

      sessionMapRef.current.set('thr_maya_direct', session1);
      sessionMapRef.current.set('thr_secops_group', session2);

      const now = Date.now();
      const [enc1, enc2, enc3] = await Promise.all([
        encryptAndVerifyChatMessage({
          session: session1,
          threadId: 'thr_maya_direct',
          plaintext:
            'P-384 safety number verified on my end. Ready to review the encrypted release notes when you are.',
        }),
        encryptAndVerifyChatMessage({
          session: session1,
          threadId: 'thr_maya_direct',
          plaintext:
            'Reminder: local chats stay strictly in RAM. Use Backups to seal a .bstx vault or sign in with Google for cloud relay rooms.',
        }),
        encryptAndVerifyChatMessage({
          session: session2,
          threadId: 'thr_secops_group',
          plaintext:
            'Sydney relay rotation completed cleanly. All disappearing burn timers are set to 15m default for today.',
        }),
      ]);
      if (cancelled) return;

      const starterThreads: ConversationThread[] = [
        {
          id: 'thr_maya_direct',
          title: maya.name,
          channelType: 'direct',
          participants: ['You', maya.name],
          participantContactIds: [maya.id],
          encryption: session1.info,
          messageCount: 2,
          lastMessageAt: new Date(now - 90_000).toISOString(),
        },
        {
          id: 'thr_secops_group',
          title: 'Security Operations · APAC',
          channelType: 'group',
          participants: ['You', maya.name, devon.name, priya.name],
          participantContactIds: [maya.id, devon.id, priya.id],
          encryption: session2.info,
          messageCount: 1,
          lastMessageAt: new Date(now - 240_000).toISOString(),
        },
      ];

      const starterMessages: ChatMessage[] = [
        {
          id: 'msg_init_1',
          threadId: 'thr_maya_direct',
          senderName: maya.name,
          senderHandle: maya.handle,
          timestamp: new Date(now - 180_000).toISOString(),
          body: enc1.verifiedPlaintext,
          attachmentIds: [],
          expiresAt: now + 1800_000,
          e2ee: enc1.e2ee,
        },
        {
          id: 'msg_init_2',
          threadId: 'thr_maya_direct',
          senderName: maya.name,
          senderHandle: maya.handle,
          timestamp: new Date(now - 90_000).toISOString(),
          body: enc2.verifiedPlaintext,
          attachmentIds: [],
          expiresAt: now + 1800_000,
          e2ee: enc2.e2ee,
        },
        {
          id: 'msg_init_3',
          threadId: 'thr_secops_group',
          senderName: devon.name,
          senderHandle: devon.handle,
          timestamp: new Date(now - 240_000).toISOString(),
          body: enc3.verifiedPlaintext,
          attachmentIds: [],
          expiresAt: now + 3600_000,
          e2ee: enc3.e2ee,
        },
      ];

      setThreads(starterThreads);
      setMessages(starterMessages);
      setSelectedThreadId('thr_maya_direct');
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const currentUserName = account?.displayName || googleUser?.displayName || 'You';
  const currentUserHandle = useMemo(() => {
    const base = (account?.displayName || googleUser?.displayName || 'you')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    return `@${base || 'you'}`;
  }, [account?.displayName, googleUser?.displayName]);

  // Publish public key profile and subscribe to joined Firestore encrypted cloud rooms
  useEffect(() => {
    if (!googleUser || !relayIdentityReady || !relayIdentityRef.current) return;
    const identity = relayIdentityRef.current;

    if (publishedUidRef.current !== googleUser.uid) {
      publishedUidRef.current = googleUser.uid;
      void publishPublicKeyProfile({
        uid: googleUser.uid,
        displayName: currentUserName,
        handle: currentUserHandle,
        publicKeySpkiBase64: identity.publicKeySpkiBase64,
        signingKeySpkiBase64: identity.signingKeySpkiBase64,
        fingerprint: identity.fingerprint,
      }).catch((err) => {
        console.warn('Could not publish relay public key profile:', err);
      });
    }

    const unsubscribe = subscribeUserCloudRooms({
      uid: googleUser.uid,
      identity,
      onRoomsLoaded: (rooms) => {
        for (const item of rooms) {
          sessionMapRef.current.set(item.thread.id, item.session);
        }
        setThreads((prev) => {
          const localOnly = prev.filter((t) => !t.isCloudRoom);
          const existingMap = new Map(prev.map((t) => [t.id, t]));
          const cloudMerged = rooms.map(({ thread }) => {
            const existing = existingMap.get(thread.id);
            return existing
              ? {
                  ...thread,
                  messageCount: Math.max(thread.messageCount, existing.messageCount),
                  lastMessageAt:
                    existing.lastMessageAt > thread.lastMessageAt
                      ? existing.lastMessageAt
                      : thread.lastMessageAt,
                }
              : thread;
          });
          return [...cloudMerged, ...localOnly];
        });
      },
    });

    return () => unsubscribe();
  }, [googleUser, relayIdentityReady, currentUserName, currentUserHandle]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? null,
    [threads, selectedThreadId]
  );

  // Subscribe to real-time encrypted packets when viewing an active cloud relay room
  useEffect(() => {
    if (!googleUser || !selectedThread?.isCloudRoom) return;
    const roomId = selectedThread.id;
    const roomSeed = selectedThread.roomSeedBase64;
    const keyEpoch = selectedThread.encryption?.keyEpoch ?? 1;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    const attach = async () => {
      let session = sessionMapRef.current.get(roomId);
      if (
        (!session || session.info.keyEpoch !== keyEpoch) &&
        roomSeed &&
        relayIdentityRef.current
      ) {
        session = await deriveCloudRoomSession({
          roomId,
          roomSeedBase64: roomSeed,
          keyEpoch,
          signingKeyPair: relayIdentityRef.current.signingKeyPair,
          createdAt: selectedThread.encryption?.createdAt,
        });
        sessionMapRef.current.set(roomId, session);
      }
      if (cancelled || !session) return;

      unsubscribe = subscribeRoomPackets({
        roomId,
        session,
        onMessages: (cloudMsgs) => {
          const byId = new Map(cloudMsgs.map((m) => [m.id, m]));
          const hydrated = cloudMsgs.map((m) => {
            if (!m.replyToId) return m;
            const target = byId.get(m.replyToId);
            return target
              ? { ...m, replyPreview: `${target.senderName}: ${target.body.slice(0, 72)}` }
              : m;
          });

          setMessages((prev) => {
            const otherOrSystem = prev.filter(
              (m) => m.threadId !== roomId || (m.isSystem && !m.isCloudSynced)
            );
            return [...otherOrSystem, ...hydrated];
          });

          const lastTs = hydrated[hydrated.length - 1]?.timestamp;
          setThreads((prev) =>
            prev.map((t) =>
              t.id === roomId
                ? {
                    ...t,
                    messageCount: hydrated.length,
                    lastMessageAt: lastTs ?? t.lastMessageAt,
                  }
                : t
            )
          );
        },
      });
    };

    void attach();
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [
    googleUser,
    selectedThread?.id,
    selectedThread?.isCloudRoom,
    selectedThread?.roomSeedBase64,
    selectedThread?.encryption?.keyEpoch,
    selectedThread?.encryption?.createdAt,
  ]);

  // Burn timer countdown & automatic memory purge every second
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setMessages((prev) => {
        const hasExpired = prev.some((m) => m.expiresAt !== undefined && m.expiresAt <= current);
        if (!hasExpired) return prev;
        return prev.filter((m) => m.expiresAt === undefined || m.expiresAt > current);
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Real on-demand ephemeral ECDH/ECDSA P-384 session identity keypair rotation
  const handleRotateSessionIdentity = useCallback(async () => {
    const freshBundle = await generateRelayIdentityBundle();
    relayIdentityRef.current = freshBundle;
    selfFingerprintRef.current = freshBundle.fingerprint;
    setShield((prev) => ({
      sessionFingerprint: freshBundle.fingerprint,
      keyRotations: prev.keyRotations + 1,
      lastRotatedAt: new Date().toISOString(),
    }));

    if (googleUser) {
      publishedUidRef.current = googleUser.uid;
      await publishPublicKeyProfile({
        uid: googleUser.uid,
        displayName: currentUserName,
        handle: currentUserHandle,
        publicKeySpkiBase64: freshBundle.publicKeySpkiBase64,
        signingKeySpkiBase64: freshBundle.signingKeySpkiBase64,
        fingerprint: freshBundle.fingerprint,
      }).catch((err) => {
        console.warn('Could not update rotated public key profile:', err);
      });
    }

    notify(
      'info',
      'Ephemeral P-384 keys rotated',
      `New session key fingerprint ${freshBundle.fingerprint.slice(0, 19)} active in RAM.`
    );
  }, [googleUser, currentUserName, currentUserHandle, notify]);

  // Tab-switch privacy blur
  useEffect(() => {
    if (!privacyBlurEnabled) {
      setIsBlurred(false);
      return;
    }
    const onVisibility = () => {
      if (document.hidden) setIsBlurred(true);
    };
    const onBlur = () => setIsBlurred(true);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [privacyBlurEnabled]);

  const handleSignInGoogle = useCallback(async () => {
    try {
      const { user, accessToken } = await signInWithGoogleWorkspace();
      setGoogleUser(user);
      setDriveAccessToken(accessToken);
      notify(
        'success',
        'Google Workspace connected',
        `Signed in as ${user.email ?? user.displayName ?? 'Google Account'}. Encrypted Drive & Cloud Relay enabled.`
      );
    } catch (err) {
      notify(
        'error',
        'Google sign-in cancelled',
        err instanceof Error ? err.message : 'Unable to complete sign-in.'
      );
    }
  }, [notify]);

  const handleSignOutGoogle = useCallback(async () => {
    await signOutGoogleWorkspace();
    setGoogleUser(null);
    setDriveAccessToken(null);
    publishedUidRef.current = null;
    notify('info', 'Signed out of Google', 'Drive OAuth token purged from RAM.');
  }, [notify]);

  const ensureThreadSession = useCallback(
    async (thread: ConversationThread): Promise<ThreadCryptoSession> => {
      const existing = sessionMapRef.current.get(thread.id);
      if (existing) return existing;

      if (thread.isCloudRoom && thread.roomSeedBase64 && relayIdentityRef.current) {
        const cloudSession = await deriveCloudRoomSession({
          roomId: thread.id,
          roomSeedBase64: thread.roomSeedBase64,
          keyEpoch: thread.encryption?.keyEpoch ?? 1,
          signingKeyPair: relayIdentityRef.current.signingKeyPair,
          createdAt: thread.encryption?.createdAt,
        });
        sessionMapRef.current.set(thread.id, cloudSession);
        return cloudSession;
      }

      const memberFps = [
        selfFingerprintRef.current || (await generateIdentityFingerprint()),
        ...contacts
          .filter((c) => thread.participantContactIds?.includes(c.id))
          .map((c) => c.publicKeyFingerprint),
      ];
      const created = await establishThreadEncryptionSession({
        threadId: thread.id,
        memberFingerprints: memberFps,
        keyEpoch: thread.encryption?.keyEpoch ?? 1,
        createdAt: thread.encryption?.createdAt,
      });
      sessionMapRef.current.set(thread.id, created);
      setThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? { ...t, encryption: created.info } : t))
      );
      return created;
    },
    [contacts]
  );

  const handleSendMessage = useCallback(
    async (params: {
      threadId: string;
      body: string;
      files?: File[];
      replyToId?: string;
      replyPreview?: string;
    }) => {
      const thread = threads.find((t) => t.id === params.threadId);
      if (!thread) return;

      const session = await ensureThreadSession(thread);
      const nowIso = new Date().toISOString();
      const attIds: string[] = [];
      const newAtts: AttachmentFile[] = [];

      if (params.files && params.files.length > 0) {
        for (const file of params.files) {
          const attId = `att_${crypto.randomUUID().slice(0, 10)}`;
          const mimeType = file.type || guessMimeType(file.name);
          blobMapRef.current.set(attId, file);
          attIds.push(attId);
          newAtts.push({
            id: attId,
            threadId: thread.id,
            threadTitle: thread.title,
            name: file.name,
            mimeType,
            category: classifyAttachment(mimeType, file.name),
            sizeBytes: file.size,
            createdAt: nowIso,
            hasMemoryBlob: true,
          });
        }
        setAttachments((prev) => [...newAtts, ...prev]);
        setBlobVersion((v) => v + 1);
      }

      const plaintext =
        params.body || (newAtts.length > 0 ? `Shared ${newAtts.length} encrypted file(s)` : '');

      if (thread.isCloudRoom && googleUser) {
        await sendCloudEncryptedPacket({
          roomId: thread.id,
          session,
          senderName: currentUserName,
          senderHandle: currentUserHandle,
          plaintext,
          burnSeconds,
          replyToId: params.replyToId,
        });
        if (newAtts.length > 0) {
          notify(
            'info',
            'Encrypted text relayed; files kept local',
            'Binary file attachments remain strictly in local RAM and are included in .bstx backups.'
          );
        }
        return;
      }

      const encrypted = await encryptAndVerifyChatMessage({
        session,
        threadId: thread.id,
        plaintext,
      });

      const msg: ChatMessage = {
        id: `msg_${crypto.randomUUID().slice(0, 10)}`,
        threadId: thread.id,
        senderName: currentUserName,
        senderHandle: currentUserHandle,
        timestamp: nowIso,
        body: encrypted.verifiedPlaintext,
        attachmentIds: attIds,
        expiresAt: Date.now() + burnSeconds * 1000,
        replyToId: params.replyToId,
        replyPreview: params.replyPreview,
        e2ee: encrypted.e2ee,
      };

      setMessages((prev) => [...prev, msg]);
      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id
            ? { ...t, messageCount: t.messageCount + 1, lastMessageAt: nowIso }
            : t
        )
      );
    },
    [threads, ensureThreadSession, googleUser, currentUserName, currentUserHandle, burnSeconds, notify]
  );

  const handleBurnMessageNow = useCallback(
    async (msg: ChatMessage) => {
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setThreads((prev) =>
        prev.map((t) =>
          t.id === msg.threadId ? { ...t, messageCount: Math.max(0, t.messageCount - 1) } : t
        )
      );

      if (msg.isCloudSynced && googleUser) {
        try {
          await deleteCloudPacket(msg.threadId, msg.id);
        } catch (err) {
          notify(
            'warning',
            'Removed locally',
            err instanceof Error
              ? err.message
              : 'Only the packet sender or room owner can purge the cloud packet.'
          );
          return;
        }
      }
      notify('info', 'Message burned', 'Ciphertext purged immediately.');
    },
    [googleUser, notify]
  );

  const handleRotateThreadKey = useCallback(
    async (threadId: string) => {
      const thread = threads.find((t) => t.id === threadId);
      if (!thread) return;
      const currentEpoch = thread.encryption?.keyEpoch ?? 1;
      const nowIso = new Date().toISOString();

      if (thread.isCloudRoom && googleUser && relayIdentityRef.current) {
        try {
          const { nextEpoch, roomSeedBase64, session } = await rotateCloudRoomKey({
            roomId: thread.id,
            currentEpoch,
            identity: relayIdentityRef.current,
          });
          sessionMapRef.current.set(thread.id, session);
          setThreads((prev) =>
            prev.map((t) =>
              t.id === thread.id
                ? { ...t, encryption: session.info, roomSeedBase64, lastMessageAt: nowIso }
                : t
            )
          );
          setMessages((prev) => [
            ...prev,
            {
              id: `sys_${crypto.randomUUID().slice(0, 8)}`,
              threadId: thread.id,
              senderName: 'System',
              senderHandle: '@system',
              timestamp: nowIso,
              body: `Rotated Cloud Relay HKDF-SHA384 room seed to Epoch ${nextEpoch}.`,
              attachmentIds: [],
              isSystem: true,
            },
          ]);
          notify('success', 'Cloud room keys rotated', `Upgraded to Epoch ${nextEpoch}.`);
        } catch (err) {
          notify(
            'error',
            'Rotation restricted',
            err instanceof Error ? err.message : 'Only the room owner can rotate cloud room keys.'
          );
        }
        return;
      }

      const nextEpoch = currentEpoch + 1;
      const memberFps = [
        selfFingerprintRef.current || (await generateIdentityFingerprint()),
        ...contacts
          .filter((c) => thread.participantContactIds?.includes(c.id))
          .map((c) => c.publicKeyFingerprint),
      ];
      const rotated = await establishThreadEncryptionSession({
        threadId: thread.id,
        memberFingerprints: memberFps,
        keyEpoch: nextEpoch,
        createdAt: thread.encryption?.createdAt,
      });
      sessionMapRef.current.set(thread.id, rotated);

      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id ? { ...t, encryption: rotated.info, lastMessageAt: nowIso } : t
        )
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `sys_${crypto.randomUUID().slice(0, 8)}`,
          threadId: thread.id,
          senderName: 'System',
          senderHandle: '@system',
          timestamp: nowIso,
          body: `Rotated ECDH P-384 session keys to Epoch ${nextEpoch}.`,
          attachmentIds: [],
          isSystem: true,
        },
      ]);
      notify('success', 'Session keys rotated', `Thread upgraded to P-384 Epoch ${nextEpoch}.`);
    },
    [threads, contacts, googleUser, notify]
  );

  const handleCreateThread = useCallback(
    async (params: {
      title: string;
      channelType: ChannelType;
      contactIds: string[];
      invite?: ChatInvite;
      isCloudRoom?: boolean;
    }) => {
      if (params.isCloudRoom) {
        if (!googleUser || !relayIdentityRef.current) {
          notify(
            'warning',
            'Sign in required',
            'Sign in with Google in Backups to create a multi-device encrypted cloud room.'
          );
          return;
        }

        const { thread, session, shareableInviteToken } = await createCloudRelayRoom({
          title: params.title,
          channelType: params.channelType,
          displayName: currentUserName,
          handle: currentUserHandle,
          identity: relayIdentityRef.current,
        });
        sessionMapRef.current.set(thread.id, session);
        setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
        setSelectedThreadId(thread.id);
        setActiveView('transcripts');
        notify(
          'success',
          'Zero-knowledge cloud room created',
          `Copy the full invite token (${shareableInviteToken.slice(0, 26)}…) from the chat header to invite another device.`
        );
        return;
      }

      const id = `thr_${crypto.randomUUID().slice(0, 10)}`;
      const chosen = contacts.filter((c) => params.contactIds.includes(c.id));
      const participants = [currentUserName, ...chosen.map((c) => c.name)];
      if (params.invite) participants.push(params.invite.recipientLabel);

      const session = await establishThreadEncryptionSession({
        threadId: id,
        memberFingerprints: [
          selfFingerprintRef.current || (await generateIdentityFingerprint()),
          ...chosen.map((c) => c.publicKeyFingerprint),
        ],
        keyEpoch: 1,
      });
      sessionMapRef.current.set(id, session);
      const nowIso = new Date().toISOString();

      const nextThread: ConversationThread = {
        id,
        title: params.title,
        channelType: params.channelType,
        participants,
        participantContactIds: params.contactIds,
        pendingInvites: params.invite ? [params.invite] : undefined,
        encryption: session.info,
        messageCount: 1,
        lastMessageAt: nowIso,
      };

      const sysMsg: ChatMessage = {
        id: `sys_${crypto.randomUUID().slice(0, 8)}`,
        threadId: id,
        senderName: 'System',
        senderHandle: '@system',
        timestamp: nowIso,
        body: params.invite
          ? `CNSA P-384 session established · Invite ${params.invite.code} issued for ${params.invite.recipientLabel}.`
          : 'CNSA P-384 end-to-end encrypted session established.',
        attachmentIds: [],
        isSystem: true,
      };

      setThreads((prev) => [nextThread, ...prev]);
      setMessages((prev) => [...prev, sysMsg]);
      setSelectedThreadId(id);
      setActiveView('transcripts');
      notify('success', 'Encrypted chat created', `${params.title} is active on P-384 Epoch 1.`);
    },
    [contacts, currentUserName, currentUserHandle, googleUser, notify]
  );

  const handleRedeemInviteCode = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) return;
      const upperForLocal = trimmed.toUpperCase();

      // Check local pending invites first
      const localMatch = threads.find((t) =>
        t.pendingInvites?.some((inv) => inv.code.toUpperCase() === upperForLocal)
      );
      if (localMatch) {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === localMatch.id
              ? {
                  ...t,
                  pendingInvites: t.pendingInvites?.map((inv) =>
                    inv.code.toUpperCase() === upperForLocal ? { ...inv, status: 'accepted' } : inv
                  ),
                }
              : t
          )
        );
        setSelectedThreadId(localMatch.id);
        setActiveView('transcripts');
        notify('success', 'Local invite accepted', `Opened ${localMatch.title}.`);
        return;
      }

      if (!googleUser || !relayIdentityRef.current) {
        notify(
          'warning',
          'Sign in to join cloud rooms',
          'Open Backups and sign in with Google to redeem cross-device BSTX invite tokens.'
        );
        return;
      }

      const { thread, session } = await joinCloudRoomByInviteCode({
        inviteCode: trimmed,
        displayName: currentUserName,
        handle: currentUserHandle,
        identity: relayIdentityRef.current,
      });

      sessionMapRef.current.set(thread.id, session);
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
      setSelectedThreadId(thread.id);
      setActiveView('transcripts');
      notify('success', 'Joined zero-knowledge cloud room', `Connected to ${thread.title}.`);
    },
    [threads, googleUser, currentUserName, currentUserHandle, notify]
  );

  const handleAddContact = useCallback(
    (contact: Contact) => {
      setContacts((prev) => [contact, ...prev]);
      notify('success', 'Contact added', `${contact.name} (${contact.handle}) saved in memory.`);
    },
    [notify]
  );

  const handleDeleteContact = useCallback(
    (id: string) => {
      setContacts((prev) => prev.filter((c) => c.id !== id));
      notify('info', 'Contact removed');
    },
    [notify]
  );

  const handleToggleVerifyContact = useCallback(
    (id: string) => {
      setContacts((prev) =>
        prev.map((c) => (c.id === id ? { ...c, verified: !c.verified } : c))
      );
      notify('info', 'Verification state updated');
    },
    [notify]
  );

  const handleStartDirectChat = useCallback(
    async (contact: Contact) => {
      const existing = threads.find(
        (t) =>
          t.channelType === 'direct' &&
          !t.isCloudRoom &&
          t.participantContactIds?.includes(contact.id)
      );
      if (existing) {
        setSelectedThreadId(existing.id);
        setActiveView('transcripts');
        return;
      }
      await handleCreateThread({
        title: contact.name,
        channelType: 'direct',
        contactIds: [contact.id],
      });
    },
    [threads, handleCreateThread]
  );

  const handleJumpToMessage = useCallback((threadId: string, messageId: string) => {
    setSelectedThreadId(threadId);
    setHighlightedMessageId(messageId);
    setActiveView('transcripts');
    setShowGlobalSearch(false);
    window.setTimeout(() => {
      setHighlightedMessageId((curr) => (curr === messageId ? null : curr));
    }, 3500);
  }, []);

  const handleLockWorkspace = useCallback(() => {
    setMobileMenuOpen(false);
    if (!account) {
      setShowOnboarding(true);
      notify(
        'info',
        'Set up Biometric / Passkey or Passphrase login',
        'Register Face ID, Fingerprint, Passkey, or a passphrase to enable the Lock Screen.'
      );
      return;
    }
    setIsLocked(true);
  }, [account, notify]);

  const handleImportParsed = useCallback(
    (result: ParsedImportResult, sourceName: string) => {
      for (const item of result.blobs) {
        blobMapRef.current.set(item.id, item.blob);
      }
      setBlobVersion((v) => v + 1);

      if (result.threads.length > 0) {
        setThreads((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          return [...result.threads.filter((t) => !existingIds.has(t.id)), ...prev];
        });
        setSelectedThreadId(result.threads[0].id);
      }
      if (result.messages.length > 0) {
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          return [...prev, ...result.messages.filter((m) => !existingIds.has(m.id))];
        });
      }
      if (result.attachments.length > 0) {
        setAttachments((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          return [...result.attachments.filter((a) => !existingIds.has(a.id)), ...prev];
        });
      }

      notify(
        'success',
        `Imported ${sourceName}`,
        `${result.threads.length} threads, ${result.messages.length} messages, ${result.attachments.length} files.`
      );
    },
    [notify]
  );

  const handleRestoreBackup = useCallback(
    async (data: DecryptedBackupData) => {
      if (data.header.includeChats) {
        sessionMapRef.current.clear();
        setThreads(data.threads);
        setMessages(data.messages);
        if (data.contacts && data.contacts.length > 0) {
          setContacts(data.contacts);
        }
      }

      if (data.header.includeMedia) {
        blobMapRef.current.clear();
        for (const item of data.blobs) {
          blobMapRef.current.set(item.id, item.blob);
        }
        setAttachments(data.attachments);
        setBlobVersion((v) => v + 1);
      }

      if (data.header.includeWorkspace) {
        if (data.selectedThreadId) {
          setSelectedThreadId(data.selectedThreadId);
        } else if (data.threads[0]) {
          setSelectedThreadId(data.threads[0].id);
        }
        if (data.themeColors) {
          setThemeColors(data.themeColors);
          setActivePresetId(data.themePresetId ?? null);
          applyThemeToDocument(data.themeColors);
        }
      }

      notify(
        'success',
        'Encrypted vault restored',
        `${data.threads.length} threads and ${data.attachments.length} files decrypted into memory.`
      );
      setActiveView('transcripts');
    },
    [notify]
  );

  const handleApplyPreset = useCallback((presetId: string) => {
    const found = THEME_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setThemeColors(found.colors);
    applyThemeToDocument(found.colors);
  }, []);

  const handleUpdateColors = useCallback((colors: AppThemeColors) => {
    setActivePresetId(null);
    setThemeColors(colors);
    applyThemeToDocument(colors);
  }, []);

  const handleUpdateFont = useCallback((pref: FontPreference) => {
    setFontPref(pref);
    applyFontPreference(pref, true);
  }, []);

  const handleDeleteAttachment = useCallback(
    (id: string) => {
      blobMapRef.current.delete(id);
      setAttachments((prev) => prev.filter((a) => a.id !== id));
      setBlobVersion((v) => v + 1);
      notify('info', 'Attachment purged from RAM');
    },
    [notify]
  );

  const handleWipeSession = useCallback(() => {
    blobMapRef.current.clear();
    sessionMapRef.current.clear();
    setThreads([]);
    setMessages([]);
    setAttachments([]);
    setSelectedThreadId(null);
    setBlobVersion((v) => v + 1);
    setMobileMenuOpen(false);
    notify('warning', 'Memory workspace wiped', 'All in-RAM threads, keys, and blobs cleared.');
  }, [notify]);

  const handleClearLocalAccount = useCallback(() => {
    clearLocalAccount();
    clearAllLocalStorageData();
    clearDisplayDensityPreference();
    const defaultFont = { fontFamily: FONT_OPTIONS[0].value, fontSizePx: 14 };
    setFontPref(defaultFont);
    applyFontPreference(defaultFont, false);
    setDensityMode('auto');
    setAccount(null);
    setIsLocked(false);
    notify(
      'info',
      'Local device data removed',
      'Cleared local identity lock screen, WebAuthn metadata, and UI preferences from localStorage.'
    );
  }, [notify]);

  const handleDeleteCloudAccount = useCallback(async () => {
    const report = await deleteCloudAccountAndData();
    clearAllLocalStorageData();
    clearDisplayDensityPreference();
    const defaultFont = { fontFamily: FONT_OPTIONS[0].value, fontSizePx: 14 };
    setFontPref(defaultFont);
    applyFontPreference(defaultFont, false);
    setDensityMode('auto');
    setAccount(null);
    setIsLocked(false);
    setGoogleUser(null);
    setDriveAccessToken(null);
    publishedUidRef.current = null;
    blobMapRef.current.clear();
    sessionMapRef.current.clear();
    setThreads([]);
    setMessages([]);
    setAttachments([]);
    setSelectedThreadId(null);
    setBlobVersion((v) => v + 1);
    notify(
      'success',
      'Cloud account & data permanently deleted',
      `Removed profile, ${report.leftRooms} room membership(s), ${report.deletedOwnedRooms} owned room(s), Auth account, and local storage.`
    );
  }, [notify]);

  const backupPayload = useMemo(
    () => ({
      threads,
      messages,
      attachments,
      blobMap: blobMapRef.current,
      selectedThreadId,
      contacts,
      themeColors,
      themePresetId: activePresetId,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [threads, messages, attachments, blobVersion, selectedThreadId, contacts, themeColors, activePresetId]
  );

  const activeViewLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Chats';

  const utilityControls = (
    <div className="space-y-2 border-t border-app-border p-3">
      <button
        type="button"
        onClick={() => {
          setSurfaceMode('website');
          setMobileMenuOpen(false);
        }}
        className="flex w-full items-center gap-2 rounded-lg border border-app-border bg-app-bg px-3 py-2 text-left text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border"
      >
        <Globe className="h-3.5 w-3.5 shrink-0 text-app-accent" />
        <span className="truncate">Website &amp; Downloads</span>
      </button>

      <button
        type="button"
        onClick={() => {
          setShowHelpModal(true);
          setMobileMenuOpen(false);
        }}
        className="flex w-full items-center justify-between rounded-lg border border-app-border bg-app-bg px-3 py-2 text-left text-xs transition-colors hover:border-app-accent-border"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium text-app-ink">
            <Shield className="h-3.5 w-3.5 shrink-0 text-app-accent" />
            <span className="truncate">Privacy Shield</span>
          </div>
          <div className="mt-0.5 truncate font-mono text-[11px] text-app-muted tabular-nums">
            {shield.sessionFingerprint
              ? `P-384 · ${shield.sessionFingerprint.slice(0, 14)}`
              : 'P-384 RAM Session'}
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={() => {
          setShowOnboarding(true);
          setMobileMenuOpen(false);
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-app-muted transition-colors hover:bg-app-subtle hover:text-app-ink"
      >
        {getEnrolledLoginCredentials(account).length > 0 ? (
          <Fingerprint className="h-4 w-4 shrink-0 text-app-accent" />
        ) : (
          <UserCheck className="h-4 w-4 shrink-0 text-app-accent" />
        )}
        <div className="min-w-0">
          <div className="truncate font-medium text-app-ink">{currentUserName}</div>
          <div className="truncate text-[11px] text-app-muted">
            {account
              ? `${account.identifier}${getEnrolledLoginCredentials(account).length > 0 ? ' · Passkey' : ''}${account.twoFaEnabled ? ' · 2FA' : ''}`
              : 'Account & Security'}
          </div>
        </div>
      </button>
    </div>
  );

  const sidebarHeader = (
    <div className="flex h-14 items-center justify-between border-b border-app-border px-5">
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src={BRAND_LOGO_URL}
          alt="Bastonyx Messenger"
          className="h-7 w-7 shrink-0 rounded-md border border-app-accent-border/60 object-cover"
        />
        <span className="truncate font-display text-base font-bold tracking-tight text-app-ink">
          Bastonyx
        </span>
      </div>
      <button
        type="button"
        onClick={() => setMobileMenuOpen(false)}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted hover:bg-app-subtle hover:text-app-ink md:hidden"
        aria-label="Close navigation menu"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );

  const sidebarContent = (
    <>
      <div>
        {sidebarHeader}
        <nav className="space-y-1 p-3" aria-label="Workspace sections">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveView(id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-app-accent-soft text-app-accent'
                    : 'text-app-muted hover:bg-app-subtle hover:text-app-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>
      {utilityControls}
    </>
  );

  if (surfaceMode === 'splash') {
    return (
      <SplashSequence
        key={splashRunKey}
        onComplete={() => {
          setAuthInitialMode(account ? 'login' : 'signup');
          setSurfaceMode('auth');
        }}
      />
    );
  }

  if (surfaceMode === 'auth') {
    return (
      <AuthPage
        existingAccount={account}
        initialMode={authInitialMode}
        onAuthSuccess={(record) => {
          setAccount(record);
          setIsLocked(false);
          setSurfaceMode('app');
          notify('success', `Welcome, ${record.displayName}`);
        }}
        onGoogleSignIn={async () => {
          try {
            const { user, accessToken } = await signInWithGoogleWorkspace();
            setGoogleUser(user);
            setDriveAccessToken(accessToken);
            setIsLocked(false);
            setSurfaceMode('app');
            notify(
              'success',
              'Signed in with Google',
              `Welcome, ${user.displayName ?? user.email ?? 'Google Account'}.`
            );
            return true;
          } catch {
            return false;
          }
        }}
        onExploreWebsite={(scrollToDownload) => {
          setSurfaceMode('website');
          if (scrollToDownload) {
            window.setTimeout(() => {
              document.getElementById('download')?.scrollIntoView({ behavior: 'smooth' });
            }, 80);
          }
        }}
      />
    );
  }

  if (surfaceMode === 'website') {
    return (
      <WebsiteHome
        onLaunchApp={() => {
          setAuthInitialMode(account ? 'login' : 'signup');
          setSurfaceMode('auth');
        }}
        onOpenPasskeyLogin={() => {
          setAuthInitialMode('signup');
          setSurfaceMode('auth');
        }}
        onReplayIntro={() => {
          setSplashRunKey((k) => k + 1);
          setSurfaceMode('splash');
        }}
      />
    );
  }

  return (
    <div className="h-app-viewport flex w-full overflow-hidden bg-app-bg text-app-ink">
      {/* Desktop & Tablet Left Workspace Sidebar (width auto-scaled to display) */}
      <aside className="pt-safe pb-safe hidden w-[var(--app-sidebar-w,15rem)] shrink-0 flex-col justify-between border-r border-app-border bg-app-surface md:flex">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Menu (secondary controls only; primary tabs live in bottom bar) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="pt-safe pb-safe relative z-10 flex w-72 max-w-[82vw] flex-col justify-between border-r border-app-border bg-app-surface shadow-2xl">
            {sidebarHeader}
            <div className="flex-1" />
            {utilityControls}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header Bar — clean single heading + contextual actions */}
        <header className="pt-safe px-safe flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-app-border bg-app-surface px-3.5 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-ink hover:border-app-accent-border md:hidden"
              aria-label="Open account and privacy menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <img
              src={BRAND_LOGO_URL}
              alt=""
              className="h-6 w-6 shrink-0 rounded-md border border-app-accent-border/50 object-cover md:hidden"
            />
            <span className="truncate font-semibold text-app-ink">{activeViewLabel}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGlobalSearch(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border whitespace-nowrap shrink-0"
              title="Search all decrypted messages (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-app-muted" />
              <span className="hidden sm:inline">Search</span>
            </button>

            {account && (
              <button
                type="button"
                onClick={handleLockWorkspace}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border whitespace-nowrap shrink-0"
                title="Lock workspace (Biometric / Passkey / Passphrase)"
              >
                <Lock className="h-3.5 w-3.5 text-app-accent" />
                <span className="hidden sm:inline">Lock</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleWipeSession}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 text-xs font-medium text-app-ink transition-colors hover:border-red-500/50 hover:text-red-400 whitespace-nowrap shrink-0"
              title="Clear all active messages, keys, and attachments from this session"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear Session</span>
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="min-h-0 flex-1 overflow-hidden">
          {activeView === 'transcripts' && (
            <TranscriptsView
              threads={threads}
              messages={messages}
              attachments={attachments}
              blobMap={blobMapRef.current}
              contacts={contacts}
              selectedThreadId={selectedThreadId}
              highlightedMessageId={highlightedMessageId}
              burnSeconds={burnSeconds}
              nowMs={nowMs}
              currentUserName={currentUserName}
              isCloudSignedIn={Boolean(googleUser)}
              onSelectThread={setSelectedThreadId}
              onBurnSecondsChange={setBurnSeconds}
              onSendMessage={handleSendMessage}
              onBurnMessageNow={handleBurnMessageNow}
              onRotateThreadKey={handleRotateThreadKey}
              onCreateThread={handleCreateThread}
              onNotify={notify}
            />
          )}

          {activeView === 'contacts' && (
            <ContactsView
              contacts={contacts}
              isCloudSignedIn={Boolean(googleUser)}
              onAddContact={handleAddContact}
              onDeleteContact={handleDeleteContact}
              onToggleVerifyContact={handleToggleVerifyContact}
              onStartDirectChat={handleStartDirectChat}
              onRedeemInviteCode={handleRedeemInviteCode}
              onNotify={notify}
            />
          )}

          {activeView === 'files' && (
            <FilesView
              attachments={attachments}
              blobMap={blobMapRef.current}
              onDeleteAttachment={handleDeleteAttachment}
              onNavigateImport={() => setActiveView('import')}
            />
          )}

          {activeView === 'import' && (
            <ImportView onImportParsed={handleImportParsed} onNotify={notify} />
          )}

          {activeView === 'backup' && (
            <BackupView
              payload={backupPayload}
              googleUser={googleUser}
              driveAccessToken={driveAccessToken}
              onSignInGoogle={handleSignInGoogle}
              onSignOutGoogle={handleSignOutGoogle}
              onRestoreBackup={handleRestoreBackup}
              onNotify={notify}
            />
          )}

          {activeView === 'themes' && (
            <ThemesView
              themeColors={themeColors}
              activePresetId={activePresetId}
              fontPref={fontPref}
              display={display}
              onApplyPreset={handleApplyPreset}
              onUpdateColors={handleUpdateColors}
              onUpdateFont={handleUpdateFont}
              onUpdateDensity={handleUpdateDensity}
            />
          )}
        </main>

        {/* Compact Mobile Bottom Tab Bar (< md, auto-hides when soft keyboard is open or in short landscape) */}
        {!display.keyboardOpen && !display.isShortLandscape && (
          <nav
            className="pb-safe px-safe grid min-h-14 shrink-0 grid-cols-6 border-t border-app-border bg-app-surface md:hidden"
            aria-label="Mobile workspace navigation"
          >
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
                  className={`flex min-h-12 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium transition-colors ${
                    active ? 'text-app-accent' : 'text-app-muted hover:text-app-ink'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="max-w-full truncate px-0.5">{label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Passphrase + 2FA Lock Screen */}
      {isLocked && account && (
        <LockScreen
          account={account}
          onUnlock={(updated) => {
            if (updated) setAccount(updated);
            setIsLocked(false);
            notify('success', 'Workspace unlocked');
          }}
        />
      )}

      {/* Tab-Switch Privacy Blur Curtain */}
      {isBlurred && !isLocked && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-app-bg/92 p-6 text-center backdrop-blur-md"
          onClick={() => setIsBlurred(false)}
        >
          <img
            src={BRAND_LOGO_URL}
            alt="Bastonyx Messenger"
            className="h-24 w-24 rounded-2xl border border-app-accent-border/80 object-cover shadow-[0_0_32px_rgba(56,189,248,0.25)]"
          />
          <h2 className="mt-4 text-lg font-semibold text-app-ink">Privacy Curtain Active</h2>
          <p className="mt-1 max-w-sm text-sm text-app-muted">
            Workspace masked while the tab was inactive. Click anywhere to resume your session.
          </p>
          <button
            type="button"
            onClick={() => setIsBlurred(false)}
            className="mt-5 rounded-lg bg-app-btn px-5 py-2.5 text-xs font-semibold text-app-btn-fg"
          >
            Resume Workspace
          </button>
        </div>
      )}

      {/* Global Encrypted Search Modal */}
      {showGlobalSearch && (
        <GlobalSearchModal
          threads={threads}
          messages={messages}
          onJumpToMessage={handleJumpToMessage}
          onClose={() => setShowGlobalSearch(false)}
        />
      )}

      {/* Optional Account / Onboarding Flow */}
      {showOnboarding && (
        <OnboardingFlow
          existingAccount={account}
          onComplete={(rec) => {
            setAccount(rec);
            notify('success', 'Identity saved', `${rec.displayName} verified locally.`);
          }}
          onClose={() => setShowOnboarding(false)}
        />
      )}

      {/* Privacy Shield, Account Deletion, FAQ & Legal Modal */}
      {showHelpModal && (
        <HelpAboutModal
          shield={shield}
          account={account}
          googleUser={googleUser}
          privacyBlurEnabled={privacyBlurEnabled}
          onTogglePrivacyBlur={setPrivacyBlurEnabled}
          onRotateShield={() => {
            void handleRotateSessionIdentity();
          }}
          onOpenAccountSetup={() => setShowOnboarding(true)}
          onUpdateAccount={(updated) => {
            saveLocalAccount(updated);
            setAccount(updated);
          }}
          onClearLocalAccount={handleClearLocalAccount}
          onDeleteCloudAccount={handleDeleteCloudAccount}
          onClose={() => setShowHelpModal(false)}
        />
      )}

      {/* Offline Status Indicator */}
      <OfflineIndicator />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed right-4 bottom-16 z-40 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 md:right-5 md:bottom-5">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-app-border bg-app-surface px-4 py-3 text-xs shadow-lg"
            >
              <div className="min-w-0">
                <div className="font-semibold text-app-ink">{toast.title}</div>
                {toast.detail && <div className="mt-0.5 text-app-muted">{toast.detail}</div>}
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="shrink-0 text-app-muted hover:text-app-ink"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
