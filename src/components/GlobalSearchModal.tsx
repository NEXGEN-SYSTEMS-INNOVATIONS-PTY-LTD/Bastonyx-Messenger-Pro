import { useMemo, useState } from 'react';
import { Calendar, MessageSquare, Search, User, X } from 'lucide-react';
import { formatShortDateTime } from '../lib/format';
import type { ChatMessage, ConversationThread } from '../types';

interface GlobalSearchModalProps {
  threads: ConversationThread[];
  messages: ChatMessage[];
  onJumpToMessage: (threadId: string, messageId: string) => void;
  onClose: () => void;
}

export default function GlobalSearchModal({
  threads,
  messages,
  onJumpToMessage,
  onClose,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [senderFilter, setSenderFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const threadMap = useMemo(() => {
    const map = new Map<string, ConversationThread>();
    for (const t of threads) map.set(t.id, t);
    return map;
  }, [threads]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const s = senderFilter.trim().toLowerCase();
    return messages
      .filter((m) => !m.isSystem)
      .filter((m) => {
        if (q && !m.body.toLowerCase().includes(q)) return false;
        if (
          s &&
          !m.senderName.toLowerCase().includes(s) &&
          !m.senderHandle.toLowerCase().includes(s)
        ) {
          return false;
        }
        if (dateFilter && !m.timestamp.startsWith(dateFilter)) return false;
        return Boolean(q || s || dateFilter);
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 50);
  }, [messages, query, senderFilter, dateFilter]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-16 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-search-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-app-border bg-app-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-app-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-app-accent" />
            <h2 id="global-search-title" className="text-sm font-semibold text-app-ink">
              Global Encrypted Search (In-Memory)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted hover:bg-app-subtle hover:text-app-ink"
            aria-label="Close global search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 border-b border-app-border p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-app-muted" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search decrypted messages across all chats..."
              className="w-full rounded-lg border border-app-border bg-app-bg py-2.5 pr-3.5 pl-10 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-app-muted" />
              <input
                type="text"
                value={senderFilter}
                onChange={(e) => setSenderFilter(e.target.value)}
                placeholder="Filter by sender..."
                className="w-full rounded-lg border border-app-border bg-app-bg py-2 pr-3 pl-9 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
              />
            </div>
            <div className="relative">
              <Calendar className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-app-muted" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full rounded-lg border border-app-border bg-app-bg py-2 pr-3 pl-9 text-xs text-app-ink focus:border-app-accent focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="max-h-96 divide-y divide-app-border overflow-y-auto">
          {!query.trim() && !senderFilter.trim() && !dateFilter ? (
            <div className="p-8 text-center text-xs text-app-muted">
              Enter a keyword, sender name, or date to search decrypted transcripts held in memory.
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center text-xs text-app-muted">
              No decrypted messages matched your filters.
            </div>
          ) : (
            results.map((msg) => {
              const thread = threadMap.get(msg.threadId);
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => {
                    onJumpToMessage(msg.threadId, msg.id);
                    onClose();
                  }}
                  className="flex w-full flex-col gap-1 px-5 py-3.5 text-left transition-colors hover:bg-app-subtle"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-app-accent">
                      <MessageSquare className="h-3.5 w-3.5" />
                      {thread?.title ?? 'Encrypted Thread'}
                    </span>
                    <span className="font-mono text-[11px] text-app-muted tabular-nums">
                      {formatShortDateTime(msg.timestamp)}
                    </span>
                  </div>
                  <div className="text-xs text-app-muted">{msg.senderName}</div>
                  <p className="line-clamp-2 text-sm text-app-ink">{msg.body}</p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
