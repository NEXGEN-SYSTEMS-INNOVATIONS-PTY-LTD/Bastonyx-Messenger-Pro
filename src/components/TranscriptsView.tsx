import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  FileText,
  Flame,
  Hash,
  KeyRound,
  Lock,
  Mic,
  Paperclip,
  Phone,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { BURN_TIMER_PRESETS, formatCountdown } from '../lib/autonomousShield';
import { createEncryptedChatInvite } from '../lib/e2ee';
import { formatBytes, formatShortDateTime } from '../lib/format';
import type {
  AttachmentFile,
  ChannelType,
  ChatInvite,
  ChatMessage,
  Contact,
  ConversationThread,
} from '../types';
import CryptoAuditDrawer from './CryptoAuditDrawer';
import EncryptedCallBar from './EncryptedCallBar';

interface TranscriptsViewProps {
  threads: ConversationThread[];
  messages: ChatMessage[];
  attachments: AttachmentFile[];
  blobMap: Map<string, Blob>;
  contacts: Contact[];
  selectedThreadId: string | null;
  highlightedMessageId?: string | null;
  burnSeconds: number;
  nowMs: number;
  currentUserName: string;
  isCloudSignedIn: boolean;
  onSelectThread: (threadId: string) => void;
  onBurnSecondsChange: (seconds: number) => void;
  onSendMessage: (params: {
    threadId: string;
    body: string;
    files?: File[];
    replyToId?: string;
    replyPreview?: string;
  }) => Promise<void>;
  onBurnMessageNow: (message: ChatMessage) => Promise<void>;
  onRotateThreadKey: (threadId: string) => Promise<void>;
  onCreateThread: (params: {
    title: string;
    channelType: ChannelType;
    contactIds: string[];
    invite?: ChatInvite;
    isCloudRoom?: boolean;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

function AudioBlobPlayer({ blob, label }: { blob: Blob; label: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  if (!url) return null;
  return (
    <div className="mt-2 rounded-lg border border-app-border bg-app-bg p-2.5">
      <div className="mb-1.5 text-xs text-app-muted">{label}</div>
      <audio controls src={url} className="h-8 w-full max-w-xs" />
    </div>
  );
}

export default function TranscriptsView({
  threads,
  messages,
  attachments,
  blobMap,
  contacts,
  selectedThreadId,
  highlightedMessageId,
  burnSeconds,
  nowMs,
  currentUserName,
  isCloudSignedIn,
  onSelectThread,
  onBurnSecondsChange,
  onSendMessage,
  onBurnMessageNow,
  onRotateThreadKey,
  onCreateThread,
  onNotify,
}: TranscriptsViewProps) {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | ChannelType>('all');
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [showKeyDetails, setShowKeyDetails] = useState(false);
  const [copiedInviteThreadId, setCopiedInviteThreadId] = useState<string | null>(null);
  const [inspectedMessage, setInspectedMessage] = useState<ChatMessage | null>(null);
  const [activeCall, setActiveCall] = useState<{ threadId: string; mode: 'voice' | 'video' } | null>(
    null
  );

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  // New chat modal state
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatType, setNewChatType] = useState<ChannelType>('direct');
  const [newChatTitle, setNewChatTitle] = useState('');
  const [newChatCloud, setNewChatCloud] = useState(false);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [inviteRecipient, setInviteRecipient] = useState('');
  const [generatedInvite, setGeneratedInvite] = useState<ChatInvite | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads
      .filter((t) => (channelFilter === 'all' ? true : t.channelType === channelFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.participants.some((p) => p.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }, [threads, channelFilter, search]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? filteredThreads[0] ?? null,
    [threads, selectedThreadId, filteredThreads]
  );

  const threadMessages = useMemo(() => {
    if (!activeThread) return [];
    return messages
      .filter((m) => m.threadId === activeThread.id)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }, [messages, activeThread]);

  const messageById = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of threadMessages) map.set(m.id, m);
    return map;
  }, [threadMessages]);

  const attachmentMap = useMemo(() => {
    const map = new Map<string, AttachmentFile>();
    for (const att of attachments) {
      map.set(att.id, att);
    }
    return map;
  }, [attachments]);

  useEffect(() => {
    if (highlightedMessageId) {
      setMobileShowChat(true);
      const el = document.getElementById(`msg-${highlightedMessageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length, activeThread?.id, highlightedMessageId]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const handleSelectThreadItem = (id: string) => {
    onSelectThread(id);
    setMobileShowChat(true);
    setReplyTarget(null);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeThread) return;
    if (!draft.trim() && stagedFiles.length === 0) return;

    try {
      setSending(true);
      await onSendMessage({
        threadId: activeThread.id,
        body: draft.trim(),
        files: stagedFiles.length > 0 ? stagedFiles : undefined,
        replyToId: replyTarget?.id,
        replyPreview: replyTarget
          ? `${replyTarget.senderName}: ${replyTarget.body.slice(0, 90)}`
          : undefined,
      });
      setDraft('');
      setStagedFiles([]);
      setReplyTarget(null);
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (!activeThread) return;

    if (recording) {
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify(
        'warning',
        'Microphone unavailable',
        'Voice recording requires MediaRecorder and microphone access in this browser.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      setRecordingSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;
        const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
        const voiceFile = new File([blob], `voice-note-${Date.now()}.${ext}`, {
          type: blob.type,
        });
        await onSendMessage({
          threadId: activeThread.id,
          body: 'Encrypted voice note',
          files: [voiceFile],
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch {
      onNotify(
        'warning',
        'Microphone permission denied',
        'Allow microphone access in your browser to record encrypted voice notes.'
      );
    }
  };

  const handleGenerateInvite = () => {
    const label = inviteRecipient.trim() || 'External Contact';
    const invite = createEncryptedChatInvite({
      recipientLabel: label,
      targetChannelType: newChatType === 'group' ? 'group' : 'direct',
    });
    setGeneratedInvite(invite);
    setCopiedCode(false);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenContacts = contacts.filter((c) => selectedContactIds.includes(c.id));
    const computedTitle =
      newChatTitle.trim() ||
      (chosenContacts.length > 0
        ? chosenContacts.map((c) => c.name).join(', ')
        : inviteRecipient.trim() || 'Encrypted Thread');

    await onCreateThread({
      title: computedTitle,
      channelType: newChatType,
      contactIds: selectedContactIds,
      invite: generatedInvite ?? undefined,
      isCloudRoom: newChatCloud && isCloudSignedIn,
    });

    setShowNewChat(false);
    setNewChatTitle('');
    setNewChatCloud(false);
    setSelectedContactIds([]);
    setInviteRecipient('');
    setGeneratedInvite(null);
    setMobileShowChat(true);
  };

  const handleRotateKey = async () => {
    if (!activeThread || rotating) return;
    setRotating(true);
    try {
      await onRotateThreadKey(activeThread.id);
    } finally {
      setRotating(false);
    }
  };

  const channelTypeLabel = (type: ChannelType) => {
    if (type === 'group') return 'Group';
    if (type === 'channel') return 'Channel';
    return 'Direct';
  };

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Threads List Column (visible on mobile when mobileShowChat is false) */}
      <section
        className={`${
          mobileShowChat ? 'hidden md:flex' : 'flex'
        } w-full shrink-0 flex-col border-r border-app-border bg-app-surface md:w-[var(--app-thread-list-w,20rem)]`}
      >
        <div className="border-b border-app-border p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-app-ink">Encrypted Chats</h2>
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-3 py-1.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Chat
            </button>
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-app-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter threads or people..."
              className="w-full rounded-lg border border-app-border bg-app-bg py-2 pr-3 pl-9 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
            />
          </div>

          <div className="mt-3 grid grid-cols-4 gap-1 rounded-lg bg-app-bg p-1">
            {(['all', 'direct', 'group', 'channel'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setChannelFilter(tab)}
                className={`rounded-md py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  channelFilter === tab
                    ? 'bg-app-surface text-app-ink'
                    : 'text-app-muted hover:text-app-ink'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 divide-y divide-app-border overflow-y-auto">
          {filteredThreads.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm text-app-muted">No matching encrypted threads.</p>
              <button
                type="button"
                onClick={() => setShowNewChat(true)}
                className="mt-3 rounded-lg border border-app-border px-3.5 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
              >
                Start Encrypted Thread
              </button>
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const selected = activeThread?.id === thread.id;
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => handleSelectThreadItem(thread.id)}
                  className={`flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors ${
                    selected ? 'bg-app-accent-soft' : 'hover:bg-app-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold ${
                        selected ? 'text-app-accent' : 'text-app-ink'
                      }`}
                    >
                      {thread.isCloudRoom && <Cloud className="h-3.5 w-3.5 shrink-0 text-app-accent" />}
                      <span className="truncate">{thread.title}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-app-muted tabular-nums">
                      {formatShortDateTime(thread.lastMessageAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-app-muted">
                    <span>{thread.isCloudRoom ? 'Cloud Relay' : channelTypeLabel(thread.channelType)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{thread.messageCount} msgs</span>
                    {thread.encryption && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          E{thread.encryption.keyEpoch}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Active Conversation Viewport (responsive on mobile!) */}
      <section
        className={`${
          mobileShowChat ? 'flex' : 'hidden md:flex'
        } min-w-0 flex-1 flex-col bg-app-bg`}
      >
        {activeThread ? (
          <>
            {/* Thread Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-border bg-app-surface px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileShowChat(false)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-ink md:hidden"
                  aria-label="Back to chat list"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {activeThread.isCloudRoom ? (
                      <Cloud className="h-4 w-4 shrink-0 text-app-accent" />
                    ) : activeThread.channelType === 'channel' ? (
                      <Hash className="h-4 w-4 shrink-0 text-app-accent" />
                    ) : activeThread.channelType === 'group' ? (
                      <Users className="h-4 w-4 shrink-0 text-app-accent" />
                    ) : (
                      <Lock className="h-4 w-4 shrink-0 text-app-accent" />
                    )}
                    <h3 className="truncate text-sm font-semibold text-app-ink sm:text-base">
                      {activeThread.title}
                    </h3>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-app-muted">
                    <span className="truncate">{activeThread.participants.join(', ')}</span>
                    {activeThread.inviteCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(activeThread.inviteCode!);
                            setCopiedInviteThreadId(activeThread.id);
                            window.setTimeout(() => setCopiedInviteThreadId(null), 1600);
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-app-accent hover:underline"
                        >
                          {copiedInviteThreadId === activeThread.id ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Invite {activeThread.inviteCode}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setShowKeyDetails((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3 ${
                    showKeyDetails
                      ? 'border-app-accent-border bg-app-accent-soft text-app-accent'
                      : 'border-app-border bg-app-bg text-app-ink hover:border-app-accent-border'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Safety Number</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall((prev) =>
                      prev?.threadId === activeThread.id && prev.mode === 'voice'
                        ? null
                        : { threadId: activeThread.id, mode: 'voice' }
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-2.5 text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border whitespace-nowrap shrink-0 sm:px-3"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Voice</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveCall((prev) =>
                      prev?.threadId === activeThread.id && prev.mode === 'video'
                        ? null
                        : { threadId: activeThread.id, mode: 'video' }
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-2.5 text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border whitespace-nowrap shrink-0 sm:px-3"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Video</span>
                </button>
              </div>
            </div>

            {/* Active Encrypted Call Bar */}
            {activeCall && activeCall.threadId === activeThread.id && (
              <EncryptedCallBar
                threadId={activeThread.id}
                threadTitle={activeThread.title}
                isCloudRoom={activeThread.isCloudRoom}
                callerName={currentUserName}
                mode={activeCall.mode}
                safetyNumber={activeThread.encryption?.safetyNumber ?? '7F4A · 92C1 · 88E0'}
                onEndCall={() => setActiveCall(null)}
              />
            )}

            {/* Safety Number & Key Epoch Drawer */}
            {showKeyDetails && activeThread.encryption && (
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-app-border bg-app-subtle px-5 py-3 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-medium text-app-ink">
                    <KeyRound className="h-3.5 w-3.5 text-app-accent" />
                    <span>SHA-384 Thread Safety Number</span>
                    <span className="text-app-muted">·</span>
                    <span className="font-mono text-app-muted tabular-nums">
                      Epoch {activeThread.encryption.keyEpoch}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-app-accent tabular-nums">
                    {activeThread.encryption.safetyNumber}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={rotating}
                  onClick={() => void handleRotateKey()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rotating ? 'animate-spin' : ''}`} />
                  {rotating ? 'Rotating P-384...' : 'Rotate Session Keys'}
                </button>
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
              {threadMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Lock className="h-7 w-7 text-app-muted" />
                  <p className="mt-3 text-sm font-medium text-app-ink">
                    {activeThread.isCloudRoom
                      ? 'Cloud Encrypted Relay Room Ready'
                      : 'CNSA P-384 session ready'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-app-muted">
                    {activeThread.isCloudRoom
                      ? 'Share this room’s invite code from the header. Only AES-256-GCM ciphertext packets are relayed through Firestore.'
                      : 'Messages sent here are encrypted with AES-256-GCM, signed with ECDSA P-384, and scrubbed when their burn timer expires.'}
                  </p>
                </div>
              ) : (
                threadMessages.map((msg) => {
                  const isSelf = msg.senderName === currentUserName || msg.senderHandle === '@you';
                  const remainingSec = msg.expiresAt
                    ? Math.max(0, Math.ceil((msg.expiresAt - nowMs) / 1000))
                    : null;
                  const referenced = msg.replyToId ? messageById.get(msg.replyToId) : undefined;
                  const replyText =
                    msg.replyPreview ||
                    (referenced ? `${referenced.senderName}: ${referenced.body.slice(0, 90)}` : null);
                  const isHighlighted = highlightedMessageId === msg.id;

                  if (msg.isSystem) {
                    return (
                      <div key={msg.id} className="py-1 text-center text-xs text-app-muted">
                        <span>{msg.body}</span>
                        <span className="mx-2" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatShortDateTime(msg.timestamp)}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      id={`msg-${msg.id}`}
                      className={`group flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-app-muted">
                        <span className="font-medium text-app-ink">{msg.senderName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatShortDateTime(msg.timestamp)}
                        </span>
                        {remainingSec !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-amber-400 tabular-nums">
                              <Flame className="h-3 w-3" />
                              {formatCountdown(remainingSec)}
                            </span>
                          </>
                        )}
                      </div>

                      <div
                        className={`max-w-2xl rounded-xl border px-4 py-3 transition-colors ${
                          isHighlighted
                            ? 'border-app-accent ring-1 ring-[var(--theme-accent)]'
                            : isSelf
                              ? 'border-app-accent-border bg-app-accent-soft text-app-ink'
                              : 'border-app-border bg-app-surface text-app-ink'
                        }`}
                      >
                        {replyText && (
                          <div className="mb-2 rounded-md border border-app-border bg-app-bg/70 px-2.5 py-1.5 text-xs text-app-muted">
                            <span className="font-medium text-app-accent">Replying to: </span>
                            <span className="truncate">{replyText}</span>
                          </div>
                        )}

                        {msg.body && (
                          <p
                            className="leading-relaxed whitespace-pre-wrap break-words"
                            style={{ fontSize: 'var(--app-msg-size, 14px)' }}
                          >
                            {msg.body}
                          </p>
                        )}

                        {msg.attachmentIds.length > 0 && (
                          <div className="mt-2 space-y-2">
                            {msg.attachmentIds.map((attId) => {
                              const att = attachmentMap.get(attId);
                              const blob = blobMap.get(attId);
                              if (!att) return null;
                              if (att.category === 'audio' && blob) {
                                return (
                                  <AudioBlobPlayer
                                    key={att.id}
                                    blob={blob}
                                    label={`${att.name} · ${formatBytes(att.sizeBytes)}`}
                                  />
                                );
                              }
                              return (
                                <div
                                  key={att.id}
                                  className="flex items-center gap-2.5 rounded-lg border border-app-border bg-app-bg px-3 py-2 text-xs"
                                >
                                  <FileText className="h-4 w-4 shrink-0 text-app-accent" />
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate font-medium text-app-ink">
                                      {att.name}
                                    </div>
                                    <div className="font-mono text-[11px] text-app-muted tabular-nums">
                                      {formatBytes(att.sizeBytes)} · {att.category}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Crypto footer + Message Actions */}
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-app-border/60 pt-2">
                          <div className="flex items-center gap-2 font-mono text-[10px] text-app-muted tabular-nums">
                            {msg.e2ee ? (
                              <>
                                <span>{msg.e2ee.cipher}</span>
                                <span aria-hidden="true">·</span>
                                <span>IV {msg.e2ee.ivHex.slice(0, 8)}</span>
                                {msg.e2ee.signedP384 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>P-384</span>
                                  </>
                                )}
                              </>
                            ) : (
                              <span>Imported</span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-[11px] text-app-muted">
                            <button
                              type="button"
                              onClick={() => setReplyTarget(msg)}
                              className="inline-flex items-center gap-1 hover:text-app-ink"
                              title="Reply to message"
                            >
                              <Reply className="h-3 w-3" />
                              Reply
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(msg.body);
                                onNotify('info', 'Message copied');
                              }}
                              className="inline-flex items-center gap-1 hover:text-app-ink"
                              title="Copy text"
                            >
                              <Copy className="h-3 w-3" />
                              Copy
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectedMessage(msg)}
                              className="inline-flex items-center gap-1 hover:text-app-accent"
                              title="Inspect ciphertext & P-384 signature"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              Audit
                            </button>
                            <button
                              type="button"
                              onClick={() => void onBurnMessageNow(msg)}
                              className="inline-flex items-center gap-1 hover:text-red-400"
                              title="Burn message now"
                            >
                              <Trash2 className="h-3 w-3" />
                              Burn
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer & Burn Timer Bar */}
            <form
              onSubmit={(e) => void handleSend(e)}
              className="border-t border-app-border bg-app-surface px-4 py-3 sm:px-5"
            >
              {replyTarget && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-app-accent-border bg-app-accent-soft px-3 py-1.5 text-xs">
                  <div className="min-w-0 truncate text-app-ink">
                    <span className="font-semibold text-app-accent">
                      Replying to {replyTarget.senderName}:{' '}
                    </span>
                    <span className="text-app-muted">{replyTarget.body}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    className="shrink-0 text-app-muted hover:text-app-ink"
                    aria-label="Cancel reply"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-app-muted">
                  <Flame className="h-3.5 w-3.5 text-amber-400" />
                  <span>Burn timer:</span>
                  <div className="flex items-center gap-1 rounded-lg bg-app-bg p-0.5">
                    {BURN_TIMER_PRESETS.map((preset) => (
                      <button
                        key={preset.seconds}
                        type="button"
                        onClick={() => onBurnSecondsChange(preset.seconds)}
                        className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors tabular-nums ${
                          burnSeconds === preset.seconds
                            ? 'bg-app-surface font-semibold text-app-accent'
                            : 'text-app-muted hover:text-app-ink'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                {recording && (
                  <span className="font-mono text-xs font-medium text-red-400 tabular-nums">
                    Recording voice note {formatCountdown(recordingSec)}
                  </span>
                )}
              </div>

              {stagedFiles.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-2">
                  {stagedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-app-border bg-app-bg px-2.5 py-1 text-xs text-app-ink"
                    >
                      <span className="max-w-44 truncate">{file.name}</span>
                      <span className="font-mono text-[11px] text-app-muted tabular-nums">
                        {formatBytes(file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-app-muted hover:text-app-ink"
                        aria-label={`Remove ${file.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    if (list.length > 0) {
                      setStagedFiles((prev) => [...prev, ...list]);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-muted transition-colors hover:border-app-accent-border hover:text-app-ink"
                  aria-label="Attach file"
                  title="Attach file to memory vault"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleVoiceRecording()}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                    recording
                      ? 'border-red-500/50 bg-red-500/15 text-red-400'
                      : 'border-app-border bg-app-bg text-app-muted hover:border-app-accent-border hover:text-app-ink'
                  }`}
                  aria-label={recording ? 'Stop recording voice note' : 'Record voice note'}
                  title={recording ? 'Stop & send voice note' : 'Record encrypted voice note'}
                >
                  {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Message ${activeThread.title}...`}
                  className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || (!draft.trim() && stagedFiles.length === 0)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-app-btn px-4 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Lock className="h-8 w-8 text-app-muted" />
            <h3 className="mt-3 text-base font-semibold text-app-ink">Select or start a chat</h3>
            <p className="mt-1 text-sm text-app-muted">
              All conversations remain encrypted with CNSA-aligned P-384 + AES-256-GCM.
            </p>
          </div>
        )}
      </section>

      {/* Real-Time Cryptographic Audit Drawer */}
      {inspectedMessage && (
        <CryptoAuditDrawer
          message={inspectedMessage}
          safetyNumber={activeThread?.encryption?.safetyNumber}
          onClose={() => setInspectedMessage(null)}
        />
      )}

      {/* New Encrypted Chat Modal */}
      {showNewChat && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-chat-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-app-border bg-app-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-app-border px-6 py-4">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-app-accent" />
                <h3 id="new-chat-title" className="text-base font-semibold text-app-ink">
                  New Encrypted Conversation
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted hover:bg-app-subtle hover:text-app-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4 p-6">
              <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-app-border bg-app-bg p-1">
                {(['direct', 'group', 'channel'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setNewChatType(type)}
                    className={`rounded-md py-1.5 text-xs font-medium capitalize transition-colors ${
                      newChatType === type
                        ? 'bg-app-surface text-app-ink'
                        : 'text-app-muted hover:text-app-ink'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              <label
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3.5 py-2.5 text-xs ${
                  isCloudSignedIn
                    ? 'border-app-accent-border bg-app-accent-soft'
                    : 'border-app-border bg-app-bg opacity-60'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-app-ink">
                    <Cloud className="h-3.5 w-3.5 text-app-accent" />
                    <span>Multi-Device Cloud Encrypted Relay</span>
                  </div>
                  <div className="mt-0.5 text-app-muted">
                    {isCloudSignedIn
                      ? 'Syncs AES-256-GCM ciphertext packets live via Firestore with a shareable BSTX invite code.'
                      : 'Sign in with Google first to enable multi-device cloud rooms.'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={!isCloudSignedIn}
                  checked={newChatCloud && isCloudSignedIn}
                  onChange={(e) => setNewChatCloud(e.target.checked)}
                  className="h-4 w-4 accent-[var(--theme-accent)]"
                />
              </label>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-app-muted">
                  Conversation Title
                </label>
                <input
                  type="text"
                  value={newChatTitle}
                  onChange={(e) => setNewChatTitle(e.target.value)}
                  placeholder="e.g. Incident Response · Sydney"
                  className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                />
              </div>

              {!newChatCloud && (
                <>
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-app-muted">
                      Verified Contacts (ECDH P-384)
                    </span>
                    <div className="max-h-36 divide-y divide-app-border overflow-y-auto rounded-lg border border-app-border bg-app-bg">
                      {contacts.map((contact) => {
                        const checked = selectedContactIds.includes(contact.id);
                        return (
                          <label
                            key={contact.id}
                            className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-app-subtle"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-app-ink">
                                {contact.name}{' '}
                                <span className="font-normal text-app-muted">{contact.handle}</span>
                              </div>
                              <div className="truncate font-mono text-[11px] text-app-muted">
                                {contact.publicKeyFingerprint}
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedContactIds((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== contact.id)
                                    : [...prev, contact.id]
                                )
                              }
                              className="h-4 w-4 accent-[var(--theme-accent)]"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border border-app-border bg-app-bg p-3.5">
                    <div className="text-xs font-medium text-app-ink">
                      Optional Local One-Time Invite Token
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={inviteRecipient}
                        onChange={(e) => setInviteRecipient(e.target.value)}
                        placeholder="Recipient label (optional)"
                        className="flex-1 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleGenerateInvite}
                        className="rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border whitespace-nowrap shrink-0"
                      >
                        Create Invite
                      </button>
                    </div>
                    {generatedInvite && (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-app-accent-border bg-app-accent-soft px-3 py-2">
                        <span className="truncate font-mono text-xs text-app-accent">
                          {generatedInvite.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(generatedInvite.code);
                            setCopiedCode(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-app-ink"
                        >
                          {copiedCode ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedCode ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowNewChat(false)}
                  className="rounded-lg border border-app-border px-4 py-2 text-xs font-medium text-app-muted hover:text-app-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                >
                  {newChatCloud && isCloudSignedIn
                    ? 'Create Cloud Relay Room'
                    : 'Establish P-384 Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
