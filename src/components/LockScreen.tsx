import { useEffect, useState } from 'react';
import { Fingerprint, KeyRound, ShieldCheck, Unlock } from 'lucide-react';
import { BRAND_LOGO_URL } from '../lib/brand';
import {
  computeTotpCode,
  hashPassphrase,
  hashRecoveryCode,
  saveLocalAccount,
  verifyTotpCode,
  type LocalAccountRecord,
} from '../lib/autonomousShield';
import {
  applyVerifiedSignCount,
  formatWebAuthnError,
  getBiometricAlgorithmLabel,
  getBiometricSupportStatus,
  getEnrolledLoginCredentials,
  verifyAnyEnrolledCredential,
  type BiometricSupportStatus,
} from '../lib/webauthnBiometrics';

interface LockScreenProps {
  account: LocalAccountRecord;
  onUnlock: (updatedAccount?: LocalAccountRecord) => void;
}

export default function LockScreen({ account, onUnlock }: LockScreenProps) {
  const [passphrase, setPassphrase] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [liveTotpPreview, setLiveTotpPreview] = useState<string | null>(null);
  const [showTotpHint, setShowTotpHint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [biometricChecking, setBiometricChecking] = useState(false);
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);

  const allCredentials = getEnrolledLoginCredentials(account);
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const hostCredentials = allCredentials.filter((c) => c.rpId === currentHost);
  const hasPassphrase = Boolean(account.passHashHex && account.passHashHex.trim().length > 0);
  const canUseWebAuthnLogin = Boolean(hostCredentials.length > 0 && biometricSupport?.supported);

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
    if (!account.twoFaEnabled || !account.twoFaSecret) return;
    let active = true;
    const update = async () => {
      const code = await computeTotpCode(account.twoFaSecret!);
      if (active) setLiveTotpPreview(code);
    };
    void update();
    const id = window.setInterval(() => void update(), 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [account.twoFaEnabled, account.twoFaSecret]);

  const handleBiometricOrPasskeyUnlock = async () => {
    if (hostCredentials.length === 0 || biometricChecking || checking) return;
    setError(null);
    setBiometricChecking(true);

    try {
      const result = await verifyAnyEnrolledCredential(hostCredentials);
      if (result.verified) {
        const updated = applyVerifiedSignCount(
          account,
          result.credentialIdBase64Url,
          result.nextSignCount
        );
        saveLocalAccount(updated);
        onUnlock(updated);
      }
    } catch (err) {
      setError(formatWebAuthnError(err));
    } finally {
      setBiometricChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPassphrase) return;
    setError(null);
    setChecking(true);

    try {
      const candidateHash = await hashPassphrase(account.identifier, passphrase);
      if (candidateHash !== account.passHashHex) {
        setError('Incorrect identity passphrase.');
        return;
      }

      if (account.twoFaEnabled && account.twoFaSecret) {
        if (useRecovery) {
          const hashes = account.recoveryCodeHashes ?? [];
          const inputHash = await hashRecoveryCode(recoveryCode);
          const matchIdx = hashes.indexOf(inputHash);
          if (matchIdx === -1) {
            setError('Invalid or already-used recovery code.');
            return;
          }
          const remaining = hashes.filter((_, idx) => idx !== matchIdx);
          const updated: LocalAccountRecord = {
            ...account,
            recoveryCodeHashes: remaining,
          };
          saveLocalAccount(updated);
          onUnlock(updated);
          return;
        }

        const validTotp = await verifyTotpCode(account.twoFaSecret, totpCode);
        if (!validTotp) {
          setError('Invalid 6-digit TOTP verification code.');
          return;
        }
      }

      onUnlock();
    } finally {
      setChecking(false);
    }
  };

  const remainingRecoveryCount = account.recoveryCodeHashes?.length ?? 0;
  const primaryCred = hostCredentials[0] ?? null;
  const webAuthnButtonLabel =
    hostCredentials.length > 1
      ? `Sign In with Biometric / Passkey (${hostCredentials.length} ready)`
      : primaryCred
        ? `Sign In with ${primaryCred.label}`
        : 'Sign In with Biometric / Passkey';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-app-bg p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-screen-title"
    >
      <div className="w-full max-w-md rounded-xl border border-app-border bg-app-surface p-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-app-border pb-4">
          <img
            src={BRAND_LOGO_URL}
            alt="Bastonyx Messenger"
            className="h-11 w-11 shrink-0 rounded-lg border border-app-accent-border/80 object-cover"
          />
          <div className="min-w-0">
            <h1 id="lock-screen-title" className="text-base font-semibold text-app-ink">
              Workspace Locked
            </h1>
            <p className="truncate text-xs text-app-muted">
              {account.displayName} · {account.identifier}
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {error}
            </div>
          )}

          {canUseWebAuthnLogin && primaryCred && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void handleBiometricOrPasskeyUnlock()}
                disabled={biometricChecking || checking}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Fingerprint className="h-4 w-4" />
                {biometricChecking
                  ? 'Waiting for Biometric / Passkey Verification...'
                  : webAuthnButtonLabel}
              </button>
              <p className="text-center font-mono text-[11px] text-app-muted">
                Hardware WebAuthn · {getBiometricAlgorithmLabel(primaryCred.publicKeyAlg)}
              </p>

              {hasPassphrase && (
                <div className="flex items-center gap-3 pt-1">
                  <div className="h-px flex-1 bg-app-border" />
                  <span className="text-[11px] text-app-muted">or unlock with passphrase</span>
                  <div className="h-px flex-1 bg-app-border" />
                </div>
              )}
            </div>
          )}

          {allCredentials.length > 0 && hostCredentials.length === 0 && (
            <div className="rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-[11px] text-app-muted">
              Your Biometric / Passkey was enrolled on{' '}
              <span className="font-mono text-app-ink">{allCredentials[0].rpId}</span>.
              {hasPassphrase
                ? ' Unlock with your passphrase below and re-enroll on this host in Privacy Shield.'
                : ' Open Bastonyx on the original host to verify your Passkey.'}
            </div>
          )}

          {hasPassphrase && (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-app-muted">
                  Identity Passphrase
                </label>
                <input
                  type="password"
                  autoFocus={!canUseWebAuthnLogin}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter your Bastonyx passphrase"
                  className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                />
              </div>

              {account.twoFaEnabled && account.twoFaSecret && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-medium text-app-muted">
                      {useRecovery ? 'One-Time Recovery Code' : '6-Digit TOTP Code'}
                    </label>
                    {remainingRecoveryCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setUseRecovery((v) => !v);
                          setError(null);
                        }}
                        className="font-medium text-app-accent hover:underline"
                      >
                        {useRecovery
                          ? 'Use 6-digit TOTP'
                          : `Use recovery code (${remainingRecoveryCount} left)`}
                      </button>
                    )}
                  </div>

                  {useRecovery ? (
                    <input
                      type="text"
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="XXXX-XXXX"
                      className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-sm tracking-widest text-app-ink uppercase placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                    />
                  ) : (
                    <>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder="000000"
                        className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-sm tracking-[0.25em] text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                      />
                      <div className="flex items-center justify-between text-[11px] text-app-muted">
                        <button
                          type="button"
                          onClick={() => setShowTotpHint((v) => !v)}
                          className="inline-flex items-center gap-1 text-app-muted hover:text-app-ink"
                        >
                          <KeyRound className="h-3 w-3 text-app-accent" />
                          {showTotpHint ? 'Hide local authenticator' : 'Show local authenticator code'}
                        </button>
                        {showTotpHint && liveTotpPreview && (
                          <span className="font-mono font-semibold text-app-accent tabular-nums">
                            {liveTotpPreview}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={checking || biometricChecking || !passphrase}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-40 ${
                  canUseWebAuthnLogin
                    ? 'border border-app-border bg-app-bg text-app-ink hover:border-app-accent-border'
                    : 'bg-app-btn text-app-btn-fg'
                }`}
              >
                <Unlock className="h-4 w-4" />
                {checking ? 'Verifying SHA-384 Hash...' : 'Unlock with Passphrase'}
              </button>
            </form>
          )}

          <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-app-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-app-accent" />
            <span>Keys and transcripts stay encrypted in volatile memory while locked.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
