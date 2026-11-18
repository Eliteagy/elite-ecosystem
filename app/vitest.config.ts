import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { setupFiles: ['tests/setup-meta.ts'], include: ['tests/**/*.test.ts'], testTimeout: 5000, environment: 'node' },
})
