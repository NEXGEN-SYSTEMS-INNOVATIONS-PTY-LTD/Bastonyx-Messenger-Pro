import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  Shield,
  Smartphone,
} from 'lucide-react';
import heroVaultImg from '../assets/images/hero_bastonyx_vault_1796997613808.jpg';
import { BRAND_LOGO_URL } from '../lib/brand';
import { IS_ANDROID_APP_BUILD } from '../lib/buildTarget';
import {
  evaluatePassphrase,
  getPassphraseError,
  hashPassphrase,
  hashRecoveryCode,
  saveLocalAccount,
  validateGlobalEmail,
  verifyTotpCode,
  type LocalAccountRecord,
} from '../lib/autonomousShield';
import {
  applyVerifiedSignCount,
  detectPlatformBiometricLabel,
  formatWebAuthnError,
  getBiometricSupportStatus,
  getEnrolledLoginCredentials,
  registerLoginCredential,
  verifyAnyEnrolledCredential,
  type BiometricSupportStatus,
} from '../lib/webauthnBiometrics';

export type AuthPageInitialMode = 'signup' | 'login';

interface AuthPageProps {
  existingAccount: LocalAccountRecord | null;
  initialMode: AuthPageInitialMode;
  onAuthSuccess: (account: LocalAccountRecord) => void;
  onGoogleSignIn: () => Promise<boolean>;
  onExploreWebsite: (scrollToDownload?: boolean) => void;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden="true">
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
    </svg>
  );
}

