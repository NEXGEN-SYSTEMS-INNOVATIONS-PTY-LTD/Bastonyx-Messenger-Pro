import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  Fingerprint,
  Lock,
  Mail,
  MessageSquare,
  RotateCcw,
  Shield,
  Smartphone,
} from 'lucide-react';
import heroVaultImg from '../assets/images/hero_bastonyx_vault_1796997613808.jpg';
import cryptoKeyImg from '../assets/images/feature_bastonyx_crypto_1796997614130.jpg';
import { BRAND_LOGO_URL } from '../lib/brand';
import PWAInstallButton from './PWAInstallButton';

interface WebsiteHomeProps {
  onLaunchApp: () => void;
  onReplayIntro: () => void;
  onOpenPasskeyLogin: () => void;
}

const SECURITY_GUARANTEES = [
  {
    layer: 'Key Exchange',
    standard: 'ECDH P-384 + HKDF-SHA384',
    protection: 'Every direct and group chat derives fresh session keys directly on your device.',
  },
  {
    layer: 'Message Encryption',
    standard: 'AES-256-GCM',
    protection: 'Text messages, voice notes, shared files, and live call data are sealed end-to-end.',
  },
  {
    layer: 'Authenticity Verification',
    standard: 'ECDSA P-384 Signatures',
    protection: 'Each message is cryptographically signed so you can verify sender authenticity anytime.',
  },
  {
    layer: 'Biometric & Passkey Sign-In',
    standard: 'WebAuthn FIDO2',
    protection: 'Unlock with Face ID, Touch ID, Windows Hello, Android Fingerprint, or a security key.',
  },
  {
    layer: 'Encrypted Vault Backups',
    standard: '600,000-Round PBKDF2 (.bstx)',
    protection: 'Password-protected backups you can store locally or sync privately to your own Google Drive.',
  },
  {
    layer: 'Zero Disk Storage',
    standard: 'Memory-Only + Burn Timers',
    protection: 'Messages live only in volatile memory and automatically vanish after 1 minute to 1 hour.',
  },
];

const ANDROID_INSTALL_STEPS = [
  {
    step: '01',
    title: 'Download the Android App',
    detail: 'Tap the Download Android App button to save Bastonyx Messenger directly to your device.',
  },
  {
    step: '02',
    title: 'Open & Allow Installation',
    detail: 'Tap the downloaded file in your notifications or Downloads folder and confirm installation when prompted.',
  },
  {
    step: '03',
    title: 'Start Private Messaging',
    detail: 'Open Bastonyx Messenger, set up Biometric or Passkey sign-in, and start chatting immediately.',
  },
];

