# Bastonyx Messenger — Web Hosting & Google Play Deployment Guide

Bastonyx Messenger separates its **Web PWA Build** (`npm run build:web` → `dist/`) from its **Android WebView App Build** (`npm run build:app` → `dist-android/` → `android/app/src/main/assets/`).

---

## 1. Deploy the Web Build (PWA)
1. Build and verify the isolated web bundle:
   ```bash
   npm run build:web
   ```
2. Deploy `dist/`, Firestore rules, and indexes to Firebase Hosting (`bastonyx-messenger`):
   ```bash
   npm run deploy:web
   ```
3. Confirm the public legal URLs return HTTP `200` without authentication:
   - `https://app.yourdomain.com/manifest.webmanifest`
   - `https://app.yourdomain.com/privacy-policy.html`
   - `https://app.yourdomain.com/delete-account.html`
   - `https://app.yourdomain.com/terms.html`
   - `https://app.yourdomain.com/.well-known/assetlinks.json`

## 2. Configure Firebase & Cloud Firestore Production Settings
1. **Firebase Authorized Domains**: In Firebase Console -> **Authentication -> Settings -> Authorized domains**, add `app.yourdomain.com`.
2. **Firestore Server-Side TTL Policies** (automatic server-side deletion of burned packets & call signals):
   - In Google Cloud Console -> **Firestore -> Time-to-live (TTL)** on database `ai-studio-bastonyxmessenge-79104c8d-e3ed-4f5c-bdb9-77406430de74`, create two TTL policies:
     - Collection group `packets` -> TTL field: `expireAt`
     - Collection group `callSignals` -> TTL field: `expireAt`
3. **Google Cloud OAuth Consent Screen**:
   - In Google Cloud Console (`bastonyx-messenger`) -> **Google Auth Platform -> Branding & Audience**:
     - Set **App Homepage**: `https://app.yourdomain.com`
     - Set **Privacy Policy URL**: `https://app.yourdomain.com/privacy-policy.html`
     - Set **Terms of Service URL**: `https://app.yourdomain.com/terms.html`
     - Add `yourdomain.com` to **Authorized domains**.
     - Publish the OAuth consent screen from **Testing** to **In Production** (confirming `https://www.googleapis.com/auth/drive.file` least-privilege scope).

## 3. Configure WebRTC TURN Server (Recommended for 4G/5G Mobile Calls)
Set these environment variables in your production build environment (see `.env.example`):
```bash
VITE_TURN_URLS=turns:turn.yourdomain.com:5349?transport=tcp,turn:turn.yourdomain.com:3478?transport=udp
VITE_TURN_USERNAME=<turn-username>
VITE_TURN_CREDENTIAL=<turn-credential>
```

## 4. Build the Separate Android WebView App (`.aab` & `.apk`)
1. Sync fresh Android assets (disables PWA service workers inside the WebView container and wipes predated files):
   ```bash
   npm run build:app
   ```
2. Compile signed release artifacts locally with Gradle (JDK 17 + Android SDK 35) or automatically via GitHub Actions (**Build Android App (APK & AAB)**):
   ```bash
   cd android
   export BASTONYX_KEYSTORE_PATH="$(pwd)/bastonyx-upload.jks"
   export BASTONYX_KEYSTORE_PASS="your-keystore-password"
   export BASTONYX_KEY_ALIAS="bastonyx-upload"
   export BASTONYX_KEY_PASS="your-key-password"
   gradle assembleRelease bundleRelease
   ```
3. Upload `android/app/build/outputs/bundle/release/app-release.aab` to **Google Play Console -> Testing -> Closed testing** (personal Play accounts require 14 days with >= 12 opted-in testers before production promotion).
4. Optional: After publishing a signed `.apk` on GitHub Releases, set `VITE_ANDROID_APK_URL` and `VITE_ANDROID_APK_SHA256` in your web deployment environment variables so the website's Download section links straight to the verified release.

## 5. Google Play Console Data Safety & Policy Form Reference
- **Privacy Policy URL**: `https://app.yourdomain.com/privacy-policy.html`
- **Account Deletion URL**: `https://app.yourdomain.com/delete-account.html`
- **Data Encrypted in Transit**: Yes (HTTPS + WebRTC DTLS-SRTP + client-side AES-256-GCM / ECDH P-384)
- **Users Can Request Data Deletion**: Yes (in-app Account & Security -> Delete Cloud Account & Data)
- **Data Shared with Third Parties for Ads/Tracking**: No
- **Permissions Declared**: `RECORD_AUDIO` (voice notes & calls), `CAMERA` (optional video calls), `USE_BIOMETRIC` (hardware unlock)

## 6. Estimated Production Costs (AUD)
| Item | Estimated Cost (AUD) | Notes |
| :--- | :--- | :--- |
| Google Play Console Developer Account | ~A$38–$40 (one-time) | US$25 Google registration fee |
| Custom Domain (`.com` / `.com.au`) | ~A$18–$25 / year | Production HTTPS domain & OAuth branding |
| Web Hosting & Firebase (Spark/Free tier) | A$0 / month | Free daily quotas; Blaze pay-as-you-go ~A$15–$45/mo at scale |
| Managed TURN Relay (or small `coturn` VPS) | ~A$10–$45 / month | Ensures 4G/5G symmetric NAT video/voice reliability |
