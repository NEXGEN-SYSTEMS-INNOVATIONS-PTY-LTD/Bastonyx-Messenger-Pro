import { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  Mail,
  Phone,
  X,
} from 'lucide-react';
import { BRAND_LOGO_URL } from '../lib/brand';
import {
  COUNTRY_CODES,
  buildOtpAuthUri,
  computeTotpCode,
  evaluatePassphrase,
  generate6DigitCode,
  generateBase32Secret,
  generateRecoveryCodes,
  getPassphraseError,
  hashPassphrase,
  hashRecoveryCode,
  saveLocalAccount,
  validateGlobalEmail,
  validateIntlPhone,
  verifyTotpCode,
  type LocalAccountRecord,
} from '../lib/autonomousShield';
import {
  applyVerifiedSignCount,
  detectPlatformBiometricLabel,
  formatWebAuthnError,
  getBiometricAlgorithmLabel,
  getBiometricSupportStatus,
  getEnrolledLoginCredentials,
  registerLoginCredential,
  verifyAnyEnrolledCredential,
  type BiometricSupportStatus,
  type LoginCredentialKind,
} from '../lib/webauthnBiometrics';

interface OnboardingFlowProps {
  existingAccount: LocalAccountRecord | null;
  onComplete: (account: LocalAccountRecord) => void;
  onClose: () => void;
}

const TOUR_STEPS = [
  {
    title: '01. CNSA P-384 End-to-End Chats',
    detail:
      'Every thread establishes ephemeral ECDH P-384 keys, HKDF-SHA384 derivation, ECDSA P-384 signatures, and AES-256-GCM encryption strictly in memory.',
  },
  {
    title: '02. Multi-Device Encrypted Cloud Relay',
    detail:
      'Sign in with Google to create or join cross-device cloud rooms via BSTX invite codes. Only AES-256-GCM ciphertext packets ever leave your browser.',
  },
  {
    title: '03. Encrypted Voice Notes & WebRTC Calls',
    detail:
      'Record in-memory voice notes with MediaRecorder or place peer-to-peer DTLS-SRTP voice/video calls with live camera preview, WebRTC signaling, and SDP fingerprint SAS verification.',
  },
  {
    title: '04. Portable .bstx Backups & Google Drive Sync',
    detail:
      'Seal conversations, media blobs, and custom themes into 600,000-round PBKDF2 + AES-256-GCM .bstx archives—download locally, dry-run verify, or sync with Google Drive.',
  },
  {
    title: '05. Biometric, Passkey & Passphrase Lock',
    detail:
      'Lock and unlock the workspace anytime with hardware Face ID, Touch ID, Passkeys / Security Keys, or your SHA-384 passphrase and TOTP recovery codes.',
  },
];

