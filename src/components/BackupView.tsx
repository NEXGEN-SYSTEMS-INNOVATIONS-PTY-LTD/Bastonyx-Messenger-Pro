import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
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
import {
  deleteEncryptedBackupFromDrive,
  downloadEncryptedBackupFromDrive,
  listEncryptedBackupsFromDrive,
  uploadEncryptedBackupToDrive,
} from '../lib/driveBackupStorage';
import { formatBytes, formatShortDateTime } from '../lib/format';
import type {
  BackupHeaderInfo,
  BackupProtectionMode,
  BackupSelection,
  DriveBackupFile,
} from '../types';

interface BackupViewProps {
  payload: BackupPayloadInput;
  googleUser: User | null;
  driveAccessToken: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onRestoreBackup: (data: DecryptedBackupData) => Promise<void>;
  onNotify: (type: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

export default function BackupView({
  payload,
  googleUser,
  driveAccessToken,
  onSignInGoogle,
  onSignOutGoogle,
  onRestoreBackup,
  onNotify,
}: BackupViewProps) {
  const [selection, setSelection] = useState<BackupSelection>({
    includeChats: true,
    includeMedia: true,
    includeWorkspace: true,
  });
  const [mode, setMode] = useState<BackupProtectionMode>('passphrase');
  const [credential, setCredential] = useState(() => generateRandomPassphrase(6));
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [lastExport, setLastExport] = useState<{
    filename: string;
    byteLength: number;
    createdAt: string;
  } | null>(null);

  // Restore & Dry-Run state
  const [inspectedFile, setInspectedFile] = useState<{
    filename: string;
    size: number;
    header: BackupHeaderInfo;
    source: 'local' | 'drive';
  } | null>(null);
  const [restoreCredential, setRestoreCredential] = useState('');
  const [decrypting, setDecrypting] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<{
    filename: string;
    threads: number;
    messages: number;
    attachments: number;
    hasTheme: boolean;
  } | null>(null);

  // Google Drive files state
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<DriveBackupFile | null>(null);
  const [deletingDrive, setDeletingDrive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const strength = evaluatePasswordStrength(credential, mode);

  const refreshDriveFiles = useCallback(async () => {
    if (!driveAccessToken) {
      setDriveFiles([]);
      return;
    }
    setLoadingDrive(true);
    try {
      const files = await listEncryptedBackupsFromDrive(driveAccessToken);
      setDriveFiles(files);
    } catch (err) {
      onNotify(
        'error',
        'Google Drive sync error',
        err instanceof Error ? err.message : 'Unable to list Drive backups.'
      );
    } finally {
      setLoadingDrive(false);
    }
  }, [driveAccessToken, onNotify]);

  useEffect(() => {
    void refreshDriveFiles();
  }, [refreshDriveFiles]);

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

  const handleExportLocal = async (e: React.FormEvent) => {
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

  const handleUploadToDrive = async () => {
    if (!driveAccessToken) {
      onNotify('warning', 'Sign in required', 'Sign in with Google to upload to Drive.');
      return;
    }
    if (!strength.valid) {
      onNotify('warning', 'Credential required', strength.message);
      return;
    }

    setUploadingDrive(true);
    try {
      const result = await createEncryptedBackupFile({
        data: payload,
        selection,
        mode,
        credential,
      });
      await uploadEncryptedBackupToDrive({
        token: driveAccessToken,
        filename: result.filename,
        blob: result.blob,
        mode,
        selection,
      });
      setLastExport({
        filename: result.filename,
        byteLength: result.byteLength,
        createdAt: result.createdAt,
      });
      onNotify(
        'success',
        'Uploaded to Google Drive',
        `${result.filename} saved in "Bastonyx Encrypted Backups".`
      );
      await refreshDriveFiles();
    } catch (err) {
      onNotify(
        'error',
        'Drive upload failed',
        err instanceof Error ? err.message : 'Unable to upload .bstx to Google Drive.'
      );
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleInspectFile = async (file: File) => {
    setRestoreError(null);
    setDryRunResult(null);
    try {
      const ab = await file.arrayBuffer();
      const header = inspectEncryptedBackupBytes(ab, file.name);
      setInspectedFile({ filename: file.name, size: file.size, header, source: 'local' });
      setRestoreCredential('');
    } catch (err) {
      setInspectedFile(null);
      setRestoreError(err instanceof Error ? err.message : 'Invalid .bstx backup file.');
    }
  };

  const handleDownloadFromDrive = async (driveFile: DriveBackupFile) => {
    if (!driveAccessToken) return;
    setDownloadingId(driveFile.id);
    setRestoreError(null);
    setDryRunResult(null);
    try {
      const ab = await downloadEncryptedBackupFromDrive(driveAccessToken, driveFile.id);
      const header = inspectEncryptedBackupBytes(ab, driveFile.name);
      setInspectedFile({
        filename: driveFile.name,
        size: ab.byteLength,
        header,
        source: 'drive',
      });
      setRestoreCredential('');
      onNotify(
        'info',
        'Backup fetched from Google Drive',
        `Enter your ${header.mode} to verify or restore ${driveFile.name}.`
      );
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : 'Failed to download backup from Drive.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDeleteDrive = async () => {
    if (!driveAccessToken || !pendingDeleteFile) return;
    setDeletingDrive(true);
    try {
      await deleteEncryptedBackupFromDrive(driveAccessToken, pendingDeleteFile.id);
      onNotify('info', 'Removed from Google Drive', `${pendingDeleteFile.name} deleted.`);
      setPendingDeleteFile(null);
      await refreshDriveFiles();
    } catch (err) {
      onNotify(
        'error',
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete file from Drive.'
      );
    } finally {
      setDeletingDrive(false);
    }
  };

  const handleDryRunVerify = async () => {
    if (!inspectedFile || !restoreCredential.trim()) return;
    setRestoreError(null);
    setDryRunResult(null);
    setDecrypting(true);
    try {
      const decrypted = await decryptEncryptedBackup(inspectedFile.header, restoreCredential);
      setDryRunResult({
        filename: inspectedFile.filename,
        threads: decrypted.threads.length,
        messages: decrypted.messages.length,
        attachments: decrypted.attachments.length,
        hasTheme: Boolean(decrypted.themeColors),
      });
      onNotify(
        'success',
        'Dry-run verification passed',
        `Credential verified! ${decrypted.threads.length} threads & ${decrypted.attachments.length} files intact without altering live RAM.`
      );
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setDecrypting(false);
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
      setDryRunResult(null);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Decryption failed.');
    } finally {
      setDecrypting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="border-b border-app-border pb-5">
          <h2 className="text-xl font-semibold text-app-ink">
            Encrypted .bstx Backups & Google Drive Sync
          </h2>
          <p className="mt-1 text-sm text-app-muted">
            Seal chats, media blobs, contacts, and custom themes with 600,000-round PBKDF2-SHA256 or
            256-bit HKDF + AES-256-GCM authenticated encryption.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Create Backup Panel */}
          <form
            onSubmit={(e) => void handleExportLocal(e)}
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
                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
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

            <div className="space-y-2.5 pt-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="submit"
                  disabled={exporting || uploadingDrive || !strength.valid}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <Download className="h-4 w-4" />
                  {exporting ? 'Encrypting...' : 'Download .bstx'}
                </button>
                <button
                  type="button"
                  disabled={
                    exporting || uploadingDrive || !strength.valid || !driveAccessToken
                  }
                  onClick={() => void handleUploadToDrive()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-app-border bg-app-bg px-4 py-2.5 text-xs font-semibold text-app-ink transition-colors hover:border-app-accent-border disabled:opacity-40"
                >
                  <CloudUpload className="h-4 w-4 text-app-accent" />
                  {uploadingDrive ? 'Uploading...' : 'Seal to Google Drive'}
                </button>
              </div>
              {lastExport && (
                <div className="font-mono text-[11px] text-app-muted tabular-nums">
                  Last sealed: {lastExport.filename} · {formatBytes(lastExport.byteLength)} ·{' '}
                  {formatShortDateTime(lastExport.createdAt)}
                </div>
              )}
            </div>
          </form>

          {/* Inspect, Dry-Run Verify & Restore Panel */}
          <div className="flex flex-col justify-between gap-5 rounded-xl border border-app-border bg-app-surface p-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <Unlock className="h-5 w-5 text-app-accent" />
                <h3 className="text-base font-semibold text-app-ink">
                  Inspect, Verify & Restore .bstx Vault
                </h3>
              </div>

              <div className="rounded-lg border border-dashed border-app-border bg-app-bg p-5 text-center">
                <Upload className="mx-auto h-6 w-6 text-app-muted" />
                <p className="mt-2 text-xs text-app-muted">
                  Open a local <code className="font-mono text-app-ink">{BASTONYX_BACKUP_EXTENSION}</code>{' '}
                  file or select one from Google Drive below to inspect its 48-byte header, dry-run
                  verify your password, or restore.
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
                  Open Local .bstx File
                </button>
              </div>

              {restoreError && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                  {restoreError}
                </div>
              )}

              {dryRunResult && (
                <div className="flex items-start gap-2.5 rounded-lg border border-app-accent-border bg-app-accent-soft p-3.5 text-xs">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-app-accent" />
                  <div>
                    <div className="font-semibold text-app-ink">
                      Dry-Run Verified: {dryRunResult.filename}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-app-muted tabular-nums">
                      {dryRunResult.threads} threads · {dryRunResult.messages} messages ·{' '}
                      {dryRunResult.attachments} files · Theme:{' '}
                      {dryRunResult.hasTheme ? 'Included' : 'None'} (Live RAM untouched)
                    </div>
                  </div>
                </div>
              )}

              {inspectedFile && (
                <form
                  onSubmit={(e) => void handleDecryptRestore(e)}
                  className="space-y-3 rounded-lg border border-app-accent-border bg-app-bg p-4"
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
                    <span>Source: {inspectedFile.source === 'drive' ? 'Google Drive' : 'Local'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Mode: {inspectedFile.header.mode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatShortDateTime(inspectedFile.header.createdAt)}
                    </span>
                  </div>
                  <input
                    type={inspectedFile.header.mode === 'password' ? 'password' : 'text'}
                    value={restoreCredential}
                    onChange={(e) => setRestoreCredential(e.target.value)}
                    placeholder={`Enter backup ${inspectedFile.header.mode}...`}
                    className="w-full rounded-lg border border-app-border bg-app-surface px-3 py-2 font-mono text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={decrypting || !restoreCredential.trim()}
                      onClick={() => void handleDryRunVerify()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border disabled:opacity-40"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-app-accent" />
                      Dry-Run Verify
                    </button>
                    <button
                      type="submit"
                      disabled={decrypting || !restoreCredential.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-app-btn px-3 py-2 text-xs font-semibold text-app-btn-fg disabled:opacity-40"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {decrypting ? 'Decrypting...' : 'Decrypt & Restore'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Google Drive Vault Sync Panel */}
        <section className="rounded-xl border border-app-border bg-app-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-app-border pb-4">
            <div className="flex items-center gap-2.5">
              <Cloud className="h-5 w-5 text-app-accent" />
              <div>
                <h3 className="text-base font-semibold text-app-ink">
                  Google Drive Encrypted Vaults
                </h3>
                <p className="text-xs text-app-muted">
                  Least-privilege access: Bastonyx only accesses encrypted .bstx files created by
                  this app. OAuth tokens remain strictly in RAM.
                </p>
              </div>
            </div>

            {googleUser && driveAccessToken ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-app-muted">{googleUser.email}</span>
                <button
                  type="button"
                  onClick={() => void refreshDriveFiles()}
                  disabled={loadingDrive}
                  className="inline-flex items-center gap-1 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingDrive ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOutGoogle()}
                  className="inline-flex items-center gap-1 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-medium text-app-muted hover:text-app-ink"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">Sign in with Google</span>
                </div>
              </button>
            )}
          </div>

          {googleUser && driveAccessToken ? (
            <div className="mt-4">
              {loadingDrive && driveFiles.length === 0 ? (
                <p className="py-6 text-center text-xs text-app-muted">
                  Loading encrypted .bstx vaults from Google Drive...
                </p>
              ) : driveFiles.length === 0 ? (
                <p className="py-6 text-center text-xs text-app-muted">
                  No encrypted .bstx backups in Google Drive yet. Click &ldquo;Seal to Google
                  Drive&rdquo; above to upload your first vault.
                </p>
              ) : (
                <div className="divide-y divide-app-border rounded-lg border border-app-border bg-app-bg">
                  {driveFiles.map((file) => (
                    <div
                      key={file.id}
                      className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-medium text-app-ink">
                          {file.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[11px] text-app-muted tabular-nums">
                          <span>{formatBytes(Number(file.size || 0))}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatShortDateTime(file.modifiedTime)}</span>
                          {file.appProperties?.protectionMode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Mode: {file.appProperties.protectionMode}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={downloadingId === file.id}
                          onClick={() => void handleDownloadFromDrive(file)}
                          className="inline-flex items-center gap-1 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border disabled:opacity-40 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5 text-app-accent" />
                          {downloadingId === file.id ? 'Fetching...' : 'Inspect / Restore'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteFile(file)}
                          className="inline-flex items-center gap-1 rounded-lg border border-app-border bg-app-surface px-2.5 py-1.5 text-xs text-app-muted hover:border-red-500/40 hover:text-red-400"
                          aria-label={`Delete ${file.name} from Google Drive`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-4 text-xs text-app-muted">
              Sign in with Google to enable two-way encrypted Drive backup sync AND multi-device
              Firestore encrypted messaging rooms.
            </p>
          )}
        </section>
      </div>

      {/* Explicit Confirmation Dialog for Destructive Google Drive Deletion */}
      {pendingDeleteFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-drive-delete-title"
        >
          <div className="w-full max-w-md rounded-xl border border-app-border bg-app-surface p-6 shadow-2xl">
            <h3 id="confirm-drive-delete-title" className="text-base font-semibold text-app-ink">
              Delete Encrypted Backup from Google Drive?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-app-muted">
              This will permanently remove{' '}
              <span className="font-mono font-semibold text-app-ink">{pendingDeleteFile.name}</span>{' '}
              ({formatBytes(Number(pendingDeleteFile.size || 0))}) from your Google Drive account.
              This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingDrive}
                onClick={() => setPendingDeleteFile(null)}
                className="rounded-lg border border-app-border px-4 py-2 text-xs font-medium text-app-muted hover:text-app-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingDrive}
                onClick={() => void handleConfirmDeleteDrive()}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40"
              >
                {deletingDrive ? 'Deleting...' : 'Delete from Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
