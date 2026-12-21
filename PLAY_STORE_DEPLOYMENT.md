# Bastonyx Messenger — Google Play Store & Production Deployment Guide

This checklist walks through turning the production-ready Bastonyx Messenger PWA into a verified, signed **Android App Bundle (`.aab`)** for Google Play Store publication.

---

## 1. Host on a Custom Production HTTPS Domain
1. Deploy the built `dist/` bundle (`npm run build`) to your production HTTPS host (e.g., Firebase Hosting, Cloudflare Pages, or Cloud Run) at `https://app.yourdomain.com`.
2. Verify the following public static URLs return HTTP `200` without authentication:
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
Set these environment variables in your production hosting build environment (see `.env.example`):
```bash
VITE_TURN_URLS=turns:turn.yourdomain.com:5349?transport=tcp,turn:turn.yourdomain.com:3478?transport=udp
VITE_TURN_USERNAME=<turn-username>
VITE_TURN_CREDENTIAL=<turn-credential>
```

## 4. Package as Signed Android App Bundle (`.aab`) via Bubblewrap (TWA)
```bash
# 1. Install Google's official TWA CLI
npm install -g @bubblewrap/cli

# 2. Copy twa-manifest.template.json -> twa-manifest.json and replace "app.bastonyx.example" with your domain
cp twa-manifest.template.json twa-manifest.json

# 3. Initialize & build the signed Android App Bundle (.aab)
bubblewrap update
bubblewrap build
```
Bubblewrap outputs `app-release-bundle.aab` plus your upload keystore (`android.keystore`).

## 5. Verify Digital Asset Links (Remove Chrome Address Bar)
1. Upload `app-release-bundle.aab` to **Google Play Console -> Testing -> Closed testing** (Personal accounts require 14 days with >= 12 opted-in testers before production promotion).
2. In Play Console -> **Setup -> App signing**, copy the **App signing key certificate SHA-256 fingerprint**.
3. Paste that SHA-256 fingerprint into `public/.well-known/assetlinks.json` (replacing `REPLACE_WITH_PLAY_APP_SIGNING_SHA256_CERT_FINGERPRINT`) and redeploy your web app.
4. Confirm verification with Google's Statement List Tester:
   `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://app.yourdomain.com&relation=delegate_permission/common.handle_all_urls`

## 6. Google Play Console Data Safety & Policy Form Reference
- **Privacy Policy URL**: `https://app.yourdomain.com/privacy-policy.html`
- **Account Deletion URL**: `https://app.yourdomain.com/delete-account.html`
- **Data Encrypted in Transit**: Yes (HTTPS + WebRTC DTLS-SRTP + client-side AES-256-GCM / ECDH P-384)
- **Users Can Request Data Deletion**: Yes (in-app Privacy Shield -> Account & Data -> Delete Cloud Account & Data)
- **Data Shared with Third Parties for Ads/Tracking**: No
- **Permissions Declared**: `RECORD_AUDIO` (voice notes & calls), `CAMERA` (optional video calls)

## 7. Estimated Production Costs (AUD)
| Item | Estimated Cost (AUD) | Notes |
| :--- | :--- | :--- |
| Google Play Console Developer Account | ~A$38–$40 (one-time) | US$25 Google registration fee |
| Custom Domain (`.com` / `.com.au`) | ~A$18–$25 / year | Required for TWA Asset Links & OAuth |
| Web Hosting & Firebase (Spark/Free tier) | A$0 / month | Free daily quotas; Blaze pay-as-you-go ~A$15–$45/mo at scale |
| Managed TURN Relay (or small `coturn` VPS) | ~A$10–$45 / month | Ensures 4G/5G symmetric NAT video/voice reliability |
