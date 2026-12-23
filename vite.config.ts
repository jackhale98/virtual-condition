import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths work at a GitHub Pages sub-path and at a custom domain.
  base: './',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
})
