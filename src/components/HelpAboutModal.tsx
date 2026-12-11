import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  EyeOff,
  FileText,
  Fingerprint,
  HelpCircle,
  Info,
  KeyRound,
  RefreshCw,
  Shield,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import type { AutonomousShieldState, LocalAccountRecord } from '../lib/autonomousShield';
import {
  applyVerifiedSignCount,
  detectPlatformBiometricLabel,
  formatWebAuthnError,
  getBiometricAlgorithmLabel,
  getBiometricSupportStatus,
  getEnrolledLoginCredentials,
  registerLoginCredential,
  verifyBiometricAssertion,
  type BiometricCredentialRecord,
  type BiometricSupportStatus,
  type LoginCredentialKind,
} from '../lib/webauthnBiometrics';
import { buildWebRtcIceConfig } from '../lib/webrtcConfig';

interface HelpAboutModalProps {
  shield: AutonomousShieldState;
  account: LocalAccountRecord | null;
  googleUser: User | null;
  privacyBlurEnabled: boolean;
  onTogglePrivacyBlur: (enabled: boolean) => void;
  onRotateShield: () => void;
  onOpenAccountSetup: () => void;
  onUpdateAccount: (updated: LocalAccountRecord) => void;
  onClearLocalAccount: () => void;
  onDeleteCloudAccount: () => Promise<void>;
  onClose: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'Are conversations or attachments written to browser storage?',
    a: 'No. Local messages, decryption keys, and attachment blobs stay strictly in volatile JavaScript memory (RAM). Reloading clears them unless you seal an encrypted .bstx backup.',
  },
  {
    q: 'How does zero-knowledge Cloud Relay encryption work?',
    a: 'Cloud rooms wrap each room seed individually per member using ephemeral ECDH P-384 + HKDF-SHA384 + AES-256-GCM. Invite tokens keep their decryption secret client-side, so Firestore stores only ciphertext packets and wrapped envelopes—never raw room seeds or plaintext.',
  },
  {
    q: 'How are .bstx backup files secured?',
    a: 'Password and passphrase backups derive keys with 600,000 PBKDF2-SHA256 iterations; 256-bit key mode uses HKDF-SHA256. The 48-byte binary header is authenticated as AES-256-GCM AAD. Google Drive sync uses only the least-privilege drive.file scope.',
  },
  {
    q: 'How does automatic message expiration work?',
    a: 'Every outgoing message carries a burn timer between 1 minute and 1 hour. Local memory sweeps every second, and Cloud Relay packets plus WebRTC call signals carry Firestore TTL expireAt timestamps for server-side expiration.',
  },
];

