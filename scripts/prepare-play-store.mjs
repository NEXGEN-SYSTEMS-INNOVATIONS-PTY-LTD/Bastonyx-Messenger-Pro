#!/usr/bin/env node
/**
 * Bastonyx Messenger — Automated Play Store TWA & Asset Links Preparation Script
 *
 * Usage:
 *   npm run prepare:playstore -- --domain app.yourdomain.com --sha256 AA:BB:CC:...
 *   PLAY_DOMAIN=app.yourdomain.com PLAY_SHA256=AA:BB:CC:... npm run prepare:playstore
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--domain' && argv[i + 1]) {
      args.domain = argv[++i];
    } else if (token === '--sha256' && argv[i + 1]) {
      args.sha256 = argv[++i];
    } else if (token === '--package' && argv[i + 1]) {
      args.packageId = argv[++i];
    }
  }
  return args;
}

const cli = parseArgs(process.argv.slice(2));
const rawDomain = (cli.domain || process.env.PLAY_DOMAIN || '').trim();
const rawSha256 = (cli.sha256 || process.env.PLAY_SHA256 || '').trim().toUpperCase();
const packageId = (cli.packageId || process.env.PLAY_PACKAGE_ID || 'com.bastonyx.messenger').trim();

const DOMAIN_REGEX = /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/i;
const SHA256_REGEX = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const PACKAGE_REGEX = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

if (!rawDomain) {
  console.log('Usage: npm run prepare:playstore -- --domain app.yourdomain.com [--sha256 XX:XX:...] [--package com.bastonyx.messenger]');
  process.exit(1);
}

const cleanDomain = rawDomain.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
if (!DOMAIN_REGEX.test(cleanDomain) || cleanDomain.toLowerCase() === 'localhost') {
  console.error(`Error: Invalid production HTTPS domain "${rawDomain}". Provide a public FQDN such as app.yourdomain.com.`);
  process.exit(1);
}

if (!PACKAGE_REGEX.test(packageId)) {
  console.error(`Error: Invalid Android package ID "${packageId}".`);
  process.exit(1);
}

if (rawSha256 && !SHA256_REGEX.test(rawSha256)) {
  console.error('Error: Invalid SHA-256 fingerprint format. Expected 32 colon-separated hex bytes (e.g. AA:BB:...:FF).');
  process.exit(1);
}

// 1. Generate twa-manifest.json from twa-manifest.template.json
const templatePath = path.join(ROOT, 'twa-manifest.template.json');
const outputTwaPath = path.join(ROOT, 'twa-manifest.json');
const templateJson = JSON.parse(fs.readFileSync(templatePath, 'utf8'));

templateJson.packageId = packageId;
templateJson.host = cleanDomain;
templateJson.iconUrl = `https://${cleanDomain}/pwa-512x512.png`;
templateJson.maskableIconUrl = `https://${cleanDomain}/pwa-maskable-512x512.png`;
templateJson.webManifestUrl = `https://${cleanDomain}/manifest.webmanifest`;
if (Array.isArray(templateJson.shortcuts)) {
  templateJson.shortcuts = templateJson.shortcuts.map((sc) => ({
    ...sc,
    chosenIconUrl: `https://${cleanDomain}/pwa-192x192.png`,
  }));
}

fs.writeFileSync(outputTwaPath, `${JSON.stringify(templateJson, null, 2)}\n`, 'utf8');
console.log(`Updated ${path.relative(ROOT, outputTwaPath)} for https://${cleanDomain} (${packageId})`);

// 2. Update public/.well-known/assetlinks.json if SHA-256 fingerprint provided
const assetLinksPath = path.join(ROOT, 'public', '.well-known', 'assetlinks.json');
const assetLinks = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'));
if (Array.isArray(assetLinks) && assetLinks[0]?.target) {
  assetLinks[0].target.package_name = packageId;
  if (rawSha256) {
    assetLinks[0].target.sha256_cert_fingerprints = [rawSha256];
    console.log(`Stamped Play App Signing SHA-256 into ${path.relative(ROOT, assetLinksPath)}`);
  } else {
    console.log(
      `Notice: --sha256 not provided yet. Keep placeholder in ${path.relative(ROOT, assetLinksPath)} until Google Play Console generates your App Signing SHA-256.`
    );
  }
  fs.writeFileSync(assetLinksPath, `${JSON.stringify(assetLinks, null, 2)}\n`, 'utf8');
}

console.log('\nNext deployment steps:');
console.log(`  1. Deploy hosting + rules + TTL indexes: npm run deploy:firebase`);
console.log(`  2. Build signed Android App Bundle (.aab): npx @bubblewrap/cli update && npx @bubblewrap/cli build`);
console.log(`  3. Verify URLs in Play Console & OAuth Branding:`);
console.log(`     - Privacy Policy:   https://${cleanDomain}/privacy-policy.html`);
console.log(`     - Account Deletion: https://${cleanDomain}/delete-account.html`);
console.log(`     - Terms of Service: https://${cleanDomain}/terms.html`);
console.log(`     - Asset Links:      https://${cleanDomain}/.well-known/assetlinks.json`);
