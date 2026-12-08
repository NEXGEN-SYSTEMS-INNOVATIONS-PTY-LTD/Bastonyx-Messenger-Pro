# Bastonyx Messenger v2.0

Unified modular **React 19 + TypeScript + Tailwind v4 + Vite 8** build combining the Google AI Studio workspace architecture with our autonomous CNSA-aligned security stack.

## What's Merged in v2.0
- **CNSA-Aligned Cryptography (`src/lib/e2ee.ts`)**: Upgraded to **ECDH P-384**, **ECDSA P-384 + SHA-384** packet signing, **HKDF-SHA384** with per-message 128-bit salts, and **AES-256-GCM** (128-bit tag).
- **Encrypted `.bstx` Backups & Google Drive Sync (`src/lib/backupCrypto.ts`, `BackupView.tsx`)**: 600,000-iteration PBKDF2 + AES-256-GCM archives with two-way Google Drive sync.
- **Autonomous Privacy Shield (`src/lib/autonomousShield.ts`)**: Background IP masking (90s blinded relay rotation), interval IEEE-802 virtual MAC randomisation (5m), mandatory **1m–1h disappearing burn timers**, and tab-switch privacy blur.
- **Isolated E2EE Voice & Video Calls (`src/components/EncryptedCallBar.tsx`)**: Live waveform visualizer, SAS verification codes, 15s automatic ephemeral key rotation, and privacy curtain—alongside `MediaRecorder` voice notes and 1-on-1/group/channel chats.
- **First-Launch Onboarding & Auth (`src/components/OnboardingFlow.tsx`)**: Startup splash screen, welcome screen, global email or international phone signup (with country codes), strict passphrase policy (strictly 1 uppercase, 1+ lowercase, 1+ number, 1+ special char), automatic 6-digit verification code, optional 2FA, and 5-step interactive app tour.
- **Customisable Themes, Fonts & Embedded Help (`ThemesView.tsx`, `HelpAboutModal.tsx`)**: Full surface/accent colour customiser, 5 switchable fonts + text sizing, and embedded Shield/2FA/FAQ/About modal.

## Run Locally or Import into Google AI Studio
```bash
npm install
npm run dev
```
