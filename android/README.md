# Bastonyx Messenger — Android `.apk` & `.aab` Build Guide

This directory contains a complete Android Trusted Web Activity (TWA) Gradle project configured for **Bastonyx Messenger v2.0.0** (`com.bastonyx.messenger`, `minSdk 23`, `targetSdk 35`, `compileSdk 35`) with the dark obsidian (`#070B14`) and bright electric blue (`#38BDF8`) splash & theme styling.

## Prerequisites (Local Machine or CI)
- **JDK 17** (Eclipse Temurin / OpenJDK 17)
- **Android SDK** (API 35) & **Gradle 8.10+** (or Android Studio Ladybug+)

## 1. Create an Upload Keystore (First Time Only)
```bash
keytool -genkey -v -keystore bastonyx-upload.jks \
  -alias bastonyx-upload -keyalg RSA -keysize 2048 -validity 10000
```

Extract the SHA-256 certificate fingerprint and stamp it into `public/.well-known/assetlinks.json`:
```bash
keytool -list -v -keystore bastonyx-upload.jks -alias bastonyx-upload
```

## 2. Build Both `.apk` (Direct Install) and `.aab` (Google Play)
```bash
cd android
export BASTONYX_HOST="app.yourdomain.com"
export BASTONYX_KEYSTORE_PATH="$(pwd)/bastonyx-upload.jks"
export BASTONYX_KEYSTORE_PASS="your-keystore-password"
export BASTONYX_KEY_ALIAS="bastonyx-upload"
export BASTONYX_KEY_PASS="your-key-password"

gradle assembleRelease bundleRelease
```

Compiled outputs:
- **Installable APK:** `android/app/build/outputs/apk/release/app-release.apk`
- **Google Play Bundle (AAB):** `android/app/build/outputs/bundle/release/app-release.aab`

## 3. One-Click Cloud Build via GitHub Actions (No Local Android SDK Needed)
Push this repository to GitHub and trigger **Actions → Build Signed Android APK & AAB** (`.github/workflows/build-android.yml`). GitHub Actions downloads JDK 17 + Android SDK automatically and outputs both `.apk` and `.aab` files for direct download.

## 4. Publishing Cost Estimate (AUD)
- **Google Play Console Developer Account (one-time):** ~$38 AUD ($25 USD)
- **GitHub Actions CI (public repo / standard free tier):** $0 AUD
- **Firebase Hosting + Firestore Spark Free Tier:** $0 AUD
