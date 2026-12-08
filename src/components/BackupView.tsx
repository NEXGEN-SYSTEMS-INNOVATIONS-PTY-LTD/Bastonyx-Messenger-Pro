import { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  BASTONYX_BACKUP_EXTENSION,
  createEncryptedBackupFile,
  decryptEncryptedBackup,
  evaluatePasswordStrength,
  generateEncryptionKeyString,
  generateRandomPassphrase,
  inspectEncryptedBackupBytes,
  type BackupPayloadInput,
  type DecryptedBackupData,
} from '../lib/backupCrypto';
import { isDriveSyncConfigured, signInForDriveBackup } from '../lib/driveBackupAuth';
import { formatBytes, formatShortDateTime } from '../lib/format';
import type { BackupHeaderInfo, BackupProtectionMode, BackupSelection } from '../types';

interface BackupViewProps {
  payload: BackupPayloadInput;
  onRestoreBackup: (data: DecryptedBackupData) => Promise<void>;
  onNotify: (type: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

export default function BackupView({ payload, onRestoreBackup, onNotify }: BackupViewProps) {
  const [selection, setSelection] = useState<BackupSelection>({
    includeChats: true,
    includeMedia: true,
    includeWorkspace: true,
  });
  const [mode, setMode] = useState<BackupProtectionMode>('passphrase');
  const [credential, setCredential] = useState(() => generateRandomPassphrase(6));
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{
    filename: string;
    byteLength: number;
    createdAt: string;
  } | null>(null);

  // Restore state
  const [inspectedFile, setInspectedFile] = useState<{
    filename: string;
    size: number;
    header: BackupHeaderInfo;
  } | null>(null);
  const [restoreCredential, setRestoreCredential] = useState('');
  const [decrypting, setDecrypting] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const strength = evaluatePasswordStrength(credential, mode);
  const driveConfigured = isDriveSyncConfigured();

  const handleModeChange = (next: BackupProtectionMode) => {
    setMode(next);
    setCopiedSecret(false);
    if (next === 'passphrase') {
      setCredential(generateRandomPassphrase(6));
    } else if (next === 'key') {
      setCredential(generateEncryptionKeyString());
    } else {
      setCredential('');
    }
  };

  const handleRegenerate = () => {
    setCopiedSecret(false);
    if (mode === 'passphrase') {
      setCredential(generateRandomPassphrase(6));
    } else if (mode === 'key') {
      setCredential(generateEncryptionKeyString());
    }
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strength.valid) {
      onNotify('warning', 'Credential required', strength.message);
      return;
    }

    setExporting(true);
    try {
      const result = await createEncryptedBackupFile({
        data: payload,
        selection,
        mode,
        credential,
      });

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setLastExport({
        filename: result.filename,
        byteLength: result.byteLength,
        createdAt: result.createdAt,
      });
      onNotify(
        'success',
        'Encrypted .bstx backup sealed',
        `${result.filename} (${formatBytes(result.byteLength)}) downloaded locally.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Backup failed',
        err instanceof Error ? err.message : 'Unable to seal encrypted backup.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleInspectFile = async (file: File) => {
    setRestoreError(null);
    try {
      const ab = await file.arrayBuffer();
      const header = inspectEncryptedBackupBytes(ab, file.name);
      setInspectedFile({ filename: file.name, size: file.size, header });
      setRestoreCredential('');
    } catch (err) {
      setInspectedFile(null);
      setRestoreError(err instanceof Error ? err.message : 'Invalid .bstx backup file.');
    }
  };

  const handleDecryptRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedFile) return;
    setRestoreError(null);
    setDecrypting(true);
    try {
      const decrypted = await decryptEncryptedBackup(inspectedFile.header, restoreCredential);
      await onRestoreBackup(decrypted);
      setInspectedFile(null);
      setRestoreCredential('');
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Decryption failed.');
    } finally {
      setDecrypting(false);
    }
  };

  const handleDriveConnect = async () => {
    try {
      await signInForDriveBackup();
    } catch (err) {
      onNotify(
        'info',
        'Local .bstx backups active',
        err instanceof Error ? err.message : 'Google Drive OAuth is not configured.'
      );
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="border-b border-app-border pb-5">
          <h2 className="text-xl font-semibold text-app-ink">Encrypted .bstx Backups</h2>
          <p className="mt-1 text-sm text-app-muted">
            Seal chats, media blobs, contacts, and custom themes with 600,000-round PBKDF2-SHA256 or
            256-bit HKDF + AES-256-GCM authenticated encryption.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Create Backup Panel */}
          <form
            onSubmit={(e) => void handleExport(e)}
            className="flex flex-col justify-between gap-5 rounded-xl border border-app-border bg-app-surface p-6"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-2.5">
                <Lock className="h-5 w-5 text-app-accent" />
                <h3 className="text-base font-semibold text-app-ink">Seal New Vault Backup</h3>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-app-muted">Included Scope</span>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-xs">
                  <span className="text-app-ink">
                    Conversations & Contacts ({payload.threads.length} threads,{' '}
                    {payload.messages.length} msgs)
                  </span>
                  <input
                    type="checkbox"
                    checked={selection.includeChats}
                    onChange={(e) =>
                      setSelection((s) => ({ ...s, includeChats: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--theme-accent)]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-xs">
                  <span className="text-app-ink">
                    Media & Voice Blobs ({payload.attachments.length} files in RAM)
                  </span>
                  <input
                    type="checkbox"
                    checked={selection.includeMedia}
                    onChange={(e) =>
                      setSelection((s) => ({ ...s, includeMedia: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--theme-accent)]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-xs">
                  <span className="text-app-ink">Workspace Layout & Theme Palette</span>
                  <input
                    type="checkbox"
                    checked={selection.includeWorkspace}
                    onChange={(e) =>
                      setSelection((s) => ({ ...s, includeWorkspace: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--theme-accent)]"
                  />
                </label>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-app-muted">
                  Protection Mode
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-app-border bg-app-bg p-1">
                  {(
                    [
                      { id: 'passphrase', label: 'Passphrase' },
                      { id: 'password', label: 'Password' },
                      { id: 'key', label: '256-Bit Key' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleModeChange(item.id)}
                      className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        mode === item.id
                          ? 'bg-app-surface text-app-accent'
                          : 'text-app-muted hover:text-app-ink'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-app-muted">
                    {mode === 'key'
                      ? '256-Bit Encryption Key'
                      : mode === 'passphrase'
                        ? 'Diceware Passphrase'
                        : 'Backup Password'}
                  </label>
                  <div className="flex items-center gap-2">
                    {mode !== 'password' && (
                      <button
                        type="button"
                        onClick={handleRegenerate}
                        className="inline-flex items-center gap-1 text-xs font-medium text-app-accent hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Generate
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!credential}
                      onClick={() => {
                        void navigator.clipboard?.writeText(credential);
                        setCopiedSecret(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs text-app-muted hover:text-app-ink disabled:opacity-40"
                    >
                      {copiedSecret ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedSecret ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <input
                  type={mode === 'password' ? 'password' : 'text'}
                  value={credential}
                  onChange={(e) => {
                    setCredential(e.target.value);
                    setCopiedSecret(false);
                  }}
                  placeholder={
                    mode === 'password' ? 'Enter a strong password (14+ chars)...' : ''
                  }
                  className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                />
                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span className="text-app-muted">{strength.message}</span>
                  <span
                    className={`shrink-0 font-medium ${
                      strength.tone === 'strong'
                        ? 'text-app-accent'
                        : strength.tone === 'fair'
                          ? 'text-amber-400'
                          : 'text-red-400'
                    }`}
                  >
                    {strength.label}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="submit"
                disabled={exporting || !strength.valid}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                {exporting ? 'Encrypting (600,000 PBKDF2 rounds)...' : 'Download Encrypted .bstx'}
              </button>
              {lastExport && (
                <div className="font-mono text-[11px] text-app-muted tabular-nums">
                  Last sealed: {lastExport.filename} · {formatBytes(lastExport.byteLength)} ·{' '}
                  {formatShortDateTime(lastExport.createdAt)}
                </div>
              )}
            </div>
          </form>

          {/* Restore Backup Panel */}
          <div className="flex flex-col justify-between gap-5 rounded-xl border border-app-border bg-app-surface p-6">
            <div className="space-y-5">
              <div className="flex items-center gap-2.5">
                <Unlock className="h-5 w-5 text-app-accent" />
                <h3 className="text-base font-semibold text-app-ink">
                  Inspect & Restore .bstx Vault
                </h3>
              </div>

              <div className="rounded-lg border border-dashed border-app-border bg-app-bg p-6 text-center">
                <Upload className="mx-auto h-6 w-6 text-app-muted" />
                <p className="mt-2 text-xs text-app-muted">
                  Choose a sealed <code className="font-mono text-app-ink">{BASTONYX_BACKUP_EXTENSION}</code>{' '}
                  file to inspect its authenticated header before decrypting.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".bstx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleInspectFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 rounded-lg border border-app-border bg-app-surface px-4 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border"
                >
                  Open .bstx File
                </button>
              </div>

              {restoreError && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                  {restoreError}
                </div>
              )}

              {inspectedFile && (
                <form
                  onSubmit={(e) => void handleDecryptRestore(e)}
                  className="space-y-3 rounded-lg border border-app-accent-border bg-app-accent-soft p-4"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-semibold text-app-ink">
                      {inspectedFile.filename}
                    </span>
                    <span className="font-mono text-app-muted tabular-nums">
                      {formatBytes(inspectedFile.size)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-app-muted">
                    <span>Mode: {inspectedFile.header.mode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Created {formatShortDateTime(inspectedFile.header.createdAt)}
                    </span>
                    {inspectedFile.header.iterations > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {inspectedFile.header.iterations.toLocaleString()} PBKDF2 rounds
                        </span>
                      </>
                    )}
                  </div>
                  <input
                    type={inspectedFile.header.mode === 'password' ? 'password' : 'text'}
                    value={restoreCredential}
                    onChange={(e) => setRestoreCredential(e.target.value)}
                    placeholder={`Enter backup ${inspectedFile.header.mode}...`}
                    className="w-full rounded-lg border border-app-border bg-app-bg px-3 py-2 font-mono text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={decrypting || !restoreCredential.trim()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg disabled:opacity-40"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {decrypting ? 'Decrypting AES-256-GCM...' : 'Decrypt & Restore Workspace'}
                  </button>
                </form>
              )}
            </div>

            {/* Google Drive Sync Status */}
            <div className="rounded-lg border border-app-border bg-app-bg p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-app-ink">
                  <Cloud className="h-4 w-4 text-app-accent" />
                  <span>Google Drive Sync</span>
                </div>
                <span className="text-xs text-app-muted">
                  {driveConfigured ? 'Ready' : 'Local-Only Mode'}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-app-muted">
                Encrypted <code className="font-mono text-app-ink">.bstx</code> containers can be
                stored locally or synced to your private Drive folder once Google Workspace OAuth is
                connected.
              </p>
              <button
                type="button"
                onClick={() => void handleDriveConnect()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-app-accent" />
                {driveConfigured ? 'Connect Google Drive' : 'Check Drive Sync Setup'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
