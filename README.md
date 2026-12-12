# Bastonyx Messenger v2.0.0

Zero-knowledge, end-to-end encrypted messenger, PWA, and self-contained Android application built with **React 19.1**, **TypeScript 5.8**, **Tailwind CSS 4.1**, **Vite 6.3**, **Firebase 13.4**, and **AndroidX WebViewAssetLoader** (API 23–35).

All local conversations, decryption keys, and attachment blobs stay strictly in volatile JavaScript memory (RAM) with a deep obsidian dark theme (`#070b14`) and bright electric blue (`#38bdf8` / `#2563eb`) accents.

---

## Core Architecture & Features

### 1. Launch Sequence & Marketing Website
- **Two-Stage Splash Intro (`src/components/SplashSequence.tsx`)**: Starts with a dark obsidian bright-blue loading progress bar (`0%–100%`), transitions into a full-screen Bastonyx shield logo spinning at a slow-to-moderate speed, and lands on the full Bastonyx homepage (with a `Skip intro` control, `prefers-reduced-motion` compliance, and a footer `Replay Splash Intro` button).
- **Bastonyx Website (`src/components/WebsiteHome.tsx`)**: Hero visual showcase, asymmetric capabilities bento grid, verified cryptographic specification table, direct Android `.apk` / `.aab` & PWA downloads, validated deployment inquiry form, and one-click **Launch App** into the live Messenger workspace.

### 2. Cryptographic & Storage Stack
| Security Layer | Primitive / Implementation | Scope |
| :--- | :--- | :--- |
| Key Agreement | `ECDH P-384` + `HKDF-SHA384` | Ephemeral per-thread sessions & per-member wrapped Cloud Relay envelopes |
| Message Cipher | `AES-256-GCM` (96-bit IV, 128-bit tag) | Text messages, voice notes, file attachments, and encrypted call packets |
| Message Integrity | `ECDSA P-384` (`SHA-384`) | Per-message signatures auditable in the Crypto Audit Drawer |
| Biometric & Passkey Login | `WebAuthn FIDO2` (`ES256` / `RS256`) | Face ID, Touch ID, Windows Hello, Android Fingerprint, synced Passkeys, and FIDO2 security keys |
| Backup Vault (`.bstx`) | `PBKDF2-SHA256` (600,000 rounds) + `AES-256-GCM` | 48-byte authenticated AAD header; local download, dry-run verify, and optional Google Drive `drive.file` sync |
| Expiration & Retention | Volatile RAM + Firestore TTL (`expireAt`) | Zero browser disk writes for messages; mandatory 1m–1h burn timers |

### 3. Biometric, Passkey & Passphrase Lock Screen
- **Passwordless Login (`src/lib/webauthnBiometrics.ts`, `OnboardingFlow.tsx`, `LockScreen.tsx`)**: Enroll multiple device biometrics (`authenticatorAttachment: 'platform'`) and cross-platform Passkeys / FIDO2 security keys (`residentKey: 'required'`).
- **Cryptographic Verification**: Every unlock issues a fresh 32-byte CSPRNG challenge and verifies `clientDataJSON` (`type`, `challenge`, `origin`), constant-time `rpId` SHA-256 hash, User Present (`0x01`) + User Verified (`0x04`) flags, monotonic `signCount` anti-cloning checks, and Web Crypto signature verification (including ASN.1 DER → IEEE P1363 conversion for ECDSA P-256).
- **Fallback Security**: Optional SHA-384 local passphrase, 30-second TOTP 2FA, 8 single-use SHA-384-hashed recovery codes, and startup login lock (`requireLoginOnStart`).

### 4. Zero-Knowledge Cloud Relay, Calls & Compliance
- **Cloud Relay (`src/lib/relaySync.ts`)**: Per-member ECDH P-384 wrapped room seeds and client-side `BSTX-....<secret>` invite redemption so Firestore stores only ciphertext packets.
- **WebRTC Encrypted Calls (`src/components/EncryptedCallBar.tsx`)**: Live camera/audio calls, STUN/TURN configuration (`src/lib/webrtcConfig.ts`), SAS verification codes, 15-second key rotation, and `MediaRecorder` in-memory voice notes.
- **Play Store & Legal Compliance**: Static Privacy Policy (`public/privacy-policy.html`), Terms of Service (`public/terms.html`), Account & Cloud Data Deletion (`public/delete-account.html`), Digital Asset Links (`public/.well-known/assetlinks.json`), and in-app Cloud Account Deletion.

---

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env
npm run dev
```

The development server runs on `http://localhost:3000`.

### Available NPM Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server on port `3000` |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run audit:rules` | Audit `firestore.rules` with `@firebase/eslint-plugin-security-rules` |
| `npm run build` | Build production SPA + PWA Service Worker into `dist/` |
| `npm run package:playstore` | Lint, audit rules, build `dist/`, verify 11 PWA/Play artifacts, and zip `release/` |
| `npm run prepare:playstore -- --domain app.yourdomain.com --sha256 AA:BB:...` | Stamp production domain and Play App Signing SHA-256 into `twa-manifest.json` and `assetlinks.json` |
| `npm run deploy:firebase` | Build and deploy hosting, Firestore rules, and TTL indexes |

---

## Android `.apk` & Google Play `.aab` Compilation

The `android/` directory contains a self-contained Android project (`com.bastonyx.messenger`, `minSdk 23`, `targetSdk 35`, `compileSdk 35`) that embeds the entire compiled web app bundle inside `android/app/src/main/assets/` and serves it via `androidx.webkit.WebViewAssetLoader` on `https://appassets.androidplatform.net/` so Web Crypto operates natively even offline.

### Pre-Built Downloads
- **Installable APK:** `public/downloads/Bastonyx-Messenger-v2.0.0.apk` (also mirrored in `release/`)
- **Google Play Bundle:** `public/downloads/Bastonyx-Messenger-v2.0.0.aab` (also mirrored in `release/`)

### Compile Locally (JDK 17 + Android SDK 35 + Gradle 8.10+)
```bash
npm run build
cd android
export BASTONYX_KEYSTORE_PATH="$(pwd)/bastonyx-upload.jks"
export BASTONYX_KEYSTORE_PASS="your-keystore-password"
export BASTONYX_KEY_ALIAS="bastonyx-upload"
export BASTONYX_KEY_PASS="your-key-password"
gradle assembleRelease bundleRelease
```

### Automated Cloud Build (GitHub Actions)
Push to GitHub and run **Actions → Build Signed Android APK & AAB** (`.github/workflows/build-android.yml`) to compile and download signed `.apk` and `.aab` artifacts on `ubuntu-latest`.

---

## Publishing Cost Summary (AUD)

| Item | Estimated Cost (AUD) | Notes |
| :--- | :--- | :--- |
| Google Play Console Registration | ~$38 AUD (one-time) | $25 USD developer registration fee |
| GitHub Actions CI Builds | $0 AUD | Free tier covers standard Android CI builds |
| Firebase Spark Plan (Hosting + Firestore) | $0 AUD | Free tier; pay-as-you-go Blaze only if quotas exceeded |

---

## Pushing to GitHub

```bash
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```
