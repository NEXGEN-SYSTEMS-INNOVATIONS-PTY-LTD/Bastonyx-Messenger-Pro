import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  MessageSquarePlus,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { generateIdentityFingerprint } from '../lib/e2ee';
import { formatShortDateTime } from '../lib/format';
import type { Contact } from '../types';

interface ContactsViewProps {
  contacts: Contact[];
  isCloudSignedIn: boolean;
  onAddContact: (contact: Contact) => void;
  onDeleteContact: (id: string) => void;
  onToggleVerifyContact: (id: string) => void;
  onStartDirectChat: (contact: Contact) => Promise<void>;
  onRedeemInviteCode: (code: string) => Promise<void>;
  onNotify: (type: 'success' | 'info' | 'warning' | 'error', title: string, detail?: string) => void;
}

export default function ContactsView({
  contacts,
  isCloudSignedIn,
  onAddContact,
  onDeleteContact,
  onToggleVerifyContact,
  onStartDirectChat,
  onRedeemInviteCode,
  onNotify,
}: ContactsViewProps) {
  const [search, setSearch] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [customFp, setCustomFp] = useState('');
  const [creating, setCreating] = useState(false);

  const filtered = contacts.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.handle.toLowerCase().includes(q) ||
      c.publicKeyFingerprint.toLowerCase().includes(q)
    );
  });

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      onNotify('warning', 'Name required', 'Enter a contact name with at least 2 characters.');
      return;
    }
    setCreating(true);
    try {
      const fp = customFp.trim() || (await generateIdentityFingerprint());
      const cleanHandle = handle.trim()
        ? handle.trim().startsWith('@')
          ? handle.trim()
          : `@${handle.trim()}`
        : `@${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '.')}`;

      onAddContact({
        id: `cnt_${crypto.randomUUID().slice(0, 10)}`,
        name: name.trim(),
        handle: cleanHandle,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        publicKeyFingerprint: fp,
        verified: Boolean(customFp.trim()),
        addedAt: new Date().toISOString(),
      });

      setName('');
      setHandle('');
      setEmail('');
      setPhone('');
      setCustomFp('');
      setShowAddForm(false);
      onNotify('success', 'Contact added', `${name.trim()} added with P-384 key fingerprint.`);
    } finally {
      setCreating(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setRedeeming(true);
    try {
      await onRedeemInviteCode(inviteCode.trim());
      setInviteCode('');
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-app-border pb-5">
          <div>
            <h2 className="text-xl font-semibold text-app-ink">Contacts & Invite Redemption</h2>
            <p className="mt-1 text-sm text-app-muted">
              Verify ECDH P-384 public key fingerprints or redeem a one-time BSTX invite token to
              join a live encrypted room.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-app-btn px-3.5 py-2 text-xs font-semibold text-app-btn-fg whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Contact
          </button>
        </div>

        {/* Invite Code Redemption Bar */}
        <form
          onSubmit={(e) => void handleRedeem(e)}
          className="rounded-xl border border-app-border bg-app-surface p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
            <Ticket className="h-4 w-4 text-app-accent" />
            <span>Redeem BSTX Invite Code</span>
          </div>
          <p className="mt-1 text-xs text-app-muted">
            {isCloudSignedIn
              ? 'Paste the full zero-knowledge BSTX invite token (including the ".<secret>" suffix) to decrypt and join the live Firestore cloud room.'
              : 'Sign in with Google in Backups to join cross-device cloud rooms, or redeem local invite codes offline.'}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="BSTX-DM-XXXXXX-XXXXXX-XXXXXX.<invite-secret>"
              className="flex-1 rounded-lg border border-app-border bg-app-bg px-3.5 py-2 font-mono text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={redeeming || !inviteCode.trim()}
              className="rounded-lg bg-app-btn px-4 py-2 text-xs font-semibold text-app-btn-fg disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {redeeming ? 'Joining Room...' : 'Redeem & Join'}
            </button>
          </div>
        </form>

        {/* Add Contact Form */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleAddSubmit(e)}
            className="space-y-4 rounded-xl border border-app-accent-border bg-app-surface p-5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
              <UserPlus className="h-4 w-4 text-app-accent" />
              <span>New P-384 Contact</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name *"
                className="rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
              />
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@handle (optional)"
                className="rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email (optional)"
                className="rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="rounded-lg border border-app-border bg-app-bg px-3.5 py-2 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
              />
            </div>
            <div>
              <input
                type="text"
                value={customFp}
                onChange={(e) => setCustomFp(e.target.value)}
                placeholder="Optional P-384 SHA-384 fingerprint (leave blank to generate one)"
                className="w-full rounded-lg border border-app-border bg-app-bg px-3.5 py-2 font-mono text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg border border-app-border px-3.5 py-1.5 text-xs text-app-muted hover:text-app-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-app-btn px-4 py-1.5 text-xs font-semibold text-app-btn-fg disabled:opacity-40"
              >
                {creating ? 'Generating P-384...' : 'Save Contact'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Contacts Table */}
        <div className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-app-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contacts or fingerprints..."
              className="w-full rounded-lg border border-app-border bg-app-surface py-2 pr-3 pl-9 text-xs text-app-ink placeholder:text-app-muted focus:border-app-accent focus:outline-none"
            />
          </div>

          <div className="divide-y divide-app-border rounded-xl border border-app-border bg-app-surface">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-app-muted">
                No contacts match your search.
              </div>
            ) : (
              filtered.map((contact) => (
                <div
                  key={contact.id}
                  className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-app-ink">{contact.name}</span>
                      <span className="text-xs text-app-muted">{contact.handle}</span>
                      <span className="text-app-muted" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          contact.verified ? 'text-app-accent' : 'text-amber-400'
                        }`}
                      >
                        {contact.verified ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        {contact.verified ? 'Key Verified' : 'Unverified Key'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-app-muted">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-app-ink">
                        <KeyRound className="h-3 w-3 text-app-accent" />
                        {contact.publicKeyFingerprint}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] tabular-nums">
                        Added {formatShortDateTime(contact.addedAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleVerifyContact(contact.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-app-border bg-app-bg px-2.5 py-1.5 text-xs font-medium text-app-ink hover:border-app-accent-border whitespace-nowrap"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-app-accent" />
                      {contact.verified ? 'Mark Unverified' : 'Verify Key'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onStartDirectChat(contact)}
                      className="inline-flex items-center gap-1 rounded-lg bg-app-btn px-3 py-1.5 text-xs font-semibold text-app-btn-fg whitespace-nowrap"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      Message
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteContact(contact.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-app-border bg-app-bg text-app-muted hover:border-red-500/40 hover:text-red-400"
                      aria-label={`Delete ${contact.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
