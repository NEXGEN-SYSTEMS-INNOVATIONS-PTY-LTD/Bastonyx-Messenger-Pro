# Bastonyx Messenger v2.0.0

Zero-knowledge, end-to-end encrypted messenger with separated **Web (PWA)** and **Android WebView** builds powered by **React 19.1**, **TypeScript 5.8**, **Tailwind CSS 4.1**, **Vite 6.3**, **Firebase 13.4** (`bastonyx-messenger`), and **AndroidX WebViewAssetLoader** (API 23–35).

All local conversations, decryption keys, and attachment blobs stay strictly in volatile JavaScript memory (RAM) with a deep obsidian dark theme (`#070b14`) and bright electric blue (`#38bdf8` / `#2563eb`) accents.

---

## Core Architecture & Features

### 1. Public-Facing Launch Flow
- **Two-Stage Splash Intro (`src/components/SplashSequence.tsx`)**: Smooth dark obsidian loading progress bar (`0%–100%`) followed by the Bastonyx shield intro (respecting `prefers-reduced-motion`).
- **Sign Up / Log In Page (`src/components/AuthPage.tsx`)**: Automatically opens right after the splash screen with explicit Terms/Privacy consent links, Google Sign-In, WebAuthn Passkey/Biometric authentication, and Email & Passphrase (+ RFC 6238 TOTP 2FA / recovery code) login.
- **Public Website (`src/components/WebsiteHome.tsx`)**: Accessible from the Sign Up / Log In page with verified feature specifications, mobile/desktop install options, direct `mailto:` + copyable support launcher, and static legal pages.

### 2. Cryptographic & Storage Stack
| Security Layer | Primitive / Implementation | Scope |
| :--- | :--- | :--- |
| Key Agreement | `ECDH P-384` + `HKDF-SHA384` | Ephemeral per-thread sessions & per-member wrapped Cloud Relay envelopes |
| Message Cipher | `AES-256-GCM` (96-bit IV, 128-bit tag) | Text messages, voice notes, file attachments, and encrypted WebRTC call signals |
| Message Integrity | `ECDSA P-384` (`SHA-384`) | Per-message signatures auditable in the Crypto Audit Drawer |
| Biometric, Passkey & 2FA | `WebAuthn FIDO2` (`ES256`/`RS256`) + `RFC 6238 TOTP` (`HMAC-SHA1`) | Platform biometrics, synced/hardware Passkeys, standard authenticator apps (`otpauth://`), and SHA-384 recovery codes |
| Backup Vault (`.bstx`) | `PBKDF2-SHA256` (600,000 rounds) or `HKDF-SHA256` + `AES-256-GCM` | 48-byte authenticated AAD header; local download, dry-run verify, and optional Google Drive `drive.file` sync |
| Storage & Retention | Volatile RAM + Firestore TTL (`expireAt`) | Decrypted messages, private keys, attachments, and Drive OAuth tokens stay strictly in RAM (1m–1h burn timers); optional lock-screen hashes/public keys & font/density settings use `localStorage` |

---

## Separated Web & Android Builds

| Build Target | Command | Output | Service Worker / PWA |
| :--- | :--- | :--- | :--- |
| **Web App (PWA)** | `npm run build:web` | `dist/` (verified by `scripts/verify-web-build.mjs`) | Enabled (`sw.js`, `manifest.webmanifest`) |
| **Android App (WebView)** | `npm run build:app` | `dist-android/` → synced cleanly into `android/app/src/main/assets/` | Disabled (assets served locally via `WebViewAssetLoader`) |

### Quick Start (Local Development)
```bash
npm install
cp .env.example .env
npm run dev
```

### Available NPM Scripts
| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server on port `3000` |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run audit:rules` | Audit `firestore.rules` with `@firebase/eslint-plugin-security-rules` |
| `npm run build:web` | Build and verify the isolated public Web PWA bundle into `dist/` |
| `npm run build:app` | Build the isolated Android bundle (`dist-android/`) and sync fresh assets into `android/app/src/main/assets/` |
| `npm run deploy:web` | Build the web bundle and deploy to Firebase Hosting (`bastonyx-messenger`) |

---

## GitHub Actions Workflows (Separated CI)
- **`.github/workflows/build-web.yml`**: Lints, audits Firestore rules, and builds the isolated Web PWA artifact (`bastonyx-web-dist`).
- **`.github/workflows/build-android.yml`**: Runs `npm run build:app`, compiles signed/release `.apk` & `.aab` via Gradle, generates `SHA256SUMS.txt`, and on `v*` tags publishes a clean GitHub Release while removing predated older releases.
- **`.github/workflows/cleanup-old-releases.yml`**: One-click manual workflow to delete predated older GitHub Releases, tags, and old CI artifacts.

---

## Publishing Cost Summary (AUD)
| Item | Estimated Cost (AUD) | Notes |
| :--- | :--- | :--- |
| Google Play Console Registration | ~A$38–$40 (one-time) | US$25 developer registration fee |
| GitHub Actions CI Builds | A$0 | Free tier covers standard Web & Android CI builds |
| Firebase Spark Plan (Hosting + Firestore) | A$0 | Free tier; pay-as-you-go Blaze only if quotas exceeded |
