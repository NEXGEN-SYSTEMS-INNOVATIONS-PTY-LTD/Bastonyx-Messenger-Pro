# Bastonyx Messenger — Android App (`.apk` & `.aab`) Build Guide

This directory contains a self-contained **Android WebView** Gradle project (`com.bastonyx.messenger`, `minSdk 23`, `targetSdk 35`, `compileSdk 35`). It serves the isolated Android web bundle (`android/app/src/main/assets/`) locally through `androidx.webkit.WebViewAssetLoader` over `https://appassets.androidplatform.net/index.html` so Web Crypto (`ECDH P-384`, `AES-256-GCM`, `PBKDF2-SHA256`) works natively even offline—independent from the hosted Web PWA build (`dist/`).

## Prerequisites (Local Machine or CI)
- **Node.js 22+** (to build and sync the isolated Android assets bundle)
- **JDK 17** (Eclipse Temurin / OpenJDK 17)
- **Android SDK** (API 35) & **Gradle 8.10.2+** (or Android Studio Ladybug+)

## 1. Sync Fresh Android WebView Assets
Run from the repository root before compiling Gradle:
```bash
npm ci
npm run build:app
```
This compiles Vite in `android` mode into `dist-android/` (with PWA service workers disabled so APK updates never serve stale cached chunks), wipes predated files inside `android/app/src/main/assets/`, and copies the fresh bundle into place.

## 2. Create an Upload Keystore (First Time Only)
```bash
keytool -genkey -v -keystore bastonyx-upload.jks \
  -alias bastonyx-upload -keyalg RSA -keysize 2048 -validity 10000
```

## 3. Build Signed `.apk` (Direct Install) and `.aab` (Google Play)
```bash
cd android
export BASTONYX_KEYSTORE_PATH="$(pwd)/bastonyx-upload.jks"
export BASTONYX_KEYSTORE_PASS="your-keystore-password"
export BASTONYX_KEY_ALIAS="bastonyx-upload"
export BASTONYX_KEY_PASS="your-key-password"

gradle assembleRelease bundleRelease
```

> **Signing safety:** `release` builds no longer silently fall back to a debug key. If no upload keystore is provided, Gradle produces unsigned release binaries unless you explicitly opt in with `BASTONYX_ALLOW_DEBUG_SIGNING=true` for local sideload testing.

Compiled outputs:
- **Installable APK:** `android/app/build/outputs/apk/release/app-release.apk`
- **Google Play Bundle (AAB):** `android/app/build/outputs/bundle/release/app-release.aab`

## 4. Automated Cloud Build via GitHub Actions
Push this repository to GitHub and run **Actions → Build Android App (APK & AAB)** (`.github/workflows/build-android.yml`) or push a `v*` tag (e.g. `v2.0.1`). The workflow automatically runs `npm run build:app`, compiles `.apk` and `.aab`, generates `SHA256SUMS.txt`, and (on `v*` tags) publishes the new GitHub Release while deleting predated older releases.

## 5. Publishing Cost Estimate (AUD)
- **Google Play Console Developer Account (one-time):** ~A$38–$40 (US$25)
- **GitHub Actions CI (public repo / standard free tier):** A$0
- **Firebase Hosting + Firestore Spark Free Tier:** A$0
