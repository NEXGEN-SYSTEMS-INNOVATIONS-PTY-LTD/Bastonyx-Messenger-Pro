import JSZip from 'jszip';
import type {
  AttachmentCategory,
  AttachmentFile,
  ChannelType,
  ChatMessage,
  ConversationThread,
} from '../types';

export interface ParsedImportResult {
  threads: ConversationThread[];
  messages: ChatMessage[];
  attachments: AttachmentFile[];
  blobs: Array<{ id: string; blob: Blob }>;
}

export function classifyAttachment(mimeType: string, filename: string): AttachmentCategory {
  const mime = mimeType.toLowerCase();
  const name = filename.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/.test(name)) {
    return 'image';
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/.test(name)) {
    return 'audio';
  }
  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('gzip') ||
    /\.(zip|tar|gz|7z|rar)$/.test(name)
  ) {
    return 'archive';
  }
  if (
    mime.includes('pdf') ||
    mime.includes('text/') ||
    mime.includes('json') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    /\.(pdf|txt|md|json|csv|docx?|xlsx?|pptx?)$/.test(name)
  ) {
    return 'document';
  }
  return 'other';
}

export function guessMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
    json: 'application/json',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    zip: 'application/zip',
  };
  return map[ext] || 'application/octet-stream';
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function normalizeTimestamp(raw: unknown, fallback: string): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return new Date(ms).toISOString();
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallback;
}

