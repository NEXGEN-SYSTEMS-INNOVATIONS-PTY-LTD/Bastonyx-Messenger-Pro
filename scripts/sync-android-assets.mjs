#!/usr/bin/env node
/**
 * Syncs the isolated Android app bundle (dist-android/) into
 * android/app/src/main/assets/, wiping all predated files first so no older
 * JS/CSS chunks or service workers remain inside the Android APK/AAB.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SOURCE_DIR = path.join(ROOT, 'dist-android');
const ANDROID_ASSETS_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'assets');

if (!fs.existsSync(path.join(SOURCE_DIR, 'index.html'))) {
  console.error('Android app bundle not found in dist-android/. Run "vite build --mode android" first.');
  process.exit(1);
}

// Wipe predated Android web assets completely before copying the fresh bundle
fs.rmSync(ANDROID_ASSETS_DIR, { recursive: true, force: true });
fs.mkdirSync(ANDROID_ASSETS_DIR, { recursive: true });

// Exclude web-only hosting files that are not needed inside the APK WebView container
const SKIP_TOP_LEVEL = new Set(['.well-known', 'sw.js', 'registerSW.js', 'manifest.webmanifest']);

for (const entry of fs.readdirSync(SOURCE_DIR, { withFileTypes: true })) {
  if (SKIP_TOP_LEVEL.has(entry.name) || /^workbox-.*\.js$/i.test(entry.name)) {
    continue;
  }
  const srcPath = path.join(SOURCE_DIR, entry.name);
  const destPath = path.join(ANDROID_ASSETS_DIR, entry.name);
  fs.cpSync(srcPath, destPath, { recursive: true, force: true });
}

console.log(`Synced fresh Android app assets -> ${path.relative(ROOT, ANDROID_ASSETS_DIR)}`);
