import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [
          'icon.svg',
          'icon-maskable.svg',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'pwa-96x96.png',
          'offline.html',
        ],
        manifest: {
          id: '/',
          name: 'teenConn — Express yourself. Find your people.',
          short_name: 'teenConn',
          description:
            'teenConn is a modern social community featuring Daily Drops with music, Face-Off A vs B polls, Reels, Mood of the Day, Live Rooms, Ask Vox AI, and real-time chat.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
          orientation: 'portrait-primary',
          theme_color: '#090d07',
          background_color: '#090d07',
          lang: 'en',
          dir: 'ltr',
          categories: ['social', 'entertainment', 'lifestyle'],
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
              src: '/pwa-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Create Daily Drop',
              short_name: 'Daily Drop',
              description: 'Jump directly into creating a post, Daily Drop, or reel',
              url: '/?action=create',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
            {
              name: 'Messages',
              short_name: 'Messages',
              description: 'Open your teenConn inbox and active chats',
              url: '/?action=messages',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
            {
              name: 'Ask Vox AI',
              short_name: 'Ask Vox',
              description: 'Get fast answers with web sources and images',
              url: '/?action=askvox',
              icons: [{src: '/pwa-96x96.png', sizes: '96x96', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: false,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/ws/],
          runtimeCaching: [
            // Never cache authentication, private messages, admin, or mutation API calls
            {
              urlPattern: /^\/api\/(auth|conversations|notifications|admin|memories|ai-threads|ask-vox)/i,
              handler: 'NetworkOnly',
            },
            // Only cache safe public Daily Drop theme metadata with NetworkFirst fallback
            {
              urlPattern: ({url, request}) =>
                request.method === 'GET' && url.pathname === '/api/daily-drop',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'tc-daily-drop-meta',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 12,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // Cache Google Fonts stylesheets
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tc-google-fonts-css',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // Cache Google Fonts files
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'tc-google-fonts-files',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // Cache previously loaded same-origin static images & uploaded media
            {
              urlPattern: ({sameOrigin, request}) =>
                sameOrigin && request.destination === 'image',
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'tc-images-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: 'index.html',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