function parseJsonExportObject(
  rawJson: unknown,
  fallbackFilename: string
): ParsedImportResult {
  const now = new Date().toISOString();
  const threads: ConversationThread[] = [];
  const messages: ChatMessage[] = [];
  const attachments: AttachmentFile[] = [];

  const threadMap = new Map<string, ConversationThread>();
  const seenMessageIds = new Set<string>();
  const seenAttachmentIds = new Set<string>();

  const ingestThreadObject = (rawThread: Record<string, unknown>, index: number) => {
    const threadId = String(
      rawThread.id || rawThread.threadId || rawThread.thread_id || `thread-${index}-${Date.now()}`
    ).slice(0, 128);
    const title = String(
      rawThread.title || rawThread.name || rawThread.channelName || fallbackFilename.replace(/\.json$/i, '')
    ).slice(0, 200);
    const rawType = String(rawThread.channelType || rawThread.type || 'direct').toLowerCase();
    const channelType: ChannelType =
      rawType === 'group' || rawType === 'channel' ? rawType : 'direct';

    const participantsRaw = Array.isArray(rawThread.participants)
      ? rawThread.participants
      : Array.isArray(rawThread.members)
        ? rawThread.members
        : [];
    const participants = participantsRaw
      .map((p) => {
        const rec = asRecord(p);
        if (rec) return String(rec.name || rec.handle || rec.email || 'Participant');
        return String(p);
      })
      .filter(Boolean)
      .slice(0, 100);

    const nestedMsgs = Array.isArray(rawThread.messages) ? rawThread.messages : [];
    let latestTs = normalizeTimestamp(rawThread.lastMessageAt || rawThread.updatedAt, now);

    for (let i = 0; i < nestedMsgs.length; i++) {
      const m = asRecord(nestedMsgs[i]);
      if (!m) continue;
      const msgId = String(m.id || `${threadId}-msg-${i}`).slice(0, 128);
      if (seenMessageIds.has(msgId)) continue;
      seenMessageIds.add(msgId);

      const ts = normalizeTimestamp(m.timestamp || m.createdAt || m.timestamp_ms, now);
      if (ts > latestTs || i === 0) latestTs = ts;

      const senderObj = asRecord(m.sender);
      const senderName = String(
        m.senderName || m.sender_name || senderObj?.name || (typeof m.sender === 'string' ? m.sender : 'Member')
      ).slice(0, 120);
      const senderHandle = String(
        m.senderHandle || m.handle || senderObj?.handle || `@${senderName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`
      ).slice(0, 120);

      const attIds: string[] = [];
      if (Array.isArray(m.attachmentIds)) {
        for (const aid of m.attachmentIds) attIds.push(String(aid).slice(0, 128));
      }
      if (Array.isArray(m.attachments)) {
        for (let aIdx = 0; aIdx < m.attachments.length; aIdx++) {
          const a = asRecord(m.attachments[aIdx]);
          if (!a) continue;
          const attId = String(a.id || `${msgId}-att-${aIdx}`).slice(0, 128);
          attIds.push(attId);
          if (!seenAttachmentIds.has(attId)) {
            seenAttachmentIds.add(attId);
            const name = String(a.name || a.filename || `attachment-${aIdx + 1}`).slice(0, 240);
            const mimeType = String(a.mimeType || a.contentType || guessMimeType(name));
            const sizeBytes = Math.max(0, Number(a.sizeBytes ?? a.size ?? 0) || 0);
            const createdAt = normalizeTimestamp(a.createdAt || a.timestamp, ts);
            attachments.push({
              id: attId,
              threadId,
              threadTitle: title,
              name,
              mimeType,
              category: classifyAttachment(mimeType, name),
              sizeBytes,
              createdAt,
              hasMemoryBlob: false,
            });
          }
        }
      }

      messages.push({
        id: msgId,
        threadId,
        senderName,
        senderHandle,
        timestamp: ts,
        body: String(m.body ?? m.text ?? m.content ?? '').slice(0, 20000),
        attachmentIds: attIds,
      });

      if (!participants.includes(senderName) && participants.length < 100) {
        participants.push(senderName);
      }
    }

    const threadMessages = messages.filter((msg) => msg.threadId === threadId);
    threadMap.set(threadId, {
      id: threadId,
      title,
      channelType,
      participants,
      messageCount: Math.max(Number(rawThread.messageCount) || 0, threadMessages.length),
      lastMessageAt: latestTs,
    });
  };

  if (Array.isArray(rawJson)) {
    for (let i = 0; i < rawJson.length; i++) {
      const rec = asRecord(rawJson[i]);
      if (rec) ingestThreadObject(rec, i);
    }
  } else {
    const root = asRecord(rawJson);
    if (!root) {
      throw new Error('JSON file must contain an object or array of Bastonyx conversations.');
    }

    const threadArray = Array.isArray(root.threads)
      ? root.threads
      : Array.isArray(root.conversations)
        ? root.conversations
        : null;

    if (threadArray) {
      for (let i = 0; i < threadArray.length; i++) {
        const rec = asRecord(threadArray[i]);
        if (rec) ingestThreadObject(rec, i);
      }
    } else if (Array.isArray(root.messages)) {
      ingestThreadObject(root, 0);
    }

    if (Array.isArray(root.messages) && threadArray) {
      for (let i = 0; i < root.messages.length; i++) {
        const m = asRecord(root.messages[i]);
        if (!m) continue;
        const msgId = String(m.id || `msg-${i}-${Date.now()}`).slice(0, 128);
        if (seenMessageIds.has(msgId)) continue;
        seenMessageIds.add(msgId);
        const threadId = String(m.threadId || m.thread_id || 'session-thread').slice(0, 128);
        if (!threadMap.has(threadId)) {
          threadMap.set(threadId, {
            id: threadId,
            title: fallbackFilename.replace(/\.json$/i, ''),
            channelType: 'group',
            participants: [],
            messageCount: 0,
            lastMessageAt: now,
          });
        }
        const ts = normalizeTimestamp(m.timestamp || m.createdAt, now);
        const senderName = String(m.senderName || m.sender || 'Member').slice(0, 120);
        messages.push({
          id: msgId,
          threadId,
          senderName,
          senderHandle: String(m.senderHandle || `@${senderName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`),
          timestamp: ts,
          body: String(m.body ?? m.text ?? m.content ?? '').slice(0, 20000),
          attachmentIds: Array.isArray(m.attachmentIds)
            ? m.attachmentIds.map((a) => String(a).slice(0, 128))
            : [],
        });
      }
    }

    if (Array.isArray(root.attachments)) {
      for (let i = 0; i < root.attachments.length; i++) {
        const a = asRecord(root.attachments[i]);
        if (!a) continue;
        const attId = String(a.id || `att-${i}-${Date.now()}`).slice(0, 128);
        if (seenAttachmentIds.has(attId)) continue;
        seenAttachmentIds.add(attId);
        const threadId = String(a.threadId || 'unassigned').slice(0, 128);
        const name = String(a.name || a.filename || `file-${i + 1}`).slice(0, 240);
        const mimeType = String(a.mimeType || a.contentType || guessMimeType(name));
        const sizeBytes = Math.max(0, Number(a.sizeBytes ?? a.size ?? 0) || 0);
        const createdAt = normalizeTimestamp(a.createdAt || a.timestamp, now);
        attachments.push({
          id: attId,
          threadId,
          threadTitle: String(a.threadTitle || threadMap.get(threadId)?.title || 'Session Thread'),
          name,
          mimeType,
          category: classifyAttachment(mimeType, name),
          sizeBytes,
          createdAt,
          hasMemoryBlob: false,
        });
      }
    }
  }

  for (const thread of threadMap.values()) {
    const tMsgs = messages.filter((m) => m.threadId === thread.id);
    if (tMsgs.length > thread.messageCount) {
      thread.messageCount = tMsgs.length;
    }
    const latestMsg = tMsgs
      .map((m) => m.timestamp)
      .sort()
      .pop();
    if (latestMsg) {
      thread.lastMessageAt = latestMsg;
    }
    threads.push(thread);
  }

  return { threads, messages, attachments, blobs: [] };
}

