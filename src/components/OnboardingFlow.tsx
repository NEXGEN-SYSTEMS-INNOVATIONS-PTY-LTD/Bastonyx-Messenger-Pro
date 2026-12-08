import { useEffect, useState } from 'react';
import { Check, ChevronRight, KeyRound, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import {
  COUNTRY_CODES,
  computeTotpCode,
  evaluatePassphrase,
  generate6DigitCode,
  generateBase32Secret,
  getPassphraseError,
  hashPassphrase,
  saveLocalAccount,
  validateGlobalEmail,
  validateIntlPhone,
  type LocalAccountRecord,
} from '../lib/autonomousShield';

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
    title: '02. Mandatory Burn Timers',
    detail:
      'Set disappearing message timers between 1 minute and 1 hour. Expired entries are scrubbed automatically from workspace memory.',
  },
  {
    title: '03. Encrypted Voice Notes & Calls',
    detail:
      'Record in-memory voice notes with MediaRecorder or launch isolated voice/video call sessions featuring 15-second automatic key rotation and SAS codes.',
  },
  {
    title: '04. Portable .bstx Backups',
    detail:
      'Seal conversations, media blobs, and custom themes into 600,000-round PBKDF2 + AES-256-GCM .bstx archives whenever you need offline persistence.',
  },
  {
    title: '05. Autonomous Privacy Shield',
    detail:
      'Background relay IP masking, virtual IEEE-802 MAC rotation, and instant tab-switch blur keep your workspace guarded without leaving disk traces.',
  },
];

export default function OnboardingFlow({
  existingAccount,
  onComplete,
  onClose,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<'account' | 'verify' | '2fa' | 'tour'>('account');
  const [displayName, setDisplayName] = useState(existingAccount?.displayName ?? '');
  const [method, setMethod] = useState<'email' | 'phone'>(existingAccount?.method ?? 'email');
  const [email, setEmail] = useState(existingAccount?.method === 'email' ? existingAccount.identifier : '');
  const [countryCode, setCountryCode] = useState<string>(COUNTRY_CODES[0].code);
  const [customCode, setCustomCode] = useState('');
  const [phone, setPhone] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [verifiedIdentifier, setVerifiedIdentifier] = useState(existingAccount?.identifier ?? '');
  const [issuedCode, setIssuedCode] = useState('');
  const [enteredCode, setEnteredCode] = useState('');

  const [enable2FA, setEnable2FA] = useState(existingAccount?.twoFaEnabled ?? true);
  const [twoFaSecret] = useState(() => existingAccount?.twoFaSecret ?? generateBase32Secret());
  const [liveTotp, setLiveTotp] = useState('000000');
  const [totpInput, setTotpInput] = useState('');
  const [tourIndex, setTourIndex] = useState(0);
  const [pendingRecord, setPendingRecord] = useState<LocalAccountRecord | null>(null);

  const passEval = evaluatePassphrase(passphrase);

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

    if (enable2FA && totpInput.trim() !== liveTotp) {
      setError('Enter the current 6-digit TOTP code to confirm 2FA enrollment.');
      return;
    }

    const passHashHex = await hashPassphrase(verifiedIdentifier, passphrase);
    const record: LocalAccountRecord = {
      displayName: displayName.trim(),
      identifier: verifiedIdentifier,
      method,
      passHashHex,
      twoFaEnabled: enable2FA,
      twoFaSecret: enable2FA ? twoFaSecret : null,
      createdAt: existingAccount?.createdAt ?? new Date().toISOString(),
    };

    saveLocalAccount(record);
    setPendingRecord(record);
    setTourIndex(0);
    setStep('tour');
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
      <div className="w-full max-w-lg rounded-xl border border-app-border bg-app-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-app-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-app-accent" />
            <h2 id="onboarding-title" className="text-base font-semibold text-app-ink">
              {existingAccount ? 'Account & Security Setup' : 'Bastonyx Identity Setup'}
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

        <div className="p-6">
          {/* Step Progress */}
          <div className="mb-5 flex items-center gap-2 text-xs text-app-muted">
            <span className={step === 'account' ? 'font-semibold text-app-accent' : ''}>
              1. Identity
            </span>
            <span aria-hidden="true">/</span>
            <span className={step === 'verify' ? 'font-semibold text-app-accent' : ''}>
              2. Verify
            </span>
            <span aria-hidden="true">/</span>
            <span className={step === '2fa' ? 'font-semibold text-app-accent' : ''}>
              3. Optional 2FA
            </span>
            <span aria-hidden="true">/</span>
            <span className={step === 'tour' ? 'font-semibold text-app-accent' : ''}>
              4. Tour
            </span>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {error}
            </div>
          )}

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
                  Verification Channel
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
                  Local Identity Passphrase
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
                  Generate Verification Code
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
          )}

          {step === 'verify' && (
            <form onSubmit={handleVerifySubmit} className="space-y-4">
              <p className="text-sm text-app-muted">
                Local one-time verification code issued for{' '}
                <span className="font-medium text-app-ink">{verifiedIdentifier}</span>:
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
                  Verify & Continue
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
                    Enable Time-Based 2FA (TOTP)
                  </div>
                  <div className="text-xs text-app-muted">
                    Derives a rotating 6-digit SHA-256 verification code every 30 seconds.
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
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-app-muted">Base32 Secret</span>
                    <span className="font-mono text-app-ink">{twoFaSecret}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 text-app-muted">
                      <KeyRound className="h-3.5 w-3.5 text-app-accent" />
                      Current 30s Code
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
                  Save Identity
                  <Check className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>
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
        </div>
      </div>
    </div>
  );
}
