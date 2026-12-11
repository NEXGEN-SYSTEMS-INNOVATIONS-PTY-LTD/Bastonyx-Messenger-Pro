import type { BiometricCredentialRecord } from './webauthnBiometrics';

export interface AutonomousShieldState {
  maskedIp: string;
  exitNode: string;
  latencyMs: number;
  virtualMac: string;
  macRotations: number;
}

export interface LocalAccountRecord {
  displayName: string;
  identifier: string;
  method: 'email' | 'phone' | 'passkey';
  passHashHex: string;
  twoFaEnabled: boolean;
  twoFaSecret: string | null;
  recoveryCodeHashes?: string[];
  biometricCredential?: BiometricCredentialRecord | null;
  passkeys?: BiometricCredentialRecord[];
  requireLoginOnStart?: boolean;
  createdAt: string;
}

export interface FontPreference {
  fontFamily: string;
  fontSizePx: number;
}

export const ACCOUNT_STORAGE_KEY = 'bastonyx_v2_account';
export const FONT_STORAGE_KEY = 'bastonyx_v2_font';

export const BURN_TIMER_PRESETS = [
  { seconds: 60, label: '1m' },
  { seconds: 300, label: '5m' },
  { seconds: 900, label: '15m' },
  { seconds: 1800, label: '30m' },
  { seconds: 3600, label: '1h' },
] as const;

export const FONT_OPTIONS = [
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', 'Public Sans', system-ui, sans-serif" },
  { label: 'Inter', value: "'Inter', system-ui, sans-serif" },
  { label: 'Space Grotesk', value: "'Space Grotesk', system-ui, sans-serif" },
  { label: 'Outfit', value: "'Outfit', system-ui, sans-serif" },
  { label: 'JetBrains Mono', value: "'JetBrains Mono', ui-monospace, monospace" },
] as const;

export const COUNTRY_CODES = [
  { label: 'AU +61', code: '+61' },
  { label: 'US/CA +1', code: '+1' },
  { label: 'UK +44', code: '+44' },
  { label: 'NZ +64', code: '+64' },
  { label: 'DE +49', code: '+49' },
  { label: 'FR +33', code: '+33' },
  { label: 'JP +81', code: '+81' },
  { label: 'SG +65', code: '+65' },
  { label: 'IN +91', code: '+91' },
  { label: 'TR +90', code: '+90' },
  { label: 'AE +971', code: '+971' },
  { label: 'CH +41', code: '+41' },
  { label: 'NL +31', code: '+31' },
  { label: 'SE +46', code: '+46' },
  { label: 'BR +55', code: '+55' },
  { label: 'ZA +27', code: '+27' },
  { label: 'KR +82', code: '+82' },
  { label: 'IE +353', code: '+353' },
] as const;

const VALID_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'google.com',
  'yahoo.com', 'yahoo.com.au', 'yahoo.co.uk', 'yahoo.ca', 'yahoo.fr', 'yahoo.de', 'yahoo.co.jp', 'ymail.com',
  'hotmail.com', 'hotmail.co.uk', 'hotmail.com.au', 'outlook.com', 'outlook.com.au', 'live.com', 'live.com.au', 'msn.com',
  'icloud.com', 'me.com', 'mac.com',
  'proton.me', 'protonmail.com', 'pm.me',
  'aol.com', 'zoho.com', 'zohomail.com', 'gmx.com', 'gmx.net', 'mail.com', 'fastmail.com', 'tutanota.com', 'tuta.io', 'yandex.com',
]);

const MASK_NODES = [
  { name: 'Zurich-CH', latency: 11 },
  { name: 'Reykjavik-IS', latency: 13 },
  { name: 'Geneva-CH', latency: 12 },
  { name: 'Sydney-AU', latency: 9 },
  { name: 'Helsinki-FI', latency: 14 },
];

export function generateMaskedNetwork(): { maskedIp: string; exitNode: string; latencyMs: number } {
  const b = crypto.getRandomValues(new Uint8Array(6));
  const node = MASK_NODES[b[0] % MASK_NODES.length];
  return {
    maskedIp: `10.${(b[1] % 220) + 16}.${b[2]}.${(b[3] % 250) + 2}`,
    exitNode: node.name,
    latencyMs: node.latency,
  };
}