export default function OnboardingFlow({
  existingAccount,
  onComplete,
  onClose,
}: OnboardingFlowProps) {
  const [authTab, setAuthTab] = useState<'passkey' | 'passphrase'>('passkey');
  const [step, setStep] = useState<'account' | 'verify' | '2fa' | 'recovery' | 'tour'>('account');
  const [displayName, setDisplayName] = useState(existingAccount?.displayName ?? '');
  const [passkeyHandle, setPasskeyHandle] = useState(
    existingAccount?.identifier ?? ''
  );
  const [passkeyLabel, setPasskeyLabel] = useState('');
  const [requireLoginOnStart, setRequireLoginOnStart] = useState(
    existingAccount?.requireLoginOnStart ?? true
  );
  const [method, setMethod] = useState<'email' | 'phone'>(
    existingAccount?.method === 'phone' ? 'phone' : 'email'
  );
  const [email, setEmail] = useState(
    existingAccount?.method === 'email' ? existingAccount.identifier : ''
  );
  const [countryCode, setCountryCode] = useState<string>(COUNTRY_CODES[0].code);
  const [customCode, setCustomCode] = useState('');
  const [phone, setPhone] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [verifiedIdentifier, setVerifiedIdentifier] = useState(existingAccount?.identifier ?? '');
  const [issuedCode, setIssuedCode] = useState('');
  const [enteredCode, setEnteredCode] = useState('');

  const [enable2FA, setEnable2FA] = useState(existingAccount?.twoFaEnabled ?? true);
  const [twoFaSecret] = useState(() => existingAccount?.twoFaSecret ?? generateBase32Secret());
  const [liveTotp, setLiveTotp] = useState('000000');
  const [totpInput, setTotpInput] = useState('');

  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [copiedOtpUri, setCopiedOtpUri] = useState(false);

  const [tourIndex, setTourIndex] = useState(0);
  const [pendingRecord, setPendingRecord] = useState<LocalAccountRecord | null>(null);

  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);
  const [webAuthnBusy, setWebAuthnBusy] = useState<'login' | 'biometric' | 'passkey' | null>(null);

  const passEval = evaluatePassphrase(passphrase);
  const enrolledCredentials = getEnrolledLoginCredentials(existingAccount);
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const hostCredentials = enrolledCredentials.filter((c) => c.rpId === currentHost);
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

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const code = await computeTotpCode(twoFaSecret);
      if (active) setLiveTotp(code);
    };
    void refresh();
    const id = window.setInterval(() => void refresh(), 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [twoFaSecret]);

  const handlePasskeySignIn = async () => {
    if (!existingAccount || hostCredentials.length === 0 || webAuthnBusy) return;
    setError(null);
    setSuccessMsg(null);
    setWebAuthnBusy('login');
    try {
      const verified = await verifyAnyEnrolledCredential(hostCredentials);
      const updated = applyVerifiedSignCount(
        existingAccount,
        verified.credentialIdBase64Url,
        verified.nextSignCount
      );
      saveLocalAccount(updated);
      onComplete(updated);
      onClose();
    } catch (err) {
      setError(formatWebAuthnError(err));
    } finally {
      setWebAuthnBusy(null);
    }
  };

  const handleEnrollPasskeyLogin = async (mode: LoginCredentialKind) => {
    if (webAuthnBusy) return;
    setError(null);
    setSuccessMsg(null);

    const trimmedName = (displayName || existingAccount?.displayName || '').trim();
    if (trimmedName.length < 2) {
      setError('Enter a display name (at least 2 characters) before registering a Biometric or Passkey.');
      return;
    }

    const fallbackSlug = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '') || 'operator';
    const resolvedIdentifier =
      (passkeyHandle || existingAccount?.identifier || '').trim() || `${fallbackSlug}@passkey.local`;

    setWebAuthnBusy(mode);
    try {
      const newCred = await registerLoginCredential(
        {
          displayName: trimmedName,
          identifier: resolvedIdentifier,
        },
        mode,
        {
          label: passkeyLabel.trim() || undefined,
          excludeCredentialIds: enrolledCredentials.map((c) => c.credentialIdBase64Url),
        }
      );

      const mergedCredentials = [
        ...enrolledCredentials.filter(
          (c) => c.credentialIdBase64Url !== newCred.credentialIdBase64Url
        ),
        newCred,
      ];

      const record: LocalAccountRecord = existingAccount
        ? {
            ...existingAccount,
            displayName: trimmedName,
            identifier: resolvedIdentifier,
            biometricCredential: existingAccount.biometricCredential ?? newCred,
            passkeys: mergedCredentials,
            requireLoginOnStart,
          }
        : {
            displayName: trimmedName,
            identifier: resolvedIdentifier,
            method: 'passkey',
            passHashHex: '',
            twoFaEnabled: false,
            twoFaSecret: null,
            biometricCredential: newCred,
            passkeys: mergedCredentials,
            requireLoginOnStart,
            createdAt: new Date().toISOString(),
          };

      saveLocalAccount(record);
      setPasskeyLabel('');
      setSuccessMsg(
        `${newCred.label} registered (${getBiometricAlgorithmLabel(newCred.publicKeyAlg)}).`
      );
      onComplete(record);
      onClose();
    } catch (err) {
      setError(formatWebAuthnError(err));
    } finally {
      setWebAuthnBusy(null);
    }
  };

  const handleAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (displayName.trim().length < 2) {
      setError('Enter a display name (at least 2 characters).');
      return;
    }

    const idResult =
      method === 'email'
        ? validateGlobalEmail(email)
        : validateIntlPhone(countryCode, customCode, phone);

    if (!idResult.ok) {
      setError(idResult.error);
      return;
    }

    const passErr = getPassphraseError(passphrase);
    if (passErr) {
      setError(passErr);
      return;
    }

    setVerifiedIdentifier(idResult.identifier);
    const code = generate6DigitCode();
    setIssuedCode(code);
    setEnteredCode('');
    setStep('verify');
  };

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (enteredCode.trim() !== issuedCode) {
      setError('Verification code does not match the 6-digit code shown above.');
      return;
    }
    setStep('2fa');
  };

  const handle2FASubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (enable2FA) {
      const validTotp = await verifyTotpCode(twoFaSecret, totpInput);
      if (!validTotp) {
        setError('Enter the current 6-digit RFC 6238 TOTP code to confirm 2FA enrollment.');
        return;
      }
    }

    const passHashHex = await hashPassphrase(verifiedIdentifier, passphrase);
    let generatedCodes: string[] = [];
    let recoveryHashes: string[] | undefined;

    if (enable2FA) {
      generatedCodes = generateRecoveryCodes(8);
      recoveryHashes = await Promise.all(generatedCodes.map((c) => hashRecoveryCode(c)));
      setRecoveryCodes(generatedCodes);
    }

    const preservePasskeys =
      existingAccount &&
      (existingAccount.identifier === verifiedIdentifier || existingAccount.method === 'passkey')
        ? enrolledCredentials
        : [];

    const record: LocalAccountRecord = {
      displayName: displayName.trim(),
      identifier: verifiedIdentifier,
      method,
      passHashHex,
      twoFaEnabled: enable2FA,
      twoFaSecret: enable2FA ? twoFaSecret : null,
      recoveryCodeHashes: recoveryHashes,
      biometricCredential: preservePasskeys[0] ?? null,
      passkeys: preservePasskeys,
      requireLoginOnStart: existingAccount?.requireLoginOnStart ?? false,
      createdAt: existingAccount?.createdAt ?? new Date().toISOString(),
    };

    saveLocalAccount(record);
    setPendingRecord(record);
    setTourIndex(0);
    setStep(enable2FA ? 'recovery' : 'tour');
  };

  const downloadRecoveryCodes = () => {
    const content = [
      'Bastonyx Messenger — Single-Use 2FA Recovery Codes',
      `Identity: ${verifiedIdentifier}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      ...recoveryCodes.map((c, idx) => `${idx + 1}. ${c}`),
      '',
      'Store these codes offline. Each code can unlock your workspace once if your authenticator is unavailable.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bastonyx-2fa-recovery-codes.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const finishOnboarding = () => {
    if (pendingRecord) {
      onComplete(pendingRecord);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-app-border bg-app-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-app-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <img
              src={BRAND_LOGO_URL}
              alt="Bastonyx Messenger"
              className="h-8 w-8 shrink-0 rounded-lg border border-app-accent-border/70 object-cover"
            />
            <h2 id="onboarding-title" className="text-base font-semibold text-app-ink">
              {existingAccount ? 'Biometric, Passkey & Identity Login' : 'Bastonyx Login & Identity'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted transition-colors hover:bg-app-subtle hover:text-app-ink"
            aria-label="Close setup modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher: Biometric / Passkey vs Passphrase & 2FA */}
        <div className="border-b border-app-border px-6 py-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-app-bg p-1">
            <button
              type="button"
              onClick={() => {
                setAuthTab('passkey');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                authTab === 'passkey'
                  ? 'bg-app-surface text-app-accent'
                  : 'text-app-muted hover:text-app-ink'
              }`}
            >
              <Fingerprint className="h-3.5 w-3.5" />
              Biometric / Passkey
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('passphrase');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                authTab === 'passphrase'
                  ? 'bg-app-surface text-app-accent'
                  : 'text-app-muted hover:text-app-ink'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Passphrase &amp; 2FA
            </button>
          </div>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-4 rounded-lg border border-app-accent-border bg-app-accent-soft px-3.5 py-2.5 text-xs text-app-ink">
              {successMsg}
            </div>
          )}

          {authTab === 'passkey' && (
            <div className="space-y-4">
              {existingAccount && hostCredentials.length > 0 && (
                <div className="space-y-3 rounded-lg border border-app-accent-border bg-app-bg p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-app-ink">
                        Sign In as {existingAccount.displayName}
                      </div>
                      <div className="truncate text-xs text-app-muted">
                        {existingAccount.identifier} · {hostCredentials.length}{' '}
                        {hostCredentials.length === 1 ? 'passkey' : 'passkeys'} enrolled
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={webAuthnBusy !== null}
                    onClick={() => void handlePasskeySignIn()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <Fingerprint className="h-4 w-4" />
                    {webAuthnBusy === 'login'
                      ? 'Waiting for Biometric / Passkey...'
                      : 'Sign In with Biometric / Passkey'}
                  </button>
                </div>
              )}

              <div className="space-y-3.5 rounded-lg border border-app-border bg-app-bg p-4">
                <div>
                  <h3 className="text-sm font-semibold text-app-ink">
                    {existingAccount
                      ? 'Register Another Biometric or Passkey'
                      : 'Passwordless Biometric / Passkey Login'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-app-muted">
                    Use hardware-backed Face ID, Touch ID, Windows Hello, Android Fingerprint, or a
                    synced Passkey / FIDO2 Security Key (iCloud Keychain, Google Password Manager,
                    YubiKey). Private keys never leave your device.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-app-muted">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-lg border border-app-border bg-app-surface px-3.5 py-2 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-app-muted">
                      Email or Handle (Optional)
                    </label>
                    <input
                      type="text"
                      value={passkeyHandle}
                      onChange={(e) => setPasskeyHandle(e.target.value)}
                      placeholder="alex@proton.me"
                      className="w-full rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-app-muted">
                      Key Label (Optional)
                    </label>
                    <input
                      type="text"
                      value={passkeyLabel}
                      onChange={(e) => setPasskeyLabel(e.target.value)}
                      placeholder="e.g. MacBook Touch ID / YubiKey"
                      className="w-full rounded-lg border border-app-border bg-app-surface px-3 py-2 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-app-border bg-app-surface px-3.5 py-2.5">
                  <div className="text-xs">
                    <div className="font-medium text-app-ink">
                      Require Biometric / Passkey Login on Startup
                    </div>
                    <div className="text-app-muted">
                      Prompts for hardware verification when you reopen Bastonyx.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={requireLoginOnStart}
                    onChange={(e) => setRequireLoginOnStart(e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[var(--theme-accent)]"
                  />
                </label>

                {biometricSupport && !biometricSupport.supported && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {biometricSupport.reason}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={
                      webAuthnBusy !== null ||
                      !biometricSupport?.supported ||
                      !biometricSupport?.platformAvailable
                    }
                    onClick={() => void handleEnrollPasskeyLogin('biometric')}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-app-btn px-3.5 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <Fingerprint className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {webAuthnBusy === 'biometric'
                        ? 'Enrolling...'
                        : `Use ${platformLabel}`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={webAuthnBusy !== null || !biometricSupport?.passkeySupported}
                    onClick={() => void handleEnrollPasskeyLogin('passkey')}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-app-border bg-app-surface px-3.5 py-2.5 text-xs font-semibold text-app-ink transition-colors hover:border-app-accent-border disabled:opacity-40"
                  >
                    <KeyRound className="h-4 w-4 shrink-0 text-app-accent" />
                    <span className="truncate">
                      {webAuthnBusy === 'passkey' ? 'Registering...' : 'Use Passkey / Key'}
                    </span>
                  </button>
                </div>

                {biometricSupport?.supported && !biometricSupport.platformAvailable && (
                  <p className="text-[11px] text-app-muted">
                    No built-in fingerprint/face sensor detected on this device—use{' '}
                    <span className="font-medium text-app-ink">Use Passkey / Key</span> for a phone
                    QR passkey, password manager passkey, or USB/NFC security key.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-1 text-xs text-app-muted">
                <span>Prefer a backup password?</span>
                <button
                  type="button"
                  onClick={() => setAuthTab('passphrase')}
                  className="font-medium text-app-accent hover:underline"
                >
                  Configure Passphrase &amp; 2FA →
                </button>
              </div>
            </div>
          )}

          {authTab === 'passphrase' && (
            <>
              {/* Step Progress */}
              <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-app-muted">
                <span className={step === 'account' ? 'font-semibold text-app-accent' : ''}>
                  1. Identity
                </span>
                <span aria-hidden="true">/</span>
                <span className={step === 'verify' ? 'font-semibold text-app-accent' : ''}>
                  2. Verify
                </span>
                <span aria-hidden="true">/</span>
                <span className={step === '2fa' ? 'font-semibold text-app-accent' : ''}>
                  3. 2FA
                </span>
                <span aria-hidden="true">/</span>
                <span className={step === 'recovery' ? 'font-semibold text-app-accent' : ''}>
                  4. Recovery Codes
                </span>
                <span aria-hidden="true">/</span>
                <span className={step === 'tour' ? 'font-semibold text-app-accent' : ''}>
                  5. Tour
                </span>
              </div>

              {step === 'account' && (
                <form onSubmit={handleAccountSubmit} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-app-muted">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-app-muted">
                      Local Identity Handle Format (Stored On-Device Only)
                    </span>
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-app-border bg-app-bg p-1">
                      <button
                        type="button"
                        onClick={() => setMethod('email')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                          method === 'email'
                            ? 'bg-app-surface text-app-ink'
                            : 'text-app-muted hover:text-app-ink'
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Global Email
                      </button>
                      <button
                        type="button"
                        onClick={() => setMethod('phone')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
                          method === 'phone'
                            ? 'bg-app-surface text-app-ink'
                            : 'text-app-muted hover:text-app-ink'
                        }`}
                      >
                        <Phone className="h-3.5 w-3.5" />
                        International Phone
                      </button>
                    </div>
                  </div>

                  {method === 'email' ? (
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-app-muted">
                        Email Address (Gmail, Outlook, iCloud, Proton, Yahoo, etc.)
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="alex@proton.me"
                        className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-5">
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Country Code
                        </label>
                        <select
                          value={countryCode}
                          onChange={(e) => setCountryCode(e.target.value)}
                          className="w-full rounded-lg border border-app-border bg-app-bg px-2.5 py-2 text-sm text-app-ink focus:border-app-accent focus:outline-none"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                          <option value="custom">Custom (+...)</option>
                        </select>
                      </div>
                      {countryCode === 'custom' && (
                        <div className="col-span-3">
                          <label className="mb-1.5 block text-xs font-medium text-app-muted">
                            Code
                          </label>
                          <input
                            type="text"
                            value={customCode}
                            onChange={(e) => setCustomCode(e.target.value)}
                            placeholder="+61"
                            className="w-full rounded-lg border border-app-border bg-app-bg px-2.5 py-2 text-sm text-app-ink focus:border-app-accent focus:outline-none"
                          />
                        </div>
                      )}
                      <div className={countryCode === 'custom' ? 'col-span-4' : 'col-span-7'}>
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="412 345 678"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3 py-2 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-app-muted">
                      Local Identity Passphrase (Used to unlock workspace)
                    </label>
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Example: Bastonyx9!"
                      className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                    />
                    <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs text-app-muted">
                      <span className={passEval.exactOneUpper ? 'text-app-accent' : ''}>
                        {passEval.exactOneUpper ? '✓' : '·'} Strictly 1 uppercase ({passEval.upperCount})
                      </span>
                      <span className={passEval.hasLower ? 'text-app-accent' : ''}>
                        {passEval.hasLower ? '✓' : '·'} 1+ lowercase letter
                      </span>
                      <span className={passEval.hasNum ? 'text-app-accent' : ''}>
                        {passEval.hasNum ? '✓' : '·'} 1+ number
                      </span>
                      <span className={passEval.hasSpec ? 'text-app-accent' : ''}>
                        {passEval.hasSpec ? '✓' : '·'} 1+ special character
                      </span>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-lg border border-app-border px-4 py-2 text-xs font-medium text-app-muted hover:text-app-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90"
                    >
                      Continue to Local Confirmation
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>
              )}

              {step === 'verify' && (
                <form onSubmit={handleVerifySubmit} className="space-y-4">
                  <p className="text-sm text-app-muted">
                    On-device setup confirmation code for{' '}
                    <span className="font-medium text-app-ink">{verifiedIdentifier}</span>{' '}
                    <span className="text-xs">(generated locally; no SMS or email leaves your device)</span>:
                  </p>
                  <div className="rounded-lg border border-app-accent-border bg-app-accent-soft px-4 py-3 text-center">
                    <span className="font-mono text-2xl font-semibold tracking-[0.25em] text-app-accent tabular-nums">
                      {issuedCode}
                    </span>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-app-muted">
                      Confirm 6-Digit Code
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={enteredCode}
                      onChange={(e) => setEnteredCode(e.target.value)}
                      placeholder="Enter 6 digits"
                      className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2 font-mono text-sm tracking-widest text-app-ink focus:border-app-accent focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep('account')}
                      className="text-xs font-medium text-app-muted hover:text-app-ink"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                    >
                      Verify &amp; Continue
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>
              )}

              {step === '2fa' && (
                <form onSubmit={(e) => void handle2FASubmit(e)} className="space-y-4">
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-app-border bg-app-bg px-4 py-3">
                    <div>
                      <div className="text-sm font-medium text-app-ink">
                        Enable Time-Based 2FA (TOTP) + Recovery Codes
                      </div>
                      <div className="text-xs text-app-muted">
                        Protects workspace unlock with a rotating 6-digit code and 8 single-use recovery codes.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enable2FA}
                      onChange={(e) => setEnable2FA(e.target.checked)}
                      className="h-4 w-4 accent-[var(--theme-accent)]"
                    />
                  </label>

                  {enable2FA && (
                    <div className="space-y-3 rounded-lg border border-app-border bg-app-bg p-4">
                      <div className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-app-muted">RFC 6238 Base32 Secret (SHA-1 · 30s)</span>
                          <button
                            type="button"
                            onClick={() => {
                              const uri = buildOtpAuthUri(
                                verifiedIdentifier || 'member@bastonyx.app',
                                twoFaSecret
                              );
                              void navigator.clipboard?.writeText(uri);
                              setCopiedOtpUri(true);
                              window.setTimeout(() => setCopiedOtpUri(false), 2000);
                            }}
                            className="inline-flex items-center gap-1 font-medium text-app-accent hover:underline"
                          >
                            <Copy className="h-3 w-3" />
                            <span>{copiedOtpUri ? 'Copied otpauth:// URI' : 'Copy otpauth:// URI'}</span>
                          </button>
                        </div>
                        <div className="break-all rounded border border-app-border bg-app-surface px-2.5 py-1.5 font-mono text-[11px] text-app-ink">
                          {twoFaSecret}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1 text-app-muted">
                          <KeyRound className="h-3.5 w-3.5 text-app-accent" />
                          Current 30s Authenticator Code
                        </span>
                        <span className="font-mono text-sm font-semibold text-app-accent tabular-nums">
                          {liveTotp}
                        </span>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-app-muted">
                          Enter current TOTP code to confirm
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={totpInput}
                          onChange={(e) => setTotpInput(e.target.value)}
                          placeholder={liveTotp}
                          className="w-full rounded-lg border border-app-border bg-app-surface px-3 py-2 font-mono text-sm tracking-widest text-app-ink focus:border-app-accent focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep('verify')}
                      className="text-xs font-medium text-app-muted hover:text-app-ink"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                    >
                      {enable2FA ? 'Generate Recovery Codes' : 'Save Identity'}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>
              )}

              {step === 'recovery' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-app-ink">
                      Save Your 8 Single-Use 2FA Recovery Codes
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-app-muted">
                      Only SHA-384 hashes of these codes are stored locally. Save or download them now
                      so you can unlock your workspace if your authenticator is unavailable.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-app-border bg-app-bg p-4 font-mono text-xs text-app-ink">
                    {recoveryCodes.map((code) => (
                      <div
                        key={code}
                        className="rounded border border-app-border bg-app-surface px-3 py-1.5 text-center tracking-wider tabular-nums"
                      >
                        {code}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(recoveryCodes.join('\n'));
                          setCopiedRecovery(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
                      >
                        {copiedRecovery ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedRecovery ? 'Copied All' : 'Copy All'}
                      </button>
                      <button
                        type="button"
                        onClick={downloadRecoveryCodes}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download .txt
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setStep('tour')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                    >
                      I Saved These Codes
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {step === 'tour' && (
                <div className="space-y-5">
                  <div className="rounded-lg border border-app-border bg-app-bg p-5">
                    <div className="text-xs font-medium text-app-accent tabular-nums">
                      Step {tourIndex + 1} of {TOUR_STEPS.length}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-app-ink">
                      {TOUR_STEPS[tourIndex].title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-app-muted">
                      {TOUR_STEPS[tourIndex].detail}
                    </p>
                  </div>

                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={finishOnboarding}
                      className="text-xs font-medium text-app-muted hover:text-app-ink"
                    >
                      Skip Tour
                    </button>
                    <div className="flex items-center gap-2">
                      {tourIndex > 0 && (
                        <button
                          type="button"
                          onClick={() => setTourIndex((i) => i - 1)}
                          className="rounded-lg border border-app-border px-3.5 py-2 text-xs font-medium text-app-ink"
                        >
                          Previous
                        </button>
                      )}
                      {tourIndex < TOUR_STEPS.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => setTourIndex((i) => i + 1)}
                          className="inline-flex items-center gap-1 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                        >
                          Next
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={finishOnboarding}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                        >
                          Enter Workspace
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
