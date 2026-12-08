import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  FolderOpen,
  Lock,
  MessageSquare,
  Palette,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import BackupView from './components/BackupView';
import FilesView from './components/FilesView';
import HelpAboutModal from './components/HelpAboutModal';
import ImportView from './components/ImportView';
import OnboardingFlow from './components/OnboardingFlow';
import ThemesView from './components/ThemesView';
import TranscriptsView from './components/TranscriptsView';
import {
  applyFontPreference,
  generateLocalVirtualMac,
  generateMaskedNetwork,
  loadFontPreference,
  loadLocalAccount,
  type AutonomousShieldState,
  type FontPreference,
  type LocalAccountRecord,
} from './lib/autonomousShield';
import type { DecryptedBackupData } from './lib/backupCrypto';
import {
  createInitialContacts,
  encryptAndVerifyChatMessage,
  establishThreadEncryptionSession,
  generateIdentityFingerprint,
  type ThreadCryptoSession,
} from './lib/e2ee';
import { classifyAttachment, guessMimeType, type ParsedImportResult } from './lib/importParser';
import {
  DEFAULT_THEME_PRESET,
  THEME_PRESETS,
  applyThemeToDocument,
  type AppThemeColors,
} from './lib/themes';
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
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'import', label: 'Import', icon: Upload },
  { id: 'backup', label: 'Backups', icon: Archive },
  { id: 'themes', label: 'Appearance', icon: Palette },
];

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('transcripts');
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [burnSeconds, setBurnSeconds] = useState<number>(900);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [themeColors, setThemeColors] = useState<AppThemeColors>(DEFAULT_THEME_PRESET.colors);
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_THEME_PRESET.id);
  const [fontPref, setFontPref] = useState<FontPreference>(() => loadFontPreference());

  const [account, setAccount] = useState<LocalAccountRecord | null>(() => loadLocalAccount());
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [privacyBlurEnabled, setPrivacyBlurEnabled] = useState(true);
  const [isBlurred, setIsBlurred] = useState(false);

  const [shield, setShield] = useState<AutonomousShieldState>(() => {
    const net = generateMaskedNetwork();
    return {
      ...net,
      virtualMac: generateLocalVirtualMac(),
      macRotations: 1,
    };
  });

  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [blobVersion, setBlobVersion] = useState(0);

  // Volatile in-memory maps for binary blobs and CryptoKey sessions
  const blobMapRef = useRef<Map<string, Blob>>(new Map());
  const sessionMapRef = useRef<Map<string, ThreadCryptoSession>>(new Map());
  const selfFingerprintRef = useRef<string>('');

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

  // Bootstrap starter in-memory P-384 contacts and encrypted threads
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const [selfFp, initialContacts] = await Promise.all([
        generateIdentityFingerprint(),
        createInitialContacts(),
      ]);
      if (cancelled) return;
      selfFingerprintRef.current = selfFp;
      setContacts(initialContacts);

      const maya = initialContacts[0];
      const devon = initialContacts[1];
      const priya = initialContacts[2];

      const [session1, session2] = await Promise.all([
        establishThreadEncryptionSession({
          threadId: 'thr_maya_direct',
          memberFingerprints: [selfFp, maya.publicKeyFingerprint],
          keyEpoch: 1,
        }),
        establishThreadEncryptionSession({
          threadId: 'thr_secops_group',
          memberFingerprints: [
            selfFp,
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
            'Reminder: this workspace stays strictly in RAM. Use Backups to seal a .bstx vault if you want an offline copy.',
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

  // Autonomous Privacy Shield background IP (90s) & virtual MAC (5m) rotation
  useEffect(() => {
    const ipTimer = window.setInterval(() => {
      setShield((prev) => ({ ...prev, ...generateMaskedNetwork() }));
    }, 90_000);
    const macTimer = window.setInterval(() => {
      setShield((prev) => ({
        ...prev,
        virtualMac: generateLocalVirtualMac(),
        macRotations: prev.macRotations + 1,
      }));
    }, 300_000);
    return () => {
      window.clearInterval(ipTimer);
      window.clearInterval(macTimer);
    };
  }, []);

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

  const ensureThreadSession = useCallback(
    async (thread: ConversationThread): Promise<ThreadCryptoSession> => {
      const existing = sessionMapRef.current.get(thread.id);
      if (existing) return existing;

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

  const currentUserName = account?.displayName || 'You';

  const handleSendMessage = useCallback(
    async (params: { threadId: string; body: string; files?: File[] }) => {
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
      const encrypted = await encryptAndVerifyChatMessage({
        session,
        threadId: thread.id,
        plaintext,
      });

      const msg: ChatMessage = {
        id: `msg_${crypto.randomUUID().slice(0, 10)}`,
        threadId: thread.id,
        senderName: currentUserName,
        senderHandle: '@you',
        timestamp: nowIso,
        body: encrypted.verifiedPlaintext,
        attachmentIds: attIds,
        expiresAt: Date.now() + burnSeconds * 1000,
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
    [threads, ensureThreadSession, currentUserName, burnSeconds]
  );

  const handleRotateThreadKey = useCallback(
    async (threadId: string) => {
      const thread = threads.find((t) => t.id === threadId);
      if (!thread) return;
      const nextEpoch = (thread.encryption?.keyEpoch ?? 1) + 1;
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
      const nowIso = new Date().toISOString();

      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id
            ? { ...t, encryption: rotated.info, lastMessageAt: nowIso }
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
          body: `Rotated ECDH P-384 session keys to Epoch ${nextEpoch}.`,
          attachmentIds: [],
          isSystem: true,
        },
      ]);
      notify('success', 'Session keys rotated', `Thread upgraded to P-384 Epoch ${nextEpoch}.`);
    },
    [threads, contacts, notify]
  );

  const handleCreateThread = useCallback(
    async (params: {
      title: string;
      channelType: ChannelType;
      contactIds: string[];
      invite?: ChatInvite;
    }) => {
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
    [contacts, currentUserName, notify]
  );

  const handleImportParsed = useCallback(
    (result: ParsedImportResult, sourceName: string) => {
      for (const item of result.blobs) {
        blobMapRef.current.set(item.id, item.blob);
      }
      setBlobVersion((v) => v + 1);

      if (result.threads.length > 0) {
        setThreads((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const merged = [...result.threads.filter((t) => !existingIds.has(t.id)), ...prev];
          return merged;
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
    notify('warning', 'Memory workspace wiped', 'All in-RAM threads, keys, and blobs cleared.');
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

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-app-bg text-app-ink">
      {/* Left Workspace Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col justify-between border-r border-app-border bg-app-surface">
        <div>
          <div className="flex h-14 items-center gap-2.5 border-b border-app-border px-5">
            <Lock className="h-4 w-4 shrink-0 text-app-accent" />
            <span className="truncate font-display text-base font-bold tracking-tight text-app-ink">
              Bastonyx
            </span>
          </div>

          <nav className="space-y-1 p-3" aria-label="Workspace sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveView(id)}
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

        {/* Bottom Identity & Privacy Shield Controls */}
        <div className="space-y-2 border-t border-app-border p-3">
          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            className="flex w-full items-center justify-between rounded-lg border border-app-border bg-app-bg px-3 py-2 text-left text-xs transition-colors hover:border-app-accent-border"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-app-ink">
                <Shield className="h-3.5 w-3.5 shrink-0 text-app-accent" />
                <span className="truncate">Privacy Shield</span>
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-app-muted tabular-nums">
                {shield.exitNode} · {shield.maskedIp}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-app-muted transition-colors hover:bg-app-subtle hover:text-app-ink"
          >
            <UserCheck className="h-4 w-4 shrink-0 text-app-accent" />
            <div className="min-w-0">
              <div className="truncate font-medium text-app-ink">{currentUserName}</div>
              <div className="truncate text-[11px] text-app-muted">
                {account ? account.identifier : 'Set up identity & 2FA'}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Header Bar (3-zone contract) */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-app-border bg-app-surface px-6">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-semibold text-app-ink whitespace-nowrap shrink-0">
              Bastonyx Messenger
            </span>
            <span className="text-app-muted" aria-hidden="true">
              /
            </span>
            <span className="truncate text-app-muted">{activeViewLabel}</span>
          </div>

          <div className="hidden items-center gap-4 text-xs text-app-muted lg:flex">
            <span className="whitespace-nowrap">Memory-only vault</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono whitespace-nowrap tabular-nums">
              {threads.length} chats / {attachments.length} files
            </span>
          </div>

          <button
            type="button"
            onClick={handleWipeSession}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3.5 text-xs font-medium text-app-ink transition-colors hover:border-red-500/50 hover:text-red-400 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Wipe RAM
          </button>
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
              burnSeconds={burnSeconds}
              nowMs={nowMs}
              currentUserName={currentUserName}
              onSelectThread={setSelectedThreadId}
              onBurnSecondsChange={setBurnSeconds}
              onSendMessage={handleSendMessage}
              onRotateThreadKey={handleRotateThreadKey}
              onCreateThread={handleCreateThread}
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
              onRestoreBackup={handleRestoreBackup}
              onNotify={notify}
            />
          )}

          {activeView === 'themes' && (
            <ThemesView
              themeColors={themeColors}
              activePresetId={activePresetId}
              fontPref={fontPref}
              onApplyPreset={handleApplyPreset}
              onUpdateColors={handleUpdateColors}
              onUpdateFont={handleUpdateFont}
            />
          )}
        </main>
      </div>

      {/* Tab-Switch Privacy Blur Curtain */}
      {isBlurred && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-app-bg/92 p-6 text-center backdrop-blur-md"
          onClick={() => setIsBlurred(false)}
        >
          <Shield className="h-10 w-10 text-app-accent" />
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

      {/* Privacy Shield, FAQ & About Modal */}
      {showHelpModal && (
        <HelpAboutModal
          shield={shield}
          account={account}
          privacyBlurEnabled={privacyBlurEnabled}
          onTogglePrivacyBlur={setPrivacyBlurEnabled}
          onRotateShield={() => {
            setShield((prev) => ({
              ...generateMaskedNetwork(),
              virtualMac: generateLocalVirtualMac(),
              macRotations: prev.macRotations + 1,
            }));
            notify('info', 'Privacy Shield rotated', 'New blinded relay IP and virtual MAC active.');
          }}
          onOpenAccountSetup={() => setShowOnboarding(true)}
          onClose={() => setShowHelpModal(false)}
        />
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed right-5 bottom-5 z-40 flex w-80 flex-col gap-2">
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
