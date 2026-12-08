import { useState } from 'react';
import { EyeOff, HelpCircle, Info, KeyRound, RefreshCw, Shield, X } from 'lucide-react';
import type { AutonomousShieldState, LocalAccountRecord } from '../lib/autonomousShield';

interface HelpAboutModalProps {
  shield: AutonomousShieldState;
  account: LocalAccountRecord | null;
  privacyBlurEnabled: boolean;
  onTogglePrivacyBlur: (enabled: boolean) => void;
  onRotateShield: () => void;
  onOpenAccountSetup: () => void;
  onClose: () => void;
}

const FAQ_ITEMS = [
  {
    q: 'Are conversations or attachments written to browser storage?',
    a: 'No. Messages, decryption keys, and attachment blobs stay strictly in volatile JavaScript memory. Reloading clears them unless you seal a local encrypted .bstx backup.',
  },
  {
    q: 'What cryptographic primitives protect each thread?',
    a: 'Threads run ephemeral ECDH P-384 key agreement, HKDF-SHA384 key derivation, ECDSA P-384 + SHA-384 packet signing, and AES-256-GCM with 128-bit authentication tags and per-message salts.',
  },
  {
    q: 'How are .bstx backup files secured?',
    a: 'Password and passphrase backups derive keys with 600,000 PBKDF2-SHA256 iterations; 256-bit key mode uses HKDF-SHA256. The 48-byte binary header is authenticated as AES-256-GCM AAD.',
  },
  {
    q: 'How does the disappearing burn timer work?',
    a: 'Every outgoing message carries an expiration timestamp between 1 minute and 1 hour. A background sweep purges expired messages from memory automatically.',
  },
];

export default function HelpAboutModal({
  shield,
  account,
  privacyBlurEnabled,
  onTogglePrivacyBlur,
  onRotateShield,
  onOpenAccountSetup,
  onClose,
}: HelpAboutModalProps) {
  const [tab, setTab] = useState<'shield' | 'faq' | 'about'>('shield');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-app-border bg-app-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-app-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-app-accent" />
            <h2 id="help-modal-title" className="text-base font-semibold text-app-ink">
              Privacy Shield & Security Reference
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

        <div className="border-b border-app-border px-6 py-2.5">
          <div className="inline-flex gap-1 rounded-lg bg-app-bg p-1">
            {(
              [
                { id: 'shield', label: 'Autonomous Shield', icon: Shield },
                { id: 'faq', label: 'Security FAQ', icon: HelpCircle },
                { id: 'about', label: 'About', icon: Info },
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
                      {account ? `${account.displayName} (${account.identifier})` : 'Guest Ephemeral Identity'}
                    </div>
                    <div className="text-app-muted">
                      {account?.twoFaEnabled ? 'TOTP 2FA enabled' : '2FA optional · configure in Identity Setup'}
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

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onRotateShield}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate Relay IP & Virtual MAC Now
                </button>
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
            <div className="space-y-3 text-sm text-app-muted">
              <h3 className="text-base font-semibold text-app-ink">Bastonyx Messenger</h3>
              <p className="leading-relaxed">
                Memory-only private messaging workspace combining CNSA-aligned Web Crypto (ECDH
                P-384, ECDSA P-384, HKDF-SHA384, AES-256-GCM), mandatory disappearing burn timers,
                MediaRecorder voice notes, isolated encrypted calls, and portable PBKDF2-protected
                .bstx backup archives.
              </p>
              <div className="rounded-lg border border-app-border bg-app-bg p-3.5 font-mono text-xs text-app-ink">
                Cipher Suite: ECDH-P384 · ECDSA-P384 · HKDF-SHA384 · AES-256-GCM (128-bit tag)
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
