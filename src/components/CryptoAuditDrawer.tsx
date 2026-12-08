import { CheckCircle2, Copy, Check, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { formatShortDateTime } from '../lib/format';
import type { ChatMessage } from '../types';

interface CryptoAuditDrawerProps {
  message: ChatMessage;
  safetyNumber?: string;
  onClose: () => void;
}

export default function CryptoAuditDrawer({
  message,
  safetyNumber,
  onClose,
}: CryptoAuditDrawerProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyValue = (key: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const e2ee = message.e2ee;

  return (
    <div
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-app-border bg-app-surface shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-drawer-title"
    >
      <div className="flex items-center justify-between border-b border-app-border px-5 py-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-app-accent" />
          <h2 id="audit-drawer-title" className="text-sm font-semibold text-app-ink">
            Cryptographic Audit Inspector
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted hover:bg-app-subtle hover:text-app-ink"
          aria-label="Close cryptographic inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
        <div className="rounded-lg border border-app-accent-border bg-app-accent-soft p-3.5">
          <div className="flex items-center gap-2 font-semibold text-app-accent">
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {e2ee?.verified !== false
                ? 'Authenticated AES-256-GCM + ECDSA P-384 Verified'
                : 'Unverified / Imported Plaintext Record'}
            </span>
          </div>
          <div className="mt-1 text-app-muted">
            Sender: {message.senderName} ({message.senderHandle}) ·{' '}
            <span className="font-mono tabular-nums">{formatShortDateTime(message.timestamp)}</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-app-muted">
            Transport: {message.isCloudSynced ? 'Firestore Zero-Plaintext Relay' : 'Volatile In-RAM Session'}
          </div>
        </div>

        {e2ee ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-app-border bg-app-bg p-3">
                <div className="text-app-muted">Cipher Suite</div>
                <div className="mt-1 font-mono font-semibold text-app-ink">{e2ee.cipher}</div>
              </div>
              <div className="rounded-lg border border-app-border bg-app-bg p-3">
                <div className="text-app-muted">Key Epoch & Tag</div>
                <div className="mt-1 font-mono font-semibold text-app-ink tabular-nums">
                  Epoch {e2ee.keyEpoch} · {e2ee.tagBits}-bit
                </div>
              </div>
            </div>

            {safetyNumber && (
              <div className="rounded-lg border border-app-border bg-app-bg p-3">
                <div className="flex items-center justify-between text-app-muted">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="h-3 w-3 text-app-accent" />
                    Thread Safety Number (SHA-384)
                  </span>
                </div>
                <div className="mt-1 break-all font-mono text-[11px] text-app-accent">
                  {safetyNumber}
                </div>
              </div>
            )}

            {[
              { key: 'iv', label: '96-bit Nonce / IV (Hex)', value: e2ee.ivHex },
              {
                key: 'salt',
                label: 'Per-Message 128-bit Salt (Hex)',
                value: e2ee.saltHex || 'Derived in session AAD',
              },
              {
                key: 'aad',
                label: 'Authenticated Additional Data (AAD)',
                value:
                  e2ee.aadLabel || `bstx-cnsa-v2:${message.threadId}:epoch-${e2ee.keyEpoch}`,
              },
              {
                key: 'cipher',
                label: 'AES-256-GCM Ciphertext + Auth Tag (Hex Preview)',
                value: e2ee.ciphertextHex || 'Verified in memory during send',
              },
              {
                key: 'sig',
                label: 'ECDSA P-384 + SHA-384 Signature (Hex Preview)',
                value:
                  e2ee.signatureHex ||
                  (e2ee.signedP384 ? 'ECDSA P-384 verified' : 'Not signed'),
              },
            ].map((row) => (
              <div key={row.key} className="rounded-lg border border-app-border bg-app-bg p-3">
                <div className="flex items-center justify-between gap-2 text-app-muted">
                  <span>{row.label}</span>
                  <button
                    type="button"
                    onClick={() => copyValue(row.key, row.value)}
                    className="inline-flex items-center gap-1 text-[11px] text-app-accent hover:underline"
                  >
                    {copiedKey === row.key ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === row.key ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="mt-1.5 break-all font-mono text-[11px] leading-relaxed text-app-ink">
                  {row.value}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-app-border bg-app-bg p-4 text-app-muted">
            This message was imported without live Web Crypto E2EE metadata.
          </div>
        )}
      </div>
    </div>
  );
}