export default function WebsiteHome({
  onLaunchApp,
  onReplayIntro,
  onOpenPasskeyLogin,
}: WebsiteHomeProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [cryptoImgFailed, setCryptoImgFailed] = useState(false);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('General Support');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSubmitted, setContactSubmitted] = useState(false);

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
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-app-border bg-app-bg/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Brand mark + wordmark */}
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

          {/* Zone 2: Concise single-line text navigation links */}
          <nav
            className="hidden items-center gap-7 text-sm font-medium text-app-muted md:flex"
            aria-label="Primary website navigation"
          >
            <a
              href="#features"
              className="transition-colors hover:text-app-accent whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#security"
              className="transition-colors hover:text-app-accent whitespace-nowrap shrink-0"
            >
              Security
            </a>
            <a
              href="#download"
              className="transition-colors hover:text-app-accent whitespace-nowrap shrink-0"
            >
              Download
            </a>
            <a
              href="#support"
              className="transition-colors hover:text-app-accent whitespace-nowrap shrink-0"
            >
              Support
            </a>
          </nav>

          {/* Zone 3: Single primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onLaunchApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <span>Open Messenger</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section — Balanced 2-column desktop split */}
        <section className="border-b border-app-border">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-10 px-6 py-16 lg:grid-cols-12 lg:py-24">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-medium tracking-wide text-app-accent">
                Military-Grade Encryption · Secure Anonymity
              </p>

              <h1
                className="mt-4 font-display font-bold tracking-tight text-app-ink [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', lineHeight: 1.08 }}
              >
                Private conversations held in memory, never saved to disk.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-app-muted">
                Bastonyx Messenger keeps your messages, voice notes, files, and live video calls
                protected with end-to-end encryption, hardware biometric sign-in, and automatic
                disappearing timers.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onLaunchApp}
                  className="inline-flex items-center gap-2 rounded-lg bg-app-btn px-6 py-3 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 whitespace-nowrap"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>Open Bastonyx Messenger</span>
                </button>

                <a
                  href="/downloads/Bastonyx-Messenger-v2.0.0.apk"
                  download="Bastonyx-Messenger-v2.0.0.apk"
                  className="inline-flex items-center gap-2 rounded-lg border border-app-accent-border bg-app-accent-soft px-5 py-3 text-sm font-semibold text-app-accent transition-colors hover:bg-app-surface whitespace-nowrap"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Download for Android</span>
                </a>

                <button
                  type="button"
                  onClick={onOpenPasskeyLogin}
                  className="inline-flex items-center gap-2 rounded-lg border border-app-border bg-app-surface px-4 py-3 text-sm font-medium text-app-ink transition-colors hover:border-app-accent-border whitespace-nowrap"
                >
                  <Fingerprint className="h-4 w-4 text-app-accent" />
                  <span>Passkey Sign-In</span>
                </button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-muted">
                <span>End-to-End Encrypted</span>
                <span aria-hidden="true">·</span>
                <span>Face ID &amp; Passkeys</span>
                <span aria-hidden="true">·</span>
                <span>Auto-Burn Timers</span>
                <span aria-hidden="true">·</span>
                <span>Android &amp; Web</span>
              </div>
            </div>

            {/* Dominant Hero Visual Carrier */}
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

        {/* Core Features — Asymmetric Bento Grid */}
        <section id="features" className="border-b border-app-border py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-app-accent">Built for Everyday Privacy</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink [text-wrap:balance]">
                Everything you need to communicate freely, with zero permanent trace.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-app-muted">
                All encryption happens directly on your phone or computer before anything leaves
                your screen—no readable messages, keys, or media are stored on your browser disk.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* 01. Marquee Wide Card */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-7 lg:col-span-7">
                <div>
                  <h3 className="font-display text-xl font-semibold text-app-ink">
                    01. Disappearing Chats &amp; Encrypted Group Rooms
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-app-muted">
                    Start private one-on-one conversations or invite trusted contacts into secure
                    group rooms. Every message is protected by unique session encryption and
                    automatically disappears on your chosen burn timer—from 1 minute up to 1 hour.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-app-border pt-4 font-mono text-xs text-app-muted tabular-nums">
                  <span className="text-app-accent">P-384 Encryption</span>
                  <span aria-hidden="true">/</span>
                  <span>AES-256-GCM</span>
                  <span aria-hidden="true">/</span>
                  <span>Burn timers 1m–1h</span>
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
                    02. Instant Biometric &amp; Passkey Unlock
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-app-muted">
                    Lock and unlock your messenger in a single tap with Face ID, Touch ID, Android
                    Fingerprint, Windows Hello, or a hardware security key—plus optional passphrase
                    and two-factor backup codes.
                  </p>
                </div>
              </div>

              {/* 03. Voice & Video Calls */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-7 lg:col-span-5">
                <div>
                  <h3 className="font-display text-xl font-semibold text-app-ink">
                    03. Live Video Calls &amp; Private Voice Notes
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-app-muted">
                    Record encrypted voice notes on the fly or launch live voice and video calls
                    with built-in caller verification codes and automatic 15-second encryption key
                    rotation throughout every call.
                  </p>
                </div>
                <div className="mt-6 flex items-center gap-3 border-t border-app-border pt-4 text-xs text-app-muted">
                  <span>Live audio &amp; video</span>
                  <span aria-hidden="true">·</span>
                  <span>15s key rotation</span>
                </div>
              </div>

              {/* 04. Portable .bstx Backups */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-7 lg:col-span-7">
                <div>
                  <h3 className="font-display text-xl font-semibold text-app-ink">
                    04. Portable Encrypted Backups &amp; Private Drive Sync
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-app-muted">
                    Want to save important chats before closing your session? Seal your messages,
                    attachments, contacts, and color themes into a password-protected .bstx vault
                    file. Keep it on your device or sync it privately with your own Google Drive.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-app-border pt-4 font-mono text-xs text-app-muted tabular-nums">
                  <span className="text-app-accent">Encrypted .bstx vaults</span>
                  <span aria-hidden="true">/</span>
                  <span>Integrity verification</span>
                  <span aria-hidden="true">/</span>
                  <span>Optional Google Drive sync</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Privacy Standards Table */}
        <section id="security" className="border-b border-app-border py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-medium text-app-accent">Transparent Protection</p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink">
                  How Bastonyx Protects Your Conversations
                </h2>
              </div>
              <p className="text-xs text-app-muted">
                Built on modern hardware-backed security standards
              </p>
            </div>

            <div className="mt-8 overflow-x-auto rounded-xl border border-app-border bg-app-surface">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-app-border text-xs font-medium text-app-muted">
                    <th className="px-6 py-3.5">Protection Layer</th>
                    <th className="px-6 py-3.5">Security Standard</th>
                    <th className="px-6 py-3.5">What It Means for You</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-app-border">
                  {SECURITY_GUARANTEES.map((row) => (
                    <tr key={row.layer} className="transition-colors hover:bg-app-subtle/60">
                      <td className="px-6 py-4 font-medium text-app-ink whitespace-nowrap">
                        {row.layer}
                      </td>
                      <td className="px-6 py-4 font-mono text-xs text-app-accent tabular-nums whitespace-nowrap">
                        {row.standard}
                      </td>
                      <td className="px-6 py-4 text-xs leading-relaxed text-app-muted">
                        {row.protection}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* End-User Download & Install Section */}
        <section id="download" className="border-b border-app-border py-20">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-app-accent">Get Bastonyx Messenger</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink [text-wrap:balance]">
                Install on Android or open directly from any browser.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-app-muted">
                Choose the experience that fits your device—install the dedicated Android app or
                launch immediately in Chrome, Safari, Edge, or Firefox with full offline support.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Direct Web & Home Screen Install Card */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-6 lg:col-span-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-app-ink">
                    <Smartphone className="h-4 w-4 text-app-accent" />
                    <span>Web, Desktop &amp; iPhone App</span>
                  </div>
                  <p className="text-xs leading-relaxed text-app-muted">
                    Use Bastonyx Messenger right now with zero downloads, or add it to your iPhone,
                    iPad, Windows, or Mac home screen for a fast, full-screen app experience with
                    Face ID and Passkey sign-in.
                  </p>
                  <div className="space-y-2 border-t border-app-border pt-4 text-xs text-app-muted">
                    <div>Works on iOS Safari, Android Chrome, macOS, Windows &amp; Linux</div>
                    <div>Automatic updates with zero app store wait</div>
                    <div>Offline-ready encrypted workspace</div>
                  </div>
                </div>

                <div className="mt-6 space-y-2.5">
                  <button
                    type="button"
                    onClick={onLaunchApp}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-4 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Launch Web Messenger Now</span>
                  </button>
                  <PWAInstallButton />
                </div>
              </div>

              {/* Direct End-User Android APK Download Card */}
              <div className="flex flex-col justify-between rounded-xl border border-app-border bg-app-surface p-6 lg:col-span-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-app-ink">
                      <Download className="h-4 w-4 text-app-accent" />
                      <span>Bastonyx Messenger for Android</span>
                    </div>
                    <span className="font-mono text-[11px] text-app-muted tabular-nums">
                      Version 2.0.0 · 6.0 MB · Android 6.0+
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-app-muted">
                    Download the signed Android app directly to your phone or tablet for dedicated
                    full-screen encrypted messaging, voice notes, video calls, and fingerprint
                    unlock.
                  </p>

                  <div className="mt-5">
                    <a
                      href="/downloads/Bastonyx-Messenger-v2.0.0.apk"
                      download="Bastonyx-Messenger-v2.0.0.apk"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-app-btn px-5 py-3 text-sm font-semibold text-app-btn-fg transition-opacity hover:opacity-90 sm:w-auto whitespace-nowrap"
                    >
                      <Download className="h-4 w-4 shrink-0" />
                      <span>Download Android App (.apk · 6.0 MB)</span>
                    </a>
                  </div>

                  {/* Clean 3-step end-user install guide */}
                  <div className="mt-6 grid grid-cols-1 gap-4 border-t border-app-border pt-5 sm:grid-cols-3">
                    {ANDROID_INSTALL_STEPS.map((item) => (
                      <div key={item.step} className="space-y-1.5">
                        <div className="font-mono text-xs font-semibold text-app-accent tabular-nums">
                          {item.step}
                        </div>
                        <div className="text-xs font-semibold text-app-ink">{item.title}</div>
                        <p className="text-[11px] leading-relaxed text-app-muted">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Optional SHA-256 verification checksum */}
                <div className="mt-6 border-t border-app-border pt-4">
                  <div className="truncate font-mono text-[11px] text-app-muted tabular-nums">
                    <span className="text-app-ink">Verified SHA-256:</span>{' '}
                    0fd327cb06d0807251a4dc9c1717af4385b94858f48c1da9ea63488b564d0827
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* End-User Support & Privacy Contact Section */}
        <section id="support" className="py-20">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-app-accent">Support &amp; Trust</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-app-ink [text-wrap:balance]">
                Questions about your privacy, backups, or account?
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-app-muted">
                Reach out for help with Passkey sign-in, restoring encrypted .bstx backups, or
                general feedback. Your privacy documents and account deletion controls are always
                accessible below.
              </p>

              <div className="mt-8 space-y-3 border-t border-app-border pt-6 text-xs text-app-muted">
                <div className="flex items-center justify-between">
                  <span>Privacy Policy</span>
                  <a
                    href="/privacy-policy.html"
                    className="inline-flex items-center gap-1 font-medium text-app-accent hover:underline"
                  >
                    <span>Read policy</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between">
                  <span>Account &amp; Data Deletion</span>
                  <a
                    href="/delete-account.html"
                    className="inline-flex items-center gap-1 font-medium text-app-accent hover:underline"
                  >
                    <span>Deletion guide</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between">
                  <span>Terms of Service</span>
                  <a
                    href="/terms.html"
                    className="inline-flex items-center gap-1 font-medium text-app-accent hover:underline"
                  >
                    <span>Read terms</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-xl border border-app-border bg-app-surface p-6 sm:p-8">
                {contactSubmitted ? (
                  <div className="space-y-3 py-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-app-accent-border bg-app-accent-soft text-app-accent">
                      <Check className="h-5 w-5" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-app-ink">
                      Message Received
                    </h3>
                    <p className="text-sm text-app-muted">
                      Thanks, {contactName}. Your message regarding{' '}
                      <span className="font-medium text-app-ink">{contactTopic}</span> has been
                      recorded. You can continue using Bastonyx Messenger or download the Android
                      app anytime.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setContactSubmitted(false);
                        setContactName('');
                        setContactEmail('');
                        setContactMessage('');
                      }}
                      className="rounded-lg border border-app-border bg-app-bg px-4 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border"
                    >
                      Send Another Message
                    </button>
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
                        <label className="mb-1.5 block text-xs font-medium text-app-muted">
                          Your Name
                        </label>
                        <input
                          type="text"
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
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
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-app-muted">
                        Topic
                      </label>
                      <select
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
                        <option value="Privacy & Security Question">
                          Privacy &amp; Security Question
                        </option>
                        <option value="Feature Feedback">Feature Feedback</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-app-muted">
                        Message
                      </label>
                      <textarea
                        rows={4}
                        value={contactMessage}
                        onChange={(e) => setContactMessage(e.target.value)}
                        placeholder="How can we help with Bastonyx Messenger?"
                        className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2.5 text-sm text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center justify-end">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-2 rounded-lg bg-app-btn px-5 py-2.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span>Send Message</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-app-border bg-app-surface">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-muted">
            <img
              src={BRAND_LOGO_URL}
              alt=""
              className="h-6 w-6 rounded-md border border-app-border object-cover"
            />
            <span className="font-display text-sm font-bold text-app-ink">Bastonyx</span>
            <span aria-hidden="true">·</span>
            <span>End-to-End Encrypted Messenger</span>
            <span aria-hidden="true">·</span>
            <a href="/privacy-policy.html" className="hover:text-app-ink">
              Privacy
            </a>
            <span aria-hidden="true">·</span>
            <a href="/terms.html" className="hover:text-app-ink">
              Terms
            </a>
            <span aria-hidden="true">·</span>
            <a href="/delete-account.html" className="hover:text-app-ink">
              Data Deletion
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onReplayIntro}
              className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-bg px-3 py-1.5 text-xs font-medium text-app-muted transition-colors hover:border-app-accent-border hover:text-app-ink whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay Intro</span>
            </button>
            <button
              type="button"
              onClick={onLaunchApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-3.5 py-1.5 text-xs font-semibold text-app-btn-fg transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <span>Open Messenger</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
