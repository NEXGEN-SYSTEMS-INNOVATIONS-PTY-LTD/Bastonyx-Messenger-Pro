import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Fingerprint,
  Mail,
  Menu,
  RotateCcw,
  Shield,
  Smartphone,
  X,
} from 'lucide-react';
import heroVaultImg from '../assets/images/hero_bastonyx_vault_1796997613808.jpg';
import cryptoKeyImg from '../assets/images/feature_bastonyx_crypto_1796997614130.jpg';
import { BRAND_LOGO_URL, SUPPORT_EMAIL } from '../lib/brand';
import { ANDROID_APK_SHA256, ANDROID_APK_URL } from '../lib/buildTarget';
import PWAInstallButton from './PWAInstallButton';

interface WebsiteHomeProps {
  onLaunchApp: () => void;
  onReplayIntro: () => void;
  onOpenPasskeyLogin: () => void;
}

const ANDROID_INSTALL_STEPS = [
  {
    step: '01',
    title: 'Download the APK',
    detail: 'Save the signed Bastonyx Messenger installer to your Android phone or tablet.',
  },
  {
    step: '02',
    title: 'Confirm Installation',
    detail: 'Open the file from your Downloads folder and allow installation when prompted.',
  },
  {
    step: '03',
    title: 'Sign In & Chat',
    detail: 'Launch Bastonyx, optionally enable Fingerprint or Passkey unlock, and start messaging.',
  },
];

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#download', label: 'Download' },
  { href: '#support', label: 'Support' },
];

