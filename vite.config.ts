import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths work at a GitHub Pages sub-path and at a custom domain.
  base: './',
  plugins: [
    react(),
    // Saves the whole game on the first visit, so that it opens without a connection. src/app/offline.ts starts it.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Virtual Condition', short_name: 'Virtual Condition',
        description: 'A free puzzle game about geometric dimensioning and tolerancing.',
        lang: 'en', categories: ['education', 'games', 'puzzle'],
        // Both are relative, so an installed copy belongs to the folder it came from.
        start_url: './', scope: './', display: 'standalone',
        theme_color: '#33221a', background_color: '#d29b5a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,ttf,webp,jpg}'],
        inlineWorkboxRuntime: true,
        // Review packets are pages of their own. Each is kept once it has been opened.
        navigateFallbackDenylist: [/\/review\//],
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.includes('/review/'), handler: 'NetworkFirst', options: { cacheName: 'review' } }],
      },
    }),
  ],
  // The page with every puzzle and handbook page is about 220 KB compressed. three.js follows it, at about 175 KB.
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
})
