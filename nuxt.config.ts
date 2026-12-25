import { cpSync } from 'node:fs'
import { join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  modules: ['@pinia/nuxt', '@nuxt/eslint'],
  css: ['~/assets/css/main.css'],
  components: [{ path: '~/components', pathPrefix: false }],

  vite: {
    plugins: [tailwindcss()],
  },

  hooks: {
    // a page would load the front page's worker ahead of time as if it were a script of its own,
    // and then once more for the worker
    'build:manifest'(manifest) {
      for (const item of Object.values(manifest)) {
        if (item.file.includes('.worker-')) Object.assign(item, { preload: false, prefetch: false })
      }
    },
  },

  typescript: {
    strict: true,
    tsConfig: {
      compilerOptions: { noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true },
    },
  },

  // where v1's pages went
  routeRules: {
    '/dashboard': { redirect: { to: '/today', statusCode: 301 } },
    '/dispatch': { redirect: { to: '/roster?rows=vehicles', statusCode: 301 } },
    '/maintenance': { redirect: { to: '/fleet', statusCode: 301 } },
    '/workflows': { redirect: { to: '/checklists', statusCode: 301 } },
    '/integrations': { redirect: { to: '/settings/integrations', statusCode: 301 } },
    '/audit': { redirect: { to: '/settings/activity', statusCode: 301 } },
    '/billing': { redirect: { to: '/settings/billing', statusCode: 301 } },
    '/pricing': { redirect: { to: '/#plans', statusCode: 301 } },
  },

  nitro: {
    hooks: {
      // the server applies migrations when it starts, so they ship next to it
      compiled(nitro) {
        if (!nitro.options.dev) cpSync('server/db/migrations', join(nitro.options.output.serverDir, 'migrations'), { recursive: true })
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'syntraq',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'color-scheme', content: 'light dark' },
      ],
      link: [
        { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
        { rel: 'manifest', href: '/site.webmanifest' },
      ],
    },
  },
})