export async function parseBastonyxImportFile(
  file: File | Blob,
  filename: string
): Promise<ParsedImportResult> {
  const lower = filename.toLowerCase();

  if (lower.endsWith('.json') || file.type === 'application/json') {
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`"${filename}" is not valid JSON.`);
    }
    return parseJsonExportObject(parsed, filename);
  }

  if (lower.endsWith('.zip') || file.type.includes('zip')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const allThreads: ConversationThread[] = [];
    const allMessages: ChatMessage[] = [];
    const allAttachments: AttachmentFile[] = [];
    const allBlobs: Array<{ id: string; blob: Blob }> = [];

    const jsonEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];
    const mediaEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];

    zip.forEach((relativePath, entry) => {
      if (entry.dir || relativePath.startsWith('__MACOSX/') || relativePath.endsWith('.DS_Store')) {
        return;
      }
      if (relativePath.toLowerCase().endsWith('.json')) {
        jsonEntries.push({ path: relativePath, entry });
      } else {
        mediaEntries.push({ path: relativePath, entry });
      }
    });

    for (const item of jsonEntries) {
      try {
        const text = await item.entry.async('string');
        const parsed: unknown = JSON.parse(text);
        const result = parseJsonExportObject(
          parsed,
          item.path.split('/').pop() || item.path
        );
        allThreads.push(...result.threads);
        allMessages.push(...result.messages);
        allAttachments.push(...result.attachments);
      } catch {
        // skip unreadable json entry inside zip
      }
    }

    const defaultThread = allThreads[0];
    for (const media of mediaEntries) {
      const baseName = media.path.split('/').pop() || media.path;
      const bytes = await media.entry.async('arraybuffer');
      const mimeType = guessMimeType(baseName);
      const blob = new Blob([bytes], { type: mimeType });

      const matched = allAttachments.find(
        (att) => att.name.toLowerCase() === baseName.toLowerCase() && !att.hasMemoryBlob
      );

      if (matched) {
        matched.sizeBytes = blob.size;
        matched.mimeType = mimeType;
        matched.category = classifyAttachment(mimeType, baseName);
        matched.hasMemoryBlob = true;
        allBlobs.push({ id: matched.id, blob });
      } else {
        const attId = `zip-${crypto.randomUUID().slice(0, 10)}`;
        allAttachments.push({
          id: attId,
          threadId: defaultThread?.id || 'zip-session',
          threadTitle: defaultThread?.title || filename.replace(/\.zip$/i, ''),
          name: baseName,
          mimeType,
          category: classifyAttachment(mimeType, baseName),
          sizeBytes: blob.size,
          createdAt: media.entry.date ? media.entry.date.toISOString() : new Date().toISOString(),
          hasMemoryBlob: true,
        });
        allBlobs.push({ id: attId, blob });
      }
    }

    return {
      threads: allThreads,
      messages: allMessages,
      attachments: allAttachments,
      blobs: allBlobs,
    };
  }

  const bytes = await file.arrayBuffer();
  const mimeType = file.type || guessMimeType(filename);
  const attId = `file-${crypto.randomUUID().slice(0, 10)}`;
  const blob = new Blob([bytes], { type: mimeType });

  return {
    threads: [],
    messages: [],
    attachments: [
      {
        id: attId,
        threadId: 'session-files',
        threadTitle: 'Session Files',
        name: filename,
        mimeType,
        category: classifyAttachment(mimeType, filename),
        sizeBytes: blob.size,
        createdAt: new Date().toISOString(),
        hasMemoryBlob: true,
      },
    ],
    blobs: [{ id: attId, blob }],
  };
}
