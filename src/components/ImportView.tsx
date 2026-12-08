import { useRef, useState } from 'react';
import { CheckCircle2, FileArchive, FileJson, Upload } from 'lucide-react';
import { parseBastonyxImportFile, type ParsedImportResult } from '../lib/importParser';

interface ImportViewProps {
  onImportParsed: (result: ParsedImportResult, sourceName: string) => void;
  onNotify: (type: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

export default function ImportView({ onImportParsed, onNotify }: ImportViewProps) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastSummary, setLastSummary] = useState<{
    filename: string;
    threads: number;
    messages: number;
    attachments: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const processFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    try {
      for (const file of files) {
        if (file.name.toLowerCase().endsWith('.bstx')) {
          onNotify(
            'info',
            'Use Encrypted Backups for .bstx files',
            'Open the Backups tab to inspect and decrypt sealed .bstx vault files.'
          );
          continue;
        }
        const parsed = await parseBastonyxImportFile(file, file.name);
        onImportParsed(parsed, file.name);
        setLastSummary({
          filename: file.name,
          threads: parsed.threads.length,
          messages: parsed.messages.length,
          attachments: parsed.attachments.length,
        });
      }
    } catch (err) {
      onNotify(
        'error',
        'Import failed',
        err instanceof Error ? err.message : 'Unable to parse the selected file.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="border-b border-app-border pb-5">
          <h2 className="text-xl font-semibold text-app-ink">Import Transcripts & Media</h2>
          <p className="mt-1 text-sm text-app-muted">
            Parse Bastonyx JSON conversation exports, ZIP bundles, or individual media files directly
            into volatile workspace memory. Nothing is uploaded to external servers.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void processFiles(Array.from(e.dataTransfer.files));
          }}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed p-12 text-center transition-colors ${
            dragging
              ? 'border-app-accent bg-app-accent-soft'
              : 'border-app-border bg-app-surface'
          }`}
        >
          <Upload className="h-8 w-8 text-app-accent" />
          <h3 className="mt-3 text-base font-semibold text-app-ink">
            {busy ? 'Parsing into memory...' : 'Drop JSON, ZIP, or media files here'}
          </h3>
          <p className="mt-1 text-xs text-app-muted">
            Supports thread arrays, nested message exports, ZIP media folders, and standalone files
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void processFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="mt-5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg disabled:opacity-50"
          >
            Select Local Files
          </button>
        </div>

        {lastSummary && (
          <div className="flex items-start gap-3 rounded-xl border border-app-accent-border bg-app-accent-soft p-4 text-sm">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-app-accent" />
            <div>
              <div className="font-medium text-app-ink">Imported {lastSummary.filename}</div>
              <div className="mt-0.5 font-mono text-xs text-app-muted tabular-nums">
                {lastSummary.threads} threads · {lastSummary.messages} messages ·{' '}
                {lastSummary.attachments} files loaded into RAM
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-app-border bg-app-surface p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
              <FileJson className="h-4 w-4 text-app-accent" />
              JSON Exports
            </div>
            <p className="mt-2 text-xs leading-relaxed text-app-muted">
              Accepts Bastonyx thread arrays, object roots with{' '}
              <code className="font-mono text-app-ink">threads</code> or{' '}
              <code className="font-mono text-app-ink">messages</code>, and normalizes timestamps and
              participant lists automatically.
            </p>
          </div>
          <div className="rounded-xl border border-app-border bg-app-surface p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
              <FileArchive className="h-4 w-4 text-app-accent" />
              ZIP Archives
            </div>
            <p className="mt-2 text-xs leading-relaxed text-app-muted">
              Extracts transcripts and matches bundled images, documents, and voice notes directly to
              their corresponding attachment records in memory.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
