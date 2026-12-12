#!/usr/bin/env node
/**
 * Bastonyx Messenger — Production Build, Verification & Play Store Release Packager
 *
 * Runs TypeScript lint, Firestore security rules audit, Vite production build,
 * validates every required TWA/PWA/Play Store artifact in dist/, and packages
 * a versioned zip archive in release/.
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const RELEASE_DIR = path.join(ROOT, 'release');

function run(cmd) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd: ROOT, stdio: 'inherit' });
}

function addDirToZip(zipFolder, diskDir) {
  const entries = fs.readdirSync(diskDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'downloads' || entry.name === 'build' || entry.name === '.gradle') continue;
    const fullPath = path.join(diskDir, entry.name);
    if (entry.isDirectory()) {
      addDirToZip(zipFolder.folder(entry.name), fullPath);
    } else if (entry.isFile()) {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

async function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

  // 1. Run quality & security gates
  run('npm run lint');
  run('npm run audit:rules');
  run('npm run build');

  // 2. Verify mandatory Play Store / TWA / PWA artifacts in dist/
  const requiredDistFiles = [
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

  const missing = requiredDistFiles.filter((rel) => !fs.existsSync(path.join(DIST, rel)));
  if (missing.length > 0) {
    console.error('Missing mandatory dist/ files:', missing.join(', '));
    process.exit(1);
  }

  // 3. Validate Web App Manifest fields required by Bubblewrap / TWA
  const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8'));
  const manifestErrors = [];
  if (!manifest.id) manifestErrors.push('manifest.id missing');
  if (!manifest.name) manifestErrors.push('manifest.name missing');
  if (!manifest.short_name || manifest.short_name.length > 12) {
    manifestErrors.push('manifest.short_name missing or > 12 chars');
  }
  if (manifest.display !== 'standalone') manifestErrors.push('manifest.display must be "standalone"');
  if (!Array.isArray(manifest.icons) || !manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')) {
    manifestErrors.push('512x512 maskable icon missing');
  }
  if (manifestErrors.length > 0) {
    console.error('Manifest validation failed:', manifestErrors.join('; '));
    process.exit(1);
  }

  // 4. Inspect Digital Asset Links & TWA manifest readiness warnings
  const assetLinks = JSON.parse(
    fs.readFileSync(path.join(DIST, '.well-known', 'assetlinks.json'), 'utf8')
  );
  const shaList = assetLinks?.[0]?.target?.sha256_cert_fingerprints ?? [];
  const hasRealSha = shaList.length > 0 && !String(shaList[0]).includes('REPLACE_WITH');
  const hasRealTwaManifest = fs.existsSync(path.join(ROOT, 'twa-manifest.json'));

  // 5. Build versioned release package zip
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  const zip = new JSZip();

  addDirToZip(zip.folder('dist'), DIST);
  if (fs.existsSync(path.join(ROOT, 'android'))) {
    addDirToZip(zip.folder('android'), path.join(ROOT, 'android'));
  }
  const ghWorkflow = path.join(ROOT, '.github', 'workflows', 'build-android.yml');
  if (fs.existsSync(ghWorkflow)) {
    zip.folder('.github').folder('workflows').file('build-android.yml', fs.readFileSync(ghWorkflow));
  }
  addDirToZip(zip.folder('play-store-assets'), path.join(ROOT, 'play-store-assets'));
  zip.folder('play-store-assets').file(
    'play-icon-512x512.png',
    fs.readFileSync(path.join(ROOT, 'public', 'pwa-512x512.png'))
  );
  zip.folder('play-store-assets').file(
    'play-maskable-icon-512x512.png',
    fs.readFileSync(path.join(ROOT, 'public', 'pwa-maskable-512x512.png'))
  );

  const rootFiles = [
    'firebase.json',
    '.firebaserc',
    'firestore.rules',
    'firestore.indexes.json',
    'firebase-blueprint.json',
    'twa-manifest.template.json',
    '.env.example',
    'PLAY_STORE_DEPLOYMENT.md',
  ];
  if (hasRealTwaManifest) rootFiles.push('twa-manifest.json');

  for (const file of rootFiles) {
    const full = path.join(ROOT, file);
    if (fs.existsSync(full)) {
      zip.file(file, fs.readFileSync(full));
    }
  }

  const outName = `${pkg.name}-v${pkg.version}-play-package.zip`;
  const outPath = path.join(RELEASE_DIR, outName);
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  fs.writeFileSync(outPath, buffer);

  // Also publish downloadable Android Build Kit into public/downloads and dist/downloads
  const kitName = `bastonyx-android-build-kit-v${pkg.version}.zip`;
  const publicDownloads = path.join(ROOT, 'public', 'downloads');
  const distDownloads = path.join(DIST, 'downloads');
  fs.mkdirSync(publicDownloads, { recursive: true });
  fs.mkdirSync(distDownloads, { recursive: true });
  fs.writeFileSync(path.join(publicDownloads, kitName), buffer);
  fs.writeFileSync(path.join(distDownloads, kitName), buffer);

  const sizeKb = (buffer.byteLength / 1024).toFixed(1);
  console.log('\n========================================');
  console.log(`PACKAGED: release/${outName} (${sizeKb} KB)`);
  console.log(`WEB DOWNLOAD KIT: public/downloads/${kitName}`);
  console.log(`DIST FILES VERIFIED: ${requiredDistFiles.length}/${requiredDistFiles.length}`);
  console.log(`ASSET LINKS SHA-256 STAMPED: ${hasRealSha ? 'YES' : 'PENDING (replace after Play App Signing)'}`);
  console.log(`TWA MANIFEST CONFIGURED: ${hasRealTwaManifest ? 'YES' : 'PENDING (run npm run prepare:playstore -- --domain ...)'}`);
  console.log('========================================');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
