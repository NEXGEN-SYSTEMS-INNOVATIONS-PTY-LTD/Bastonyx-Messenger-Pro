import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Download,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Music,
  Search,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatShortDateTime } from '../lib/format';
import type { AttachmentCategory, AttachmentFile } from '../types';

interface FilesViewProps {
  attachments: AttachmentFile[];
  blobMap: Map<string, Blob>;
  onDeleteAttachment: (id: string) => void;
  onNavigateImport: () => void;
}

function ImagePreview({ blob, alt }: { blob: Blob; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className="h-36 w-full rounded-lg border border-app-border object-cover"
    />
  );
}

function AudioPreview({ blob }: { blob: Blob }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  if (!src) return null;
  return <audio controls src={src} className="h-8 w-full" />;
}

export default function FilesView({
  attachments,
  blobMap,
  onDeleteAttachment,
  onNavigateImport,
}: FilesViewProps) {
  const [category, setCategory] = useState<'all' | AttachmentCategory>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attachments
      .filter((a) => (category === 'all' ? true : a.category === category))
      .filter((a) => {
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) || a.threadTitle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [attachments, category, query]);

  const totalBytes = useMemo(
    () => attachments.reduce((sum, a) => sum + a.sizeBytes, 0),
    [attachments]
  );

  const handleDownload = (att: AttachmentFile) => {
    const blob = blobMap.get(att.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderCategoryIcon = (cat: AttachmentCategory) => {
    switch (cat) {
      case 'image':
        return <ImageIcon className="h-4 w-4 text-app-accent" />;
      case 'audio':
        return <Music className="h-4 w-4 text-app-accent" />;
      case 'archive':
        return <Archive className="h-4 w-4 text-app-accent" />;
      default:
        return <FileText className="h-4 w-4 text-app-accent" />;
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-app-border pb-5">
          <div>
            <h2 className="text-xl font-semibold text-app-ink">In-Memory File Vault</h2>
            <p className="mt-1 text-sm text-app-muted">
              {attachments.length} items · {formatBytes(totalBytes)} held strictly in volatile RAM
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-app-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search attachments..."
              className="w-full rounded-lg border border-app-border bg-app-surface py-2 pr-3 pl-9 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-app-border bg-app-surface p-1">
          {(['all', 'image', 'audio', 'document', 'archive', 'other'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                category === cat
                  ? 'bg-app-subtle text-app-accent'
                  : 'text-app-muted hover:text-app-ink'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-app-border bg-app-surface p-10 text-center">
            <FolderOpen className="mx-auto h-8 w-8 text-app-muted" />
            <h3 className="mt-3 text-base font-semibold text-app-ink">No files in memory</h3>
            <p className="mt-1 text-sm text-app-muted">
              Attach files or voice notes in any chat, or import an archive to populate this vault.
            </p>
            <button
              type="button"
              onClick={onNavigateImport}
              className="mt-4 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
            >
              Import Files or Archives
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((att) => {
              const blob = blobMap.get(att.id);
              return (
                <div
                  key={att.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-app-border bg-app-surface p-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {renderCategoryIcon(att.category)}
                        <span className="truncate text-sm font-medium text-app-ink">
                          {att.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteAttachment(att.id)}
                        className="shrink-0 text-app-muted transition-colors hover:text-red-400"
                        aria-label={`Remove ${att.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {att.category === 'image' && blob && <ImagePreview blob={blob} alt={att.name} />}
                    {att.category === 'audio' && blob && <AudioPreview blob={blob} />}

                    <div className="text-xs text-app-muted">
                      <div className="truncate">{att.threadTitle}</div>
                      <div className="mt-0.5 font-mono tabular-nums">
                        {formatBytes(att.sizeBytes)} · {formatShortDateTime(att.createdAt)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-app-border pt-3 text-xs">
                    <span className="text-app-muted">
                      {blob ? 'Blob in RAM' : 'Metadata only'}
                    </span>
                    <button
                      type="button"
                      disabled={!blob}
                      onClick={() => handleDownload(att)}
                      className="inline-flex items-center gap-1 font-medium text-app-accent hover:underline disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save Copy
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
