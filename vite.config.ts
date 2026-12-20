import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import { transform as lightningCssTransform } from 'lightningcss';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  let pkgVersion = '1.7.20';
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf-8')
    ) as { version?: string };
    if (pkg.version) {
      pkgVersion = pkg.version;
    }
  } catch {
    // fallback to default version
  }

  const githubRepo = (
    process.env.VITE_GITHUB_REPO ||
    process.env.GITHUB_REPOSITORY ||
    ''
  ).trim();

  return {
    define: {
      __APP_VERSION__: JSON.stringify(`v${pkgVersion.replace(/^v/, '')}`),
      __GITHUB_REPO__: JSON.stringify(githubRepo),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'الإدريسي سكان | Al-Idrisi Scan',
          short_name: 'إدريسي سكان',
          description:
            'ماسح ضوئي ذكي للمستندات والبطاقات الشخصية مع إزالة الظلال وتنسيق A4 بحجم طبيعي وتصدير PDF و Word',
          theme_color: '#0f766e',
          background_color: '#f8fafc',
          display: 'standalone',
          start_url: '/',
          scope: '/',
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
          globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,jpg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          runtimeCaching: [
            {
              urlPattern: /^\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^\/__\/.*/i,
              handler: 'NetworkOnly',
            },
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
          enabled: false,
          type: 'module',
        },
      }),
      // Ensures Tailwind v4 oklch() colors and oklab gradient interpolation work
      // cleanly on Electron Windows (Chromium 106+) and older Android WebViews.
      {
        name: 'legacy-css-color-compat',
        apply: 'build',
        enforce: 'post',
        generateBundle(_options, bundle) {
          for (const [fileName, chunk] of Object.entries(bundle)) {
            if (!fileName.endsWith('.css') || chunk.type !== 'asset') continue;
            const sourceText =
              typeof chunk.source === 'string'
                ? chunk.source
                : Buffer.from(chunk.source).toString('utf-8');

            const gradientCompatCss = sourceText.replace(
              /\s+in\s+(oklab|oklch|lab|lch)(\s+(shorter|longer|increasing|decreasing)\s+hue)?\b/g,
              ''
            );

            const transformed = lightningCssTransform({
              filename: fileName,
              code: Buffer.from(gradientCompatCss, 'utf-8'),
              minify: true,
              targets: {
                chrome: 100 << 16,
                edge: 100 << 16,
                safari: 15 << 16,
                android: 100 << 16,
              },
            });

            chunk.source = Buffer.from(transformed.code).toString('utf-8');
          }
        },
      },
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
      // Strips conversation attachments in public/assets/aistudio from dist/
      // to keep Android APK and Windows EXE small (saves ~21 MB)
      {
        name: 'strip-chat-attachments-from-dist',
        apply: 'build',
        closeBundle(): void {
          const aiStudioDist = path.resolve(import.meta.dirname, 'dist/assets/aistudio');
          if (fs.existsSync(aiStudioDist)) {
            fs.rmSync(aiStudioDist, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      cssTarget: 'chrome100',
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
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
