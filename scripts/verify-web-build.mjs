#!/usr/bin/env node
/**
 * Verifies the isolated Web (PWA) production build in dist/.
 * Ensures required PWA/legal files exist and no Android binaries or build kits
 * are leaked into the public web output.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const REQUIRED_FILES = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'apple-touch-icon.png',
  'privacy-policy.html',
  'delete-account.html',
  'terms.html',
  '.well-known/assetlinks.json',
];

const missing = REQUIRED_FILES.filter((rel) => !fs.existsSync(path.join(DIST, rel)));
if (missing.length > 0) {
  console.error(`Web build verification failed — missing files in dist/: ${missing.join(', ')}`);
  process.exit(1);
}

const forbiddenMatches = [];
function scanForbidden(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanForbidden(fullPath);
    } else if (/\.(apk|aab|jks|keystore)$/i.test(entry.name) || /build-kit/i.test(entry.name)) {
      forbiddenMatches.push(path.relative(DIST, fullPath));
    }
  }
}
scanForbidden(DIST);

if (forbiddenMatches.length > 0) {
  console.error(
    `Web build verification failed — Android/signing artifacts must stay out of dist/: ${forbiddenMatches.join(', ')}`
  );
  process.exit(1);
}

console.log(`Web build verified cleanly (${REQUIRED_FILES.length} required PWA/legal assets present, 0 leaked binaries).`);