export default function WebsiteHome({
  onLaunchApp,
  onReplayIntro,
  onOpenPasskeyLogin,
}: WebsiteHomeProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [cryptoImgFailed, setCryptoImgFailed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('General Support');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [copiedSupport, setCopiedSupport] = useState<'email' | 'inquiry' | null>(null);

  const handleCopySha = async () => {
    if (!ANDROID_APK_SHA256) return;
    try {
      await navigator.clipboard.writeText(ANDROID_APK_SHA256);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const buildMailtoHref = () => {
    const subject = `[Bastonyx ${contactTopic}] Inquiry from ${contactName.trim()}`;
    const body = [
      `Name: ${contactName.trim()}`,
      `Reply-To: ${contactEmail.trim()}`,
      `Topic: ${contactTopic}`,
      '',
      contactMessage.trim(),
    ].join('\n');
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleCopySupportText = async (kind: 'email' | 'inquiry') => {
    const payload =
      kind === 'email'
        ? SUPPORT_EMAIL
        : `To: ${SUPPORT_EMAIL}\nSubject: [Bastonyx ${contactTopic}] Inquiry from ${contactName.trim()}\nReply-To: ${contactEmail.trim()}\n\n${contactMessage.trim()}`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedSupport(kind);
      window.setTimeout(() => setCopiedSupport(null), 2000);
    } catch {
      // Ignore restricted clipboard errors
    }
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);

    if (contactName.trim().length < 2) {
      setContactError('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactError('Please share a brief message so we can help you.');
      return;
    }

    setContactSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-app-bg text-app-ink">
      {/* Top Navigation — Single authoritative Open Messenger CTA */}
      <header className="pt-safe px-safe sticky top-0 z-30 border-b border-app-border bg-app-bg/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[var(--app-content-max,80rem)] items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-app-ink whitespace-nowrap shrink-0"
          >
            <img
              src={BRAND_LOGO_URL}
              alt=""
              className="h-8 w-8 rounded-lg border border-app-accent-border/60 object-cover"
            />
            <span>Bastonyx</span>
          </a>

          <nav
            className="hidden items-center gap-8 text-sm font-medium text-app-muted md:flex"
            aria-label="Primary navigation"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="transition-colors hover:text-app-accent whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLaunchApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <span>Sign Up / Log In</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-ink transition-colors hover:border-app-accent-border md:hidden"
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav
            className="border-t border-app-border bg-app-surface px-4 py-3 md:hidden"
            aria-label="Mobile navigation"
          >
            <div className="grid grid-cols-3 gap-2">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="flex min-h-11 items-center justify-center rounded-lg border border-app-border bg-app-bg px-3 py-2 text-xs font-medium text-app-ink transition-colors hover:border-app-accent-border hover:text-app-accent whitespace-nowrap"
                >
                  {link.label}
                </a>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main id="top">
        {/* Hero — Focused proposition with single Passkey Sign-In action */}
        <section className="border-b border-app-border">
          <div className="mx-auto grid max-w-[var(--app-content-max,80rem)] grid-cols-1 items-stretch gap-10 px-6 py-16 lg:grid-cols-12 lg:py-24">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-app-accent">
                End-to-End Encrypted · Memory-Only
              </p>

              <h1
                className="mt-4 font-display font-bold tracking-tight text-app-ink [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', lineHeight: 1.08 }}
              >
                Private conversations held in memory, never saved to disk.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-app-muted">
                Send disappearing messages, voice notes, files, and live video calls protected by
                hardware-backed encryption and biometric unlock.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenPasskeyLogin}
                  className="inline-flex items-center gap-2 rounded-lg border border-app-accent-border bg-app-accent-soft px-5 py-3 text-sm font-semibold text-app-accent transition-colors hover:bg-app-surface whitespace-nowrap"
                >
                  <Fingerprint className="h-4 w-4 shrink-0" />
                  <span>Create Free Account</span>
                </button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-app-muted">
                <span>ECDH P-384</span>
                <span aria-hidden="true">·</span>
                <span>AES-256-GCM</span>
                <span aria-hidden="true">·</span>
                <span>WebAuthn FIDO2</span>
                <span aria-hidden="true">·</span>
                <span>PBKDF2 .bstx</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-app-border bg-app-surface">
                {!heroImgFailed ? (
                  <img
                    src={heroVaultImg}
                    alt="Bastonyx obsidian security vault monolith illuminated with electric blue accents"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[320px] flex-col items-center justify-center bg-app-surface p-8 text-center">
                    <Shield className="h-14 w-14 text-app-accent" />
                    <p className="mt-4 font-display text-lg font-semibold text-app-ink">
                      Bastonyx Private Vault
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Unified Features & Security Architecture */}
        <section id="features" className="border-b border-app-border py-20">
          <div className="mx-auto max-w-[var(--app-content-max,80rem)] px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-app-accent">Features &amp; Security</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink [text-wrap:balance]">
                Client-side encryption, verifiable on your device.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-app-muted">
                Every cryptographic operation runs locally in volatile memory before anything
                leaves your screen—decrypted messages, private keys, and media blobs are never
                written to browser disk unless you export an encrypted .bstx vault.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* 01. Chats & Encryption */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-7 lg:col-span-7">
                <div>
                  <h3 className="font-display text-xl font-semibold text-app-ink">
                    01. Disappearing Chats &amp; Group Rooms
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-app-muted">
                    One-on-one threads and encrypted group rooms derive fresh per-session keys and
                    sign every message so authenticity can be audited anytime. Auto-burn timers
                    (1 minute to 1 hour) purge messages from active memory immediately on expiry
                    and mark cloud relay ciphertexts for Firestore TTL deletion.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-app-border pt-4 font-mono text-xs text-app-muted tabular-nums">
                  <span className="text-app-accent">ECDH P-384 + HKDF-SHA384</span>
                  <span aria-hidden="true">/</span>
                  <span>AES-256-GCM</span>
                  <span aria-hidden="true">/</span>
                  <span>ECDSA P-384</span>
                </div>
              </div>

              {/* 02. Biometric Visual Card */}
              <div className="flex flex-col overflow-hidden rounded-xl border border-app-border bg-app-surface lg:col-span-5">
                <div className="aspect-[4/3] w-full overflow-hidden border-b border-app-border bg-app-bg">
                  {!cryptoImgFailed ? (
                    <img
                      src={cryptoKeyImg}
                      alt="Matte black biometric security key with electric blue cryptographic facets"
                      referrerPolicy="no-referrer"
                      onError={() => setCryptoImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <Fingerprint className="h-12 w-12 text-app-accent" />
                    </div>
                  )}
                </div>
                <div className="p-6">
                  <h3 className="font-display text-lg font-semibold text-app-ink">
                    02. Biometric &amp; Passkey Unlock
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-app-muted">
                    Unlock in one tap using Face ID, Touch ID, Android Fingerprint, Windows Hello,
                    or FIDO2 security keys—with optional passphrase and recovery codes.
                  </p>
                </div>
              </div>

              {/* 03. Voice & Video Calls */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-7 lg:col-span-5">
                <div>
                  <h3 className="font-display text-xl font-semibold text-app-ink">
                    03. Live Calls &amp; Voice Notes
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-app-muted">
                    Record encrypted in-memory voice messages or place direct peer-to-peer WebRTC
                    audio and video calls with DTLS-SRTP media encryption and SDP fingerprint SAS
                    verification codes.
                  </p>
                </div>
                <div className="mt-6 flex items-center gap-3 border-t border-app-border pt-4 font-mono text-xs text-app-muted tabular-nums">
                  <span className="text-app-accent">WebRTC DTLS-SRTP</span>
                  <span aria-hidden="true">/</span>
                  <span>Direct P2P STUN</span>
                </div>
              </div>

              {/* 04. Backups */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-7 lg:col-span-7">
                <div>
                  <h3 className="font-display text-xl font-semibold text-app-ink">
                    04. Portable .bstx Backups &amp; Drive Sync
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-app-muted">
                    Seal threads, attachments, contacts, and themes into a password-protected .bstx
                    vault you control—keep it locally on your device or sync privately with your
                    own Google Drive using least-privilege access.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-app-border pt-4 font-mono text-xs text-app-muted tabular-nums">
                  <span className="text-app-accent">600,000 PBKDF2 rounds</span>
                  <span aria-hidden="true">/</span>
                  <span>Integrity check</span>
                  <span aria-hidden="true">/</span>
                  <span>drive.file scope</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Single Authoritative Download Hub */}
        <section id="download" className="border-b border-app-border py-20">
          <div className="mx-auto max-w-[var(--app-content-max,80rem)] px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-app-accent">Download</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink [text-wrap:balance]">
                Get Bastonyx on Android or install to your home screen.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Dedicated Android App Card (decoupled from Web build) */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-6 lg:col-span-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-app-ink">
                      <Download className="h-4 w-4 text-app-accent" />
                      <span>Android App</span>
                    </div>
                    <span className="font-mono text-xs text-app-muted tabular-nums">
                      v2.0.0 · Android 6.0+
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm leading-relaxed text-app-muted">
                    Dedicated standalone Android package with biometric unlock, encrypted voice
                    notes, and full-screen messaging—built and signed independently from the web
                    app.
                  </p>

                  {ANDROID_APK_URL ? (
                    <div className="mt-5">
                      <a
                        href={ANDROID_APK_URL}
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-5 py-3 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 sm:w-auto whitespace-nowrap"
                      >
                        <Download className="h-4 w-4 shrink-0" />
                        <span>Download Signed Android APK</span>
                      </a>
                    </div>
                  ) : (
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={onLaunchApp}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-5 py-3 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 sm:w-auto whitespace-nowrap"
                      >
                        <Smartphone className="h-4 w-4 shrink-0" />
                        <span>Launch on Android Now</span>
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </button>
                      <span className="text-xs text-app-muted">
                        Install instantly via Chrome or wait for the signed Android release link.
                      </span>
                    </div>
                  )}

                  <div className="mt-6 grid grid-cols-1 gap-4 border-t border-app-border pt-5 sm:grid-cols-3">
                    {ANDROID_INSTALL_STEPS.map((item) => (
                      <div key={item.step} className="space-y-1">
                        <div className="font-mono text-xs font-semibold text-app-accent tabular-nums">
                          {item.step}
                        </div>
                        <div className="text-xs font-semibold text-app-ink">{item.title}</div>
                        <p className="text-xs leading-relaxed text-app-muted">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {ANDROID_APK_URL && ANDROID_APK_SHA256 && (
                  <div className="mt-6 flex items-center justify-between gap-3 border-t border-app-border pt-4">
                    <div className="min-w-0 truncate font-mono text-[11px] text-app-muted tabular-nums">
                      <span className="text-app-ink">SHA-256:</span> {ANDROID_APK_SHA256}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopySha()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-app-border bg-app-bg px-2.5 py-1.5 text-[11px] font-medium text-app-ink transition-colors hover:border-app-accent-border whitespace-nowrap shrink-0"
                    >
                      {copiedSha ? (
                        <>
                          <Check className="h-3 w-3 text-app-accent" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-app-muted" />
                          <span>Copy Hash</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Web / iPhone / Desktop PWA Install */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-6 lg:col-span-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-app-ink">
                    <Smartphone className="h-4 w-4 text-app-accent" />
                    <span>iPhone, iPad &amp; Desktop</span>
                  </div>
                  <p className="text-sm leading-relaxed text-app-muted">
                    Add Bastonyx directly to your home screen or desktop dock for offline-ready
                    messaging with automatic updates.
                  </p>
                  <div className="space-y-2 border-t border-app-border pt-4 text-xs leading-relaxed text-app-muted">
                    <div>
                      <span className="font-medium text-app-ink">iPhone &amp; iPad:</span> Open in
                      Safari, tap Share, then select Add to Home Screen.
                    </div>
                    <div>
                      <span className="font-medium text-app-ink">Mac &amp; Windows:</span> Open in
                      Chrome or Edge and click the install icon in the address bar.
                    </div>
                  </div>
                </div>

                <div className="mt-6">
                  <PWAInstallButton />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Focused Support Section (No duplicate legal links) */}
        <section id="support" className="py-20">
          <div className="mx-auto grid max-w-[var(--app-content-max,80rem)] grid-cols-1 gap-12 px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-app-accent">Support</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink [text-wrap:balance]">
                Questions about passkeys, backups, or privacy?
              </h2>
                <p className="mt-3 text-sm leading-relaxed text-app-muted">
                  Prepare a direct support or privacy inquiry for{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-medium text-app-accent hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  . Legal policies and account deletion instructions are linked in the footer below.
                </p>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-xl border border-app-border bg-app-surface p-6 sm:p-8">
                  {contactSubmitted ? (
                    <div className="space-y-4 py-4">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-app-accent-border bg-app-accent-soft text-app-accent">
                        <Mail className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-semibold text-app-ink">
                          Email Draft Ready to Send
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-app-muted">
                          Because Bastonyx does not store unencrypted support tickets on a backend
                          server, send your{' '}
                          <span className="font-medium text-app-ink">{contactTopic}</span> inquiry
                          directly to{' '}
                          <span className="font-mono text-xs text-app-ink">{SUPPORT_EMAIL}</span>{' '}
                          using your email client or copy the formatted message below.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <a
                          href={buildMailtoHref()}
                          className="inline-flex items-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>Open in Email App</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopySupportText('inquiry')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
                        >
                          {copiedSupport === 'inquiry' ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-app-accent" />
                              <span>Copied Inquiry</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 text-app-muted" />
                              <span>Copy Full Inquiry</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopySupportText('email')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-xs font-medium text-app-ink hover:border-app-accent-border"
                        >
                          {copiedSupport === 'email' ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-app-accent" />
                              <span>Copied {SUPPORT_EMAIL}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5 text-app-muted" />
                              <span>Copy Address</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setContactSubmitted(false);
                          }}
                          className="text-xs font-medium text-app-muted hover:text-app-ink"
                        >
                          ← Edit Message
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} className="space-y-4">
                      {contactError && (
                        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                          {contactError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="support-name"
                            className="mb-1.5 block text-xs font-medium text-app-muted"
                          >
                            Your Name
                          </label>
                          <input
                            id="support-name"
                            type="text"
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            placeholder="Jordan Taylor"
                            className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="support-email"
                            className="mb-1.5 block text-xs font-medium text-app-muted"
                          >
                            Email Address
                          </label>
                          <input
                            id="support-email"
                            type="email"
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="support-topic"
                          className="mb-1.5 block text-xs font-medium text-app-muted"
                        >
                          Topic
                        </label>
                        <select
                          id="support-topic"
                          value={contactTopic}
                          onChange={(e) => setContactTopic(e.target.value)}
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink focus:border-app-accent focus:outline-none"
                        >
                          <option value="General Support">General Support</option>
                          <option value="Biometric & Passkey Sign-In Help">
                            Biometric &amp; Passkey Sign-In Help
                          </option>
                          <option value="Encrypted Backups (.bstx)">
                            Encrypted Backups (.bstx)
                          </option>
                          <option value="Privacy & Data Deletion Request">
                            Privacy &amp; Data Deletion Request
                          </option>
                          <option value="Feature Feedback">Feature Feedback</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="support-message"
                          className="mb-1.5 block text-xs font-medium text-app-muted"
                        >
                          Message
                        </label>
                        <textarea
                          id="support-message"
                          rows={4}
                          value={contactMessage}
                          onChange={(e) => setContactMessage(e.target.value)}
                          placeholder="How can we help with Bastonyx Messenger?"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-app-muted">
                          Direct email:{' '}
                          <a
                            href={`mailto:${SUPPORT_EMAIL}`}
                            className="font-mono text-app-ink hover:text-app-accent"
                          >
                            {SUPPORT_EMAIL}
                          </a>
                        </span>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-2 rounded-lg bg-app-btn px-5 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          <span>Prepare Email Inquiry</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer — Single authoritative home for legal links & Replay Intro */}
      <footer className="pb-safe px-safe border-t border-app-border bg-app-surface">
        <div className="mx-auto flex max-w-[var(--app-content-max,80rem)] flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-muted">
            <img
              src={BRAND_LOGO_URL}
              alt=""
              className="h-6 w-6 rounded-md border border-app-border object-cover"
            />
            <span className="font-display text-sm font-bold text-app-ink">Bastonyx</span>
            <span aria-hidden="true">·</span>
            <a href="/privacy-policy.html" className="transition-colors hover:text-app-ink">
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a href="/terms.html" className="transition-colors hover:text-app-ink">
              Terms of Service
            </a>
            <span aria-hidden="true">·</span>
            <a href="/delete-account.html" className="transition-colors hover:text-app-ink">
              Data Deletion
            </a>
          </div>

          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-medium text-app-muted transition-colors hover:border-app-accent-border hover:text-app-ink whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Replay Intro</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
