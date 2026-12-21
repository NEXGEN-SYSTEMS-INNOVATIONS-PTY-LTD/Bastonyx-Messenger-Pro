import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const isAndroidApp =
    mode === 'android' || process.env.VITE_BUILD_TARGET === 'android';
  const outDir = isAndroidApp ? 'dist-android' : 'dist';

  return {
    define: {
      'import.meta.env.VITE_BUILD_TARGET': JSON.stringify(
        isAndroidApp ? 'android' : 'web'
      ),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Enable PWA Service Worker & Web App Manifest only for the Web build.
      // Android WebView bundles load static files directly via WebViewAssetLoader
      // so a service worker would only risk serving stale cached chunks across APK updates.
      ...(!isAndroidApp
        ? [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: [
                'favicon.ico',
                'apple-touch-icon.png',
                'icon.svg',
                'privacy-policy.html',
                'delete-account.html',
                'terms.html',
              ],
              manifest: {
                id: '/',
                name: 'Bastonyx Messenger',
                short_name: 'Bastonyx',
                description:
                  'Zero-knowledge, end-to-end encrypted messenger with voice notes, WebRTC calls, and encrypted .bstx backups.',
                theme_color: '#070b14',
                background_color: '#070b14',
                display: 'standalone',
                orientation: 'any',
                start_url: '/',
                scope: '/',
                categories: ['communication', 'security', 'utilities'],
                prefer_related_applications: false,
                shortcuts: [
                  {
                    name: 'Encrypted Chats',
                    short_name: 'Chats',
                    url: '/?view=transcripts',
                    icons: [
                      {
                        src: '/pwa-192x192.png',
                        sizes: '192x192',
                        type: 'image/png',
                      },
                    ],
                  },
                  {
                    name: 'Contacts & Invites',
                    short_name: 'Contacts',
                    url: '/?view=contacts',
                    icons: [
                      {
                        src: '/pwa-192x192.png',
                        sizes: '192x192',
                        type: 'image/png',
                      },
                    ],
                  },
                  {
                    name: 'Encrypted Backups',
                    short_name: 'Backups',
                    url: '/?view=backup',
                    icons: [
                      {
                        src: '/pwa-192x192.png',
                        sizes: '192x192',
                        type: 'image/png',
                      },
                    ],
                  },
                ],
                icons: [
                  {
                    src: '/pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
                navigateFallbackDenylist: [
                  /^\/\.well-known\//,
                  /^\/privacy-policy\.html$/,
                  /^\/delete-account\.html$/,
                  /^\/terms\.html$/,
                ],
                runtimeCaching: [
                  {
                    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'google-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'gstatic-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                ],
              },
              devOptions: {
                // Avoid @vite-plugin-pwa calling import.meta.hot.send() when Vite HMR is disabled/unavailable.
                // Production web builds still emit the full service worker, Workbox cache, and web manifest.
                enabled: false,
                type: 'module',
              },
            }),
          ]
        : []),
      // Copies src/assets into the active build outDir so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const resolvedOutDir = path.resolve(__dirname, outDir);
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(resolvedOutDir, 'src/assets');
          if (fs.existsSync(resolvedOutDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
            'react-vendor': ['react', 'react-dom'],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