export default function HelpAboutModal({
  shield,
  account,
  googleUser,
  privacyBlurEnabled,
  onTogglePrivacyBlur,
  onRotateShield,
  onOpenAccountSetup,
  onUpdateAccount,
  onClearLocalAccount,
  onDeleteCloudAccount,
  onClose,
}: HelpAboutModalProps) {
  const [tab, setTab] = useState<'shield' | 'account' | 'faq' | 'about'>('shield');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingCloud, setDeletingCloud] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copiedUrlKey, setCopiedUrlKey] = useState<string | null>(null);
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);
  const [biometricBusy, setBiometricBusy] = useState<string | null>(null);
  const [biometricFeedback, setBiometricFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const enrolledCredentials = getEnrolledLoginCredentials(account);
  const hasPassphrase = Boolean(account?.passHashHex && account.passHashHex.trim().length > 0);
  const platformLabel = detectPlatformBiometricLabel();

  useEffect(() => {
    let active = true;
    void getBiometricSupportStatus().then((status) => {
      if (active) setBiometricSupport(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleEnrollCredential = async (mode: LoginCredentialKind) => {
    if (!account || biometricBusy) return;
    setBiometricFeedback(null);
    setBiometricBusy(`enrolling:${mode}`);
    try {
      const credential = await registerLoginCredential(
        {
          displayName: account.displayName,
          identifier: account.identifier,
        },
        mode,
        {
          excludeCredentialIds: enrolledCredentials.map((c) => c.credentialIdBase64Url),
        }
      );
      const nextList = [
        ...enrolledCredentials.filter(
          (c) => c.credentialIdBase64Url !== credential.credentialIdBase64Url
        ),
        credential,
      ];
      onUpdateAccount({
        ...account,
        biometricCredential: account.biometricCredential ?? credential,
        passkeys: nextList,
      });
      setBiometricFeedback({
        kind: 'success',
        text: `${credential.label} enrolled (${getBiometricAlgorithmLabel(credential.publicKeyAlg)}).`,
      });
    } catch (err) {
      setBiometricFeedback({
        kind: 'error',
        text: formatWebAuthnError(err),
      });
    } finally {
      setBiometricBusy(null);
    }
  };

  const handleTestCredential = async (cred: BiometricCredentialRecord) => {
    if (!account || biometricBusy) return;
    setBiometricFeedback(null);
    setBiometricBusy(`testing:${cred.credentialIdBase64Url}`);
    try {
      const result = await verifyBiometricAssertion(cred);
      const updated = applyVerifiedSignCount(
        account,
        cred.credentialIdBase64Url,
        result.nextSignCount
      );
      onUpdateAccount(updated);
      setBiometricFeedback({
        kind: 'success',
        text: `${cred.label} assertion cryptographically verified.`,
      });
    } catch (err) {
      setBiometricFeedback({
        kind: 'error',
        text: formatWebAuthnError(err),
      });
    } finally {
      setBiometricBusy(null);
    }
  };

  const handleRemoveCredential = (credId: string) => {
    if (!account) return;
    const remaining = enrolledCredentials.filter((c) => c.credentialIdBase64Url !== credId);
    if (remaining.length === 0 && !hasPassphrase) {
      setBiometricFeedback({
        kind: 'error',
        text: 'Add a backup Passphrase or another Passkey before removing your last login key.',
      });
      return;
    }
    onUpdateAccount({
      ...account,
      passkeys: remaining,
      biometricCredential: remaining[0] ?? null,
    });
    setBiometricFeedback({
      kind: 'success',
      text: 'Credential removed from local login list.',
    });
  };

  const iceBundle = buildWebRtcIceConfig();
  const baseOrigin =
    ((import.meta.env.VITE_APP_ORIGIN as string | undefined)?.trim() ||
      (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
  const privacyPolicyUrl =
    (import.meta.env.VITE_PRIVACY_POLICY_URL as string | undefined) || '/privacy-policy.html';
  const deletionPolicyUrl =
    (import.meta.env.VITE_ACCOUNT_DELETION_URL as string | undefined) || '/delete-account.html';
  const termsUrl = (import.meta.env.VITE_TERMS_URL as string | undefined) || '/terms.html';

  const toAbsoluteUrl = (pathOrUrl: string) =>
    /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${baseOrigin}${pathOrUrl}`;

  const playConsoleUrls = [
    { key: 'privacy', label: 'Privacy Policy URL', url: toAbsoluteUrl(privacyPolicyUrl) },
    { key: 'deletion', label: 'Account Deletion URL', url: toAbsoluteUrl(deletionPolicyUrl) },
    { key: 'terms', label: 'Terms of Service URL', url: toAbsoluteUrl(termsUrl) },
    {
      key: 'assetlinks',
      label: 'Digital Asset Links URL',
      url: toAbsoluteUrl('/.well-known/assetlinks.json'),
    },
    {
      key: 'manifest',
      label: 'Web App Manifest URL',
      url: toAbsoluteUrl('/manifest.webmanifest'),
    },
  ];

  const handleCopyUrl = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrlKey(key);
      window.setTimeout(() => {
        setCopiedUrlKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors in restricted frames
    }
  };

  const handleConfirmCloudDeletion = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingCloud(true);
    setDeleteError(null);
    try {
      await onDeleteCloudAccount();
      setDeleteConfirmText('');
      onClose();
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'Unable to complete account deletion. Please try again.'
      );
    } finally {
      setDeletingCloud(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-app-border bg-app-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-app-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-app-accent" />
            <h2 id="help-modal-title" className="text-base font-semibold text-app-ink">
              Privacy Shield, Account &amp; Legal
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted hover:bg-app-subtle hover:text-app-ink"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-x-auto border-b border-app-border px-6 py-2.5">
          <div className="inline-flex gap-1 rounded-lg bg-app-bg p-1">
            {(
              [
                { id: 'shield', label: 'Privacy Shield', icon: Shield },
                { id: 'account', label: 'Account & Data', icon: UserX },
                { id: 'faq', label: 'Security FAQ', icon: HelpCircle },
                { id: 'about', label: 'Legal & Readiness', icon: Info },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-app-surface text-app-accent'
                    : 'text-app-muted hover:text-app-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-6">
          {tab === 'shield' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-app-border bg-app-bg p-3.5">
                  <div className="text-xs text-app-muted">Blinded Relay IP</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-app-ink tabular-nums">
                    {shield.maskedIp}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-app-muted tabular-nums">
                    Exit {shield.exitNode} · {shield.latencyMs}ms
                  </div>
                </div>
                <div className="rounded-lg border border-app-border bg-app-bg p-3.5">
                  <div className="text-xs text-app-muted">Virtual IEEE-802 MAC</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-app-ink tabular-nums">
                    {shield.virtualMac}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-app-muted tabular-nums">
                    Rotations this session: {shield.macRotations}
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-app-border bg-app-bg px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <EyeOff className="mt-0.5 h-4 w-4 text-app-accent" />
                  <div>
                    <div className="text-sm font-medium text-app-ink">
                      Tab-Switch Privacy Blur
                    </div>
                    <div className="text-xs text-app-muted">
                      Masks workspace content automatically whenever this browser tab loses focus.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={privacyBlurEnabled}
                  onChange={(e) => onTogglePrivacyBlur(e.target.checked)}
                  className="h-4 w-4 accent-[var(--theme-accent)]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-app-border bg-app-bg px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="h-4 w-4 text-app-accent" />
                  <div className="text-xs">
                    <div className="font-medium text-app-ink">
                      {account
                        ? `${account.displayName} (${account.identifier})`
                        : 'Guest Ephemeral Identity'}
                    </div>
                    <div className="text-app-muted">
                      {account?.twoFaEnabled
                        ? 'TOTP 2FA & Recovery Codes enabled'
                        : '2FA optional · configure in Identity Setup'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountSetup();
                  }}
                  className="rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border whitespace-nowrap shrink-0"
                >
                  {account ? 'Manage Identity' : 'Set Up Identity & 2FA'}
                </button>
              </div>

              {/* Biometric & Passkey (Keypass) Login Management */}
              <div className="space-y-3 rounded-lg border border-app-border bg-app-bg px-4 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-app-accent" />
                    <div className="text-xs">
                      <div className="font-medium text-app-ink">
                        Biometric &amp; Passkey (Keypass) Login
                      </div>
                      <div className="mt-0.5 text-app-muted">
                        Enroll Face ID, Touch ID, Windows Hello, Android Fingerprint, or a synced
                        Passkey / FIDO2 Security Key to sign in and unlock Bastonyx without typing a
                        passphrase.
                      </div>
                    </div>
                  </div>
                </div>

                {!account ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-app-border pt-2.5 text-xs">
                    <span className="text-app-muted">
                      Create a passwordless Biometric / Passkey identity or set up a Passphrase first.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAccountSetup();
                      }}
                      className="rounded-lg bg-app-btn px-3 py-1.5 text-xs font-semibold text-app-btn-fg whitespace-nowrap"
                    >
                      Set Up Biometric / Passkey Login
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 border-t border-app-border pt-2.5">
                    {enrolledCredentials.length > 0 && (
                      <div className="space-y-2">
                        {enrolledCredentials.map((cred) => {
                          const isTesting = biometricBusy === `testing:${cred.credentialIdBase64Url}`;
                          return (
                            <div
                              key={cred.credentialIdBase64Url}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-app-ink">
                                  {cred.label}{' '}
                                  <span className="font-mono text-[10px] uppercase text-app-accent">
                                    · {cred.kind === 'passkey' ? 'Passkey' : 'Biometric'}
                                  </span>
                                </div>
                                <div className="truncate font-mono text-[11px] text-app-muted">
                                  {getBiometricAlgorithmLabel(cred.publicKeyAlg)} · {cred.rpId}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={biometricBusy !== null}
                                  onClick={() => void handleTestCredential(cred)}
                                  className="rounded-md border border-app-border bg-app-bg px-2.5 py-1 text-[11px] font-medium text-app-ink hover:border-app-accent-border disabled:opacity-40"
                                >
                                  {isTesting ? 'Verifying...' : 'Test'}
                                </button>
                                <button
                                  type="button"
                                  disabled={biometricBusy !== null}
                                  onClick={() => handleRemoveCredential(cred.credentialIdBase64Url)}
                                  className="rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-40"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs">
                      <div>
                        <div className="font-medium text-app-ink">
                          Require Login on App Startup
                        </div>
                        <div className="text-[11px] text-app-muted">
                          Locks Bastonyx automatically when reopened until verified.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(account.requireLoginOnStart)}
                        onChange={(e) =>
                          onUpdateAccount({
                            ...account,
                            requireLoginOnStart: e.target.checked,
                          })
                        }
                        className="h-4 w-4 shrink-0 accent-[var(--theme-accent)]"
                      />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] text-app-muted">
                        {biometricSupport === null
                          ? 'Checking WebAuthn support...'
                          : biometricSupport.platformAvailable
                            ? 'Platform biometrics & Passkeys ready.'
                            : biometricSupport.reason || 'Passkeys supported.'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={
                            biometricBusy !== null ||
                            !biometricSupport?.supported ||
                            !biometricSupport?.platformAvailable
                          }
                          onClick={() => void handleEnrollCredential('biometric')}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-app-btn px-3 py-1.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
                        >
                          <Fingerprint className="h-3.5 w-3.5" />
                          {biometricBusy === 'enrolling:biometric'
                            ? 'Enrolling...'
                            : `Add ${platformLabel}`}
                        </button>
                        <button
                          type="button"
                          disabled={biometricBusy !== null || !biometricSupport?.passkeySupported}
                          onClick={() => void handleEnrollCredential('passkey')}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-semibold text-app-ink hover:border-app-accent-border disabled:opacity-40"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-app-accent" />
                          {biometricBusy === 'enrolling:passkey'
                            ? 'Registering...'
                            : 'Add Passkey / Key'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {biometricFeedback && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      biometricFeedback.kind === 'success'
                        ? 'border-app-accent-border bg-app-accent-soft text-app-ink'
                        : 'border-red-500/40 bg-red-500/10 text-red-400'
                    }`}
                  >
                    {biometricFeedback.text}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onRotateShield}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate Relay IP &amp; Virtual MAC Now
                </button>
              </div>
            </div>
          )}

          {tab === 'account' && (
            <div className="space-y-4">
              {/* Local Identity Lock Screen record */}
              <div className="rounded-lg border border-app-border bg-app-bg p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-app-ink">
                      Local Device Identity &amp; Lock Screen
                    </div>
                    <div className="mt-0.5 text-xs text-app-muted">
                      {account
                        ? `Configured locally for ${account.displayName} (${account.identifier}).`
                        : 'No local identity lock screen record stored on this device.'}
                    </div>
                  </div>
                  {account && (
                    <button
                      type="button"
                      onClick={onClearLocalAccount}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3 py-1.5 text-xs font-medium text-app-ink hover:border-red-500/40 hover:text-red-400 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove Local Identity
                    </button>
                  )}
                </div>
              </div>

              {/* Google Play Mandatory Permanent Cloud Account & Data Deletion */}
              <div className="rounded-lg border border-red-500/35 bg-red-500/5 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-app-ink">
                      Permanently Delete Cloud Account &amp; Data
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-app-muted">
                      Complies with Google Play Data Safety deletion requirements. Permanently
                      removes your Firebase Authentication account, public cryptographic profile (
                      <code className="text-app-ink">/profiles</code>), room refs, cloud room
                      memberships, owned rooms/invites, local identity record, and volatile RAM
                      workspace. Encrypted <code className="text-app-ink">.bstx</code> backups in
                      your personal Google Drive remain under your control and can be deleted in
                      Backups or Google Drive.
                    </p>
                  </div>
                </div>

                {googleUser ? (
                  <div className="space-y-2.5 border-t border-red-500/20 pt-3">
                    <div className="text-xs text-app-muted">
                      Signed in as{' '}
                      <strong className="text-app-ink">
                        {googleUser.email ?? googleUser.displayName ?? googleUser.uid}
                      </strong>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder='Type "DELETE" to confirm permanent erasure'
                        className="flex-1 rounded-lg border border-app-border bg-app-bg px-3 py-2 font-mono text-xs text-app-ink placeholder:text-app-muted focus:border-red-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={
                          deletingCloud || deleteConfirmText.trim().toUpperCase() !== 'DELETE'
                        }
                        onClick={() => void handleConfirmCloudDeletion()}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-opacity hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        {deletingCloud ? 'Deleting Account...' : 'Delete Cloud Account'}
                      </button>
                    </div>

                    {deleteError && (
                      <div className="text-xs text-red-400" role="alert">
                        {deleteError}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-md border border-app-border bg-app-bg px-3 py-2 text-xs text-app-muted">
                    You are not currently signed in with Google. Sign in via{' '}
                    <strong className="text-app-ink">Backups</strong> to delete an existing cloud
                    account, or review{' '}
                    <a
                      href={deletionPolicyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-app-accent underline"
                    >
                      public deletion instructions
                    </a>
                    .
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'faq' && (
            <div className="divide-y divide-app-border">
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} className="py-3.5 first:pt-0 last:pb-0">
                  <h3 className="text-sm font-semibold text-app-ink">{item.q}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-app-muted">{item.a}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'about' && (
            <div className="space-y-4 text-sm text-app-muted">
              <div>
                <h3 className="text-base font-semibold text-app-ink">Bastonyx Messenger v2.0</h3>
                <p className="mt-1 text-xs leading-relaxed">
                  Zero-knowledge, memory-only private messaging PWA utilizing standard Web Crypto
                  API primitives (ECDH P-384 per-member key wrapping, ECDSA P-384 signing,
                  HKDF-SHA384, AES-256-GCM 128-bit tag), mandatory disappearing burn timers with
                  Firestore TTL, MediaRecorder voice notes, WebRTC encrypted calls, and portable
                  PBKDF2-protected .bstx archives.
                </p>
              </div>

              <div className="rounded-lg border border-app-border bg-app-bg p-3.5 font-mono text-xs text-app-ink">
                Cipher Suite: ECDH-P384 (Wrapped) · ECDSA-P384 · HKDF-SHA384 · AES-256-GCM
              </div>

              {/* Production & Play Store Readiness Summary */}
              <div className="rounded-lg border border-app-border bg-app-bg p-4 space-y-2">
                <div className="text-xs font-semibold text-app-ink">
                  Production &amp; Play Store Compliance Status
                </div>
                <ul className="space-y-1.5 text-xs text-app-muted">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-app-accent" />
                    <span>Zero-knowledge per-member ECDH P-384 wrapped room keys active</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-app-accent" />
                    <span>Firestore TTL (expireAt) written on all packets &amp; WebRTC signals</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-app-accent" />
                    <span>In-app &amp; public Account/Data Deletion + Privacy Policy ready</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-app-accent" />
                    <span>WebRTC ICE Transport: {iceBundle.summary}</span>
                  </li>
                </ul>
              </div>

              {/* Public Legal Links */}
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={privacyPolicyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border"
                >
                  <FileText className="h-3.5 w-3.5 text-app-accent" />
                  Privacy Policy
                  <ExternalLink className="h-3 w-3 text-app-muted" />
                </a>
                <a
                  href={deletionPolicyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border"
                >
                  <UserX className="h-3.5 w-3.5 text-app-accent" />
                  Data Deletion Guide
                  <ExternalLink className="h-3 w-3 text-app-muted" />
                </a>
                <a
                  href={termsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border"
                >
                  <FileText className="h-3.5 w-3.5 text-app-accent" />
                  Terms of Service
                  <ExternalLink className="h-3 w-3 text-app-muted" />
                </a>
              </div>

              {/* Copyable Play Console & Google OAuth Verification URLs */}
              <div className="rounded-lg border border-app-border bg-app-bg p-4 space-y-2.5">
                <div className="text-xs font-semibold text-app-ink">
                  Play Console &amp; OAuth Verification URLs
                </div>
                <div className="space-y-1.5">
                  {playConsoleUrls.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-md border border-app-border bg-app-surface px-3 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-app-ink">{item.label}</div>
                        <div className="truncate font-mono text-[11px] text-app-muted">
                          {item.url}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(item.key, item.url)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-app-border bg-app-bg px-2 text-[11px] font-medium text-app-ink hover:border-app-accent-border whitespace-nowrap shrink-0"
                      >
                        {copiedUrlKey === item.key ? (
                          <>
                            <Check className="h-3 w-3 text-app-accent" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3 text-app-muted" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