export default function AuthPage({
  existingAccount,
  initialMode,
  onAuthSuccess,
  onGoogleSignIn,
  onExploreWebsite,
}: AuthPageProps) {
  const [mode, setMode] = useState<'signup' | 'login'>(() =>
    existingAccount ? initialMode : 'signup'
  );
  const [signupMethod, setSignupMethod] = useState<'passkey' | 'passphrase'>('passkey');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Sign-Up fields
  const [displayName, setDisplayName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');

  // Log-In fields
  const [loginPassphrase, setLoginPassphrase] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');

  // Shared UI states
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    null | 'google' | 'passkey-signup' | 'passphrase-signup' | 'passkey-login' | 'passphrase-login'
  >(null);
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);

  const passEval = evaluatePassphrase(newPassphrase);
  const platformLabel = detectPlatformBiometricLabel();
  const enrolledCredentials = getEnrolledLoginCredentials(existingAccount);
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const hostCredentials = enrolledCredentials.filter((c) => c.rpId === currentHost);
  const hasExistingPassphrase = Boolean(
    existingAccount?.passHashHex && existingAccount.passHashHex.trim().length > 0
  );
  const remainingRecoveryCount = existingAccount?.recoveryCodeHashes?.length ?? 0;

  useEffect(() => {
    let active = true;
    void getBiometricSupportStatus().then((status) => {
      if (active) setBiometricSupport(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleContinue = async () => {
    if (busyAction) return;
    setError(null);
    setBusyAction('google');
    try {
      const ok = await onGoogleSignIn();
      if (!ok) {
        setError('Google sign-in was cancelled or could not finish. Please try again.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handlePasskeySignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    setError(null);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }

    let resolvedIdentifier = emailInput.trim();
    if (resolvedIdentifier.length > 0) {
      const check = validateGlobalEmail(resolvedIdentifier);
      if (!check.ok) {
        setError(check.error);
        return;
      }
      resolvedIdentifier = check.identifier;
    } else {
      const slug =
        trimmedName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '.')
          .replace(/^\.+|\.+$/g, '') || 'member';
      resolvedIdentifier = `${slug}@bastonyx.app`;
    }

    setBusyAction('passkey-signup');
    try {
      const newCred = await registerLoginCredential(
        { displayName: trimmedName, identifier: resolvedIdentifier },
        'passkey'
      );

      const record: LocalAccountRecord = {
        displayName: trimmedName,
        identifier: resolvedIdentifier,
        method: 'passkey',
        passHashHex: '',
        twoFaEnabled: false,
        twoFaSecret: null,
        biometricCredential: newCred,
        passkeys: [newCred],
        requireLoginOnStart: true,
        createdAt: new Date().toISOString(),
      };

      saveLocalAccount(record);
      onAuthSuccess(record);
    } catch (err) {
      setError(formatWebAuthnError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePassphraseSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    setError(null);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }

    const emailCheck = validateGlobalEmail(emailInput);
    if (!emailCheck.ok) {
      setError(emailCheck.error);
      return;
    }

    const passErr = getPassphraseError(newPassphrase);
    if (passErr) {
      setError(passErr);
      return;
    }

    setBusyAction('passphrase-signup');
    try {
      const passHashHex = await hashPassphrase(emailCheck.identifier, newPassphrase);
      const record: LocalAccountRecord = {
        displayName: trimmedName,
        identifier: emailCheck.identifier,
        method: 'email',
        passHashHex,
        twoFaEnabled: false,
        twoFaSecret: null,
        biometricCredential: null,
        passkeys: [],
        requireLoginOnStart: true,
        createdAt: new Date().toISOString(),
      };

      saveLocalAccount(record);
      onAuthSuccess(record);
    } catch {
      setError('Could not create your account right now. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePasskeyLogin = async () => {
    if (!existingAccount || hostCredentials.length === 0 || busyAction) return;
    setError(null);
    setBusyAction('passkey-login');
    try {
      const verified = await verifyAnyEnrolledCredential(hostCredentials);
      const updated = applyVerifiedSignCount(
        existingAccount,
        verified.credentialIdBase64Url,
        verified.nextSignCount
      );
      saveLocalAccount(updated);
      onAuthSuccess(updated);
    } catch (err) {
      setError(formatWebAuthnError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePassphraseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!existingAccount || !hasExistingPassphrase || busyAction) return;
    setError(null);
    setBusyAction('passphrase-login');

    try {
      const candidateHash = await hashPassphrase(existingAccount.identifier, loginPassphrase);
      if (candidateHash !== existingAccount.passHashHex) {
        setError('Incorrect passphrase. Please try again.');
        return;
      }

      if (existingAccount.twoFaEnabled && existingAccount.twoFaSecret) {
        if (useRecovery) {
          const hashes = existingAccount.recoveryCodeHashes ?? [];
          const inputHash = await hashRecoveryCode(recoveryCode);
          const matchIdx = hashes.indexOf(inputHash);
          if (matchIdx === -1) {
            setError('Invalid or already-used recovery code.');
            return;
          }
          const updated: LocalAccountRecord = {
            ...existingAccount,
            recoveryCodeHashes: hashes.filter((_, idx) => idx !== matchIdx),
          };
          saveLocalAccount(updated);
          onAuthSuccess(updated);
          return;
        }

        const validTotp = await verifyTotpCode(existingAccount.twoFaSecret, totpCode);
        if (!validTotp) {
          setError('Invalid 6-digit authenticator code.');
          return;
        }
      }

      onAuthSuccess(existingAccount);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="min-h-[var(--app-dvh,100dvh)] flex flex-col bg-app-bg text-app-ink">
      {/* Minimal Public Top Bar */}
      <header className="pt-safe px-safe sticky top-0 z-30 border-b border-app-border bg-app-bg/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[var(--app-content-max,80rem)] items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onExploreWebsite(false)}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-app-ink whitespace-nowrap shrink-0"
          >
            <img
              src={BRAND_LOGO_URL}
              alt=""
              className="h-8 w-8 rounded-lg border border-app-accent-border/60 object-cover"
            />
            <span>Bastonyx</span>
          </button>

          <button
            type="button"
            onClick={() => onExploreWebsite(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3.5 py-2 text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border hover:text-app-accent whitespace-nowrap shrink-0"
          >
            <Globe className="h-3.5 w-3.5 text-app-accent" />
            <span>Explore Website</span>
          </button>
        </div>
      </header>

      {/* Main Split Public Sign-Up / Log-In Stage */}
      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:py-12">
        <div className="grid w-full max-w-5xl grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Brand Editorial Column (Desktop) */}
          <div className="relative hidden flex-col justify-between overflow-hidden rounded-2xl border border-app-border bg-app-surface lg:col-span-6 lg:flex">
            {!heroImgFailed ? (
              <img
                src={heroVaultImg}
                alt="Bastonyx Messenger private encrypted security vault"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-app-surface">
                <Shield className="h-20 w-20 text-app-accent/40" />
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-[#070b14]/95 via-[#070b14]/70 to-[#070b14]/30" />

            <div className="relative z-10 flex h-full flex-col justify-between p-8">
              <div className="flex items-center gap-3">
                <img
                  src={BRAND_LOGO_URL}
                  alt="Bastonyx Messenger"
                  className="h-11 w-11 rounded-xl border border-app-accent-border/80 object-cover"
                />
                <div>
                  <div className="font-display text-lg font-bold text-white">
                    Bastonyx Messenger
                  </div>
                  <div className="text-xs text-slate-300">Private · Encrypted · Disappearing</div>
                </div>
              </div>

              <div className="space-y-5">
                <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
                  Private messaging that leaves no permanent trace.
                </h1>
                <p className="text-sm leading-relaxed text-slate-300">
                  Sign in with Google, Face ID, or a personal passphrase to start encrypted chats,
                  voice notes, and live calls across web and Android.
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-sky-300">
                  <span>End-to-End Encrypted</span>
                  <span aria-hidden="true">·</span>
                  <span>Biometric Sign-In</span>
                  <span aria-hidden="true">·</span>
                  <span>Auto-Expiring Chats</span>
                </div>
              </div>
            </div>
          </div>

          {/* Auth Card Column */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <div className="rounded-2xl border border-app-border bg-app-surface p-6 sm:p-8 shadow-2xl">
              {/* Mobile Brand Intro */}
              <div className="mb-5 flex items-center gap-3 lg:hidden">
                <img
                  src={BRAND_LOGO_URL}
                  alt="Bastonyx Messenger"
                  className="h-10 w-10 rounded-xl border border-app-accent-border/70 object-cover"
                />
                <div>
                  <div className="font-display text-lg font-bold text-app-ink">
                    Bastonyx Messenger
                  </div>
                  <p className="text-xs text-app-muted">Private, encrypted messaging</p>
                </div>
              </div>

              {/* Mode Switcher: Sign Up | Log In */}
              <div
                className="grid grid-cols-2 gap-1 rounded-lg bg-app-bg p-1"
                role="tablist"
                aria-label="Authentication mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-app-surface text-app-accent shadow-sm'
                      : 'text-app-muted hover:text-app-ink'
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-app-surface text-app-accent shadow-sm'
                      : 'text-app-muted hover:text-app-ink'
                  }`}
                >
                  Log In
                </button>
              </div>

              <div className="mt-5">
                <h2 className="font-display text-xl font-bold tracking-tight text-app-ink">
                  {mode === 'signup' ? 'Create your Bastonyx account' : 'Welcome back'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-app-muted">
                  {mode === 'signup'
                    ? 'Choose Google, a device passkey, or a passphrase to get started.'
                    : existingAccount
                      ? `Sign in as ${existingAccount.displayName} (${existingAccount.identifier}).`
                      : 'Log in with Google or create an account on this device.'}
                </p>
              </div>

              {/* Error Banner */}
              {error && (
                <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                  {error}
                </div>
              )}

              {/* Primary Public Action: Official Google Sign-In */}
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => void handleGoogleContinue()}
                  disabled={Boolean(busyAction)}
                  className="gsi-material-button w-full"
                >
                  <span className="gsi-material-button-content-wrapper">
                    <span className="gsi-material-button-icon">
                      <GoogleMark />
                    </span>
                    <span className="gsi-material-button-contents">
                      {busyAction === 'google'
                        ? 'Connecting to Google...'
                        : 'Continue with Google'}
                    </span>
                  </span>
                </button>
              </div>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-app-border" />
                <span className="text-[11px] font-medium text-app-muted">or</span>
                <div className="h-px flex-1 bg-app-border" />
              </div>

              {mode === 'signup' ? (
                <div className="space-y-4">
                  {/* Sign-Up Method Toggle */}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSignupMethod('passkey');
                        setError(null);
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        signupMethod === 'passkey'
                          ? 'border-app-accent-border bg-app-accent-soft text-app-accent'
                          : 'border-app-border bg-app-bg text-app-muted hover:text-app-ink'
                      }`}
                    >
                      <Fingerprint className="h-3.5 w-3.5 shrink-0" />
                      <span>Passkey / Biometric</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSignupMethod('passphrase');
                        setError(null);
                      }}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        signupMethod === 'passphrase'
                          ? 'border-app-accent-border bg-app-accent-soft text-app-accent'
                          : 'border-app-border bg-app-bg text-app-muted hover:text-app-ink'
                      }`}
                    >
                      <KeyRound className="h-3.5 w-3.5 shrink-0" />
                      <span>Email &amp; Passphrase</span>
                    </button>
                  </div>

                  {signupMethod === 'passkey' ? (
                    <form onSubmit={(e) => void handlePasskeySignUp(e)} className="space-y-3.5">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Display Name
                        </label>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Jordan Taylor"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Email Address <span className="text-app-muted/70">(optional)</span>
                        </label>
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={Boolean(busyAction) || biometricSupport?.supported === false}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-45"
                      >
                        <Fingerprint className="h-4 w-4 shrink-0" />
                        <span>
                          {busyAction === 'passkey-signup'
                            ? 'Waiting for device verification...'
                            : `Sign Up with ${platformLabel}`}
                        </span>
                      </button>

                      {biometricSupport?.supported === false && (
                        <p className="text-[11px] text-app-muted">
                          Passkeys are unavailable on this browser. Use Google above or choose Email
                          &amp; Passphrase.
                        </p>
                      )}
                    </form>
                  ) : (
                    <form onSubmit={(e) => void handlePassphraseSignUp(e)} className="space-y-3.5">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Display Name
                        </label>
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Jordan Taylor"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Email Address
                        </label>
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <label className="font-medium text-app-muted">Passphrase</label>
                          {newPassphrase.length > 0 && (
                            <span
                              className={
                                passEval.valid ? 'text-app-accent' : 'text-amber-400'
                              }
                            >
                              {passEval.valid ? 'Meets requirements' : 'Incomplete rules'}
                            </span>
                          )}
                        </div>
                        <input
                          type="password"
                          value={newPassphrase}
                          onChange={(e) => setNewPassphrase(e.target.value)}
                          placeholder="1 uppercase, lower, number & symbol"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                        <p className="mt-1.5 text-[11px] text-app-muted">
                          Requires strictly 1 uppercase letter, plus a lowercase letter, number, and symbol.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={Boolean(busyAction)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-45"
                      >
                        <Lock className="h-4 w-4 shrink-0" />
                        <span>
                          {busyAction === 'passphrase-signup'
                            ? 'Creating account...'
                            : 'Create Free Account'}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </button>
                    </form>
                  )}
                </div>
              ) : existingAccount ? (
                <div className="space-y-4">
                  {hostCredentials.length > 0 && biometricSupport?.supported && (
                    <button
                      type="button"
                      onClick={() => void handlePasskeyLogin()}
                      disabled={Boolean(busyAction)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 disabled:opacity-45"
                    >
                      <Fingerprint className="h-4 w-4 shrink-0" />
                      <span>
                        {busyAction === 'passkey-login'
                          ? 'Waiting for verification...'
                          : `Unlock with ${hostCredentials[0].label}`}
                      </span>
                    </button>
                  )}

                  {hasExistingPassphrase && (
                    <form onSubmit={(e) => void handlePassphraseLogin(e)} className="space-y-3.5">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Passphrase
                        </label>
                        <input
                          type="password"
                          value={loginPassphrase}
                          onChange={(e) => setLoginPassphrase(e.target.value)}
                          placeholder="Enter your passphrase"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>

                      {existingAccount.twoFaEnabled && existingAccount.twoFaSecret && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <label className="font-medium text-app-muted">
                              {useRecovery ? 'Recovery Code' : '6-Digit 2FA Code'}
                            </label>
                            {remainingRecoveryCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setUseRecovery((v) => !v)}
                                className="font-medium text-app-accent hover:underline"
                              >
                                {useRecovery ? 'Use 2FA code' : 'Use recovery code'}
                              </button>
                            )}
                          </div>
                          {useRecovery ? (
                            <input
                              type="text"
                              value={recoveryCode}
                              onChange={(e) => setRecoveryCode(e.target.value)}
                              placeholder="XXXX-XXXX"
                              className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-sm uppercase text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                            />
                          ) : (
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={totpCode}
                              onChange={(e) =>
                                setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                              }
                              placeholder="000000"
                              className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 font-mono text-sm tracking-widest text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                            />
                          )}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={Boolean(busyAction)}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-45 ${
                          hostCredentials.length > 0 && biometricSupport?.supported
                            ? 'border border-app-border bg-app-bg text-app-ink hover:border-app-accent-border'
                            : 'bg-app-btn text-app-btn-fg'
                        }`}
                      >
                        <Lock className="h-4 w-4 shrink-0" />
                        <span>
                          {busyAction === 'passphrase-login' ? 'Signing in...' : 'Log In'}
                        </span>
                      </button>
                    </form>
                  )}

                  {!hasExistingPassphrase && hostCredentials.length === 0 && (
                    <p className="rounded-lg border border-app-border bg-app-bg px-3.5 py-3 text-xs text-app-muted">
                      Your passkey was enrolled on another domain. Continue with Google above or
                      switch to Create Account to set up a login on this device.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-app-border bg-app-bg p-4 text-xs leading-relaxed text-app-muted">
                  <p>
                    No local passkey or passphrase account is saved on this device yet. Use{' '}
                    <span className="font-medium text-app-ink">Continue with Google</span> above,
                    or create a new account in seconds.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMode('signup')}
                    className="inline-flex items-center gap-1 font-semibold text-app-accent hover:underline"
                  >
                    <span>Switch to Create Account</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Explicit Legal Agreement & Data Deletion Disclosure */}
              <p className="mt-5 text-[11px] leading-relaxed text-app-muted">
                By creating an account or signing in, you confirm that you meet the minimum age
                eligibility in your jurisdiction and agree to our{' '}
                <a href="/terms.html" className="font-medium text-app-accent hover:underline">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a
                  href="/privacy-policy.html"
                  className="font-medium text-app-accent hover:underline"
                >
                  Privacy Policy
                </a>
                . You can delete your account and cloud data anytime via{' '}
                <a
                  href="/delete-account.html"
                  className="font-medium text-app-accent hover:underline"
                >
                  Account &amp; Data Deletion
                </a>
                .
              </p>

              {/* Subtle Utility Row */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-app-border pt-4 text-xs text-app-muted">
                {!IS_ANDROID_APP_BUILD ? (
                  <button
                    type="button"
                    onClick={() => onExploreWebsite(true)}
                    className="inline-flex items-center gap-1.5 font-medium text-app-ink transition-colors hover:text-app-accent"
                  >
                    <Smartphone className="h-3.5 w-3.5 text-app-accent" />
                    <span>Install on Mobile</span>
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-app-muted">
                    Bastonyx Android App
                  </span>
                )}
                <div className="flex items-center gap-2.5">
                  <a href="/privacy-policy.html" className="hover:text-app-ink">
                    Privacy
                  </a>
                  <span aria-hidden="true">·</span>
                  <a href="/terms.html" className="hover:text-app-ink">
                    Terms
                  </a>
                  <span aria-hidden="true">·</span>
                  <a href="/delete-account.html" className="hover:text-app-ink">
                    Delete Account
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
