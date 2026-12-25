import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  // the way nuxt calls them
  resolve: { alias: { '#shared': here('./shared'), '~': here('./app') } },
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    coverage: { provider: 'v8', include: ['server/**/*.ts', 'shared/**/*.ts', 'app/county/**/*.ts', 'app/utils/**/*.ts'] },
  },
})
