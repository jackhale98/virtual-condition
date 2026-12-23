import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths work at a GitHub Pages sub-path and at a custom domain.
  base: './',
  plugins: [react()],
  // three.js is most of the bench, which loads after the page and is about 155 KB compressed.
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
})