/** Generates a valid IEEE-802 locally-administered unicast virtual MAC address. */
export function generateLocalVirtualMac(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  bytes[0] = (bytes[0] | 0x02) & 0xfe;
  return Array.from(bytes)
    .map((x) => x.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

export function evaluatePassphrase(pass: string) {
  const upperCount = (pass.match(/[A-Z]/g) || []).length;
  const hasLower = /[a-z]/.test(pass);
  const hasNum = /[0-9]/.test(pass);
  const hasSpec = /[^A-Za-z0-9]/.test(pass);
  const exactOneUpper = upperCount === 1;
  return {
    upperCount,
    exactOneUpper,
    hasLower,
    hasNum,
    hasSpec,
    valid: exactOneUpper && hasLower && hasNum && hasSpec,
  };
}

export function getPassphraseError(pass: string): string {
  const r = evaluatePassphrase(pass);
  if (r.valid) return '';
  const issues: string[] = [];
  if (r.upperCount === 0) issues.push('strictly 1 uppercase letter');
  else if (r.upperCount > 1) issues.push(`strictly 1 uppercase letter (found ${r.upperCount})`);
  if (!r.hasLower) issues.push('at least 1 lowercase letter');
  if (!r.hasNum) issues.push('at least 1 number');
  if (!r.hasSpec) issues.push('at least 1 special character');
  return `Passphrase must contain ${issues.join(', ')} (in any order).`;
}

export function validateGlobalEmail(email: string): { ok: true; identifier: string } | { ok: false; error: string } {
  const clean = email.trim().toLowerCase();
  const match = clean.match(/^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/);
  if (!match) return { ok: false, error: 'Enter a valid email address.' };
  if (!VALID_EMAIL_DOMAINS.has(match[1])) {
    return {
      ok: false,
      error: 'Use an active global email provider (Google, Yahoo, Hotmail, Outlook, Live, iCloud, Proton, etc.).',
    };
  }
  return { ok: true, identifier: clean };
}

export function validateIntlPhone(
  countryCode: string,
  customCode: string,
  rawPhone: string
): { ok: true; identifier: string } | { ok: false; error: string } {
  const code = (countryCode === 'custom' ? customCode.trim() : countryCode).replace(/\s+/g, '');
  if (!/^\+[1-9][0-9]{0,3}$/.test(code)) {
    return { ok: false, error: 'Enter a valid country area code (e.g., +61, +1, +44).' };
  }
  const digits = rawPhone.replace(/[\s\-().]/g, '').replace(/^0+/, '');
  if (!/^[0-9]{6,14}$/.test(digits)) {
    return { ok: false, error: 'Enter a valid active phone number (6–14 digits).' };
  }
  return { ok: true, identifier: `${code}${digits}` };
}

export function generate6DigitCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return String(n).padStart(6, '0');
}

export function generateBase32Secret(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes)
    .map((b) => alphabet[b % 32])
    .join('');
}

/** Generates 8 single-use 2FA recovery codes formatted as XXXX-XXXX. */
export function generateRecoveryCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    const raw = Array.from(bytes)
      .map((b) => alphabet[b % alphabet.length])
      .join('');
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export async function hashRecoveryCode(code: string): Promise<string> {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const data = new TextEncoder().encode(`bastonyx-recovery-v2|${normalized}`);
  const digest = await crypto.subtle.digest('SHA-384', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPassphrase(identifier: string, pass: string): Promise<string> {
  const data = new TextEncoder().encode(`bastonyx-auth-v2|${identifier.toLowerCase()}|${pass}`);
  const digest = await crypto.subtle.digest('SHA-384', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeTotpCode(secret: string): Promise<string> {
  const step = Math.floor(Date.now() / 30_000);
  const data = new TextEncoder().encode(`${secret}|${step}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const b = new Uint8Array(digest);
  const num = ((b[0] << 16) | (b[1] << 8) | b[2]) % 1_000_000;
  return String(num).padStart(6, '0');
}

export function loadLocalAccount(): LocalAccountRecord | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LocalAccountRecord) : null;
  } catch {
    return null;
  }
}

export function saveLocalAccount(record: LocalAccountRecord): void {
  try {
    localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in sandboxed previews
  }
}

export function clearLocalAccount(): void {
  try {
    localStorage.removeItem(ACCOUNT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function applyFontPreference(pref: FontPreference, persist = true): void {
  document.documentElement.style.setProperty('--app-font-family', pref.fontFamily);
  document.documentElement.style.setProperty('--app-msg-size', `${pref.fontSizePx}px`);
  document.body.style.fontFamily = pref.fontFamily;
  if (persist) {
    try {
      localStorage.setItem(FONT_STORAGE_KEY, JSON.stringify(pref));
    } catch {
      // Ignore storage errors
    }
  }
}

export function loadFontPreference(): FontPreference {
  try {
    const raw = localStorage.getItem(FONT_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as FontPreference;
  } catch {
    // Fallback
  }
  return { fontFamily: FONT_OPTIONS[0].value, fontSizePx: 14 };
}

export function formatCountdown(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  return `${Math.max(0, seconds)}s`;
}
