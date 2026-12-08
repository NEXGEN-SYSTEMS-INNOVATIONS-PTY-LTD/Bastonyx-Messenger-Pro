import { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import {
  computeTotpCode,
  hashPassphrase,
  hashRecoveryCode,
  saveLocalAccount,
  type LocalAccountRecord,
} from '../lib/autonomousShield';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

        const expectedTotp = await computeTotpCode(account.twoFaSecret);
        if (totpCode.trim() !== expectedTotp) {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-app-bg p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-screen-title"
    >
      <div className="w-full max-w-md rounded-xl border border-app-border bg-app-surface p-6 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-app-border pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-app-accent-border bg-app-accent-soft text-app-accent">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 id="lock-screen-title" className="text-base font-semibold text-app-ink">
              Workspace Locked
            </h1>
            <p className="truncate text-xs text-app-muted">
              {account.displayName} · {account.identifier}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-app-muted">
              Identity Passphrase
            </label>
            <input
              type="password"
              autoFocus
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
            disabled={checking || !passphrase}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Unlock className="h-4 w-4" />
            {checking ? 'Verifying SHA-384 Hash...' : 'Unlock Workspace'}
          </button>

          <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-app-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-app-accent" />
            <span>Keys and transcripts stay encrypted in volatile memory while locked.</span>
          </div>
        </form>
      </div>
    </div>
  );
}
