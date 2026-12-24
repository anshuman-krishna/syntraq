// read at call time, not through nuxt's runtimeConfig: values given to nuxt.config from
// process.env are written into the build output, which is no place for a secret.
export const env = {
  get appUrl() { return (process.env.NUXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/+$/, '') },
  get https() { return this.appUrl.startsWith('https://') },
  get production() { return process.env.NODE_ENV === 'production' },
  // how many proxies in front of the app append to x-forwarded-for
  get trustedProxies() { return Number(process.env.TRUSTED_PROXIES) || 0 },
  get demo() { return process.env.DEMO_MODE === 'true' },
  get defaultPlan() { return process.env.DEFAULT_PLAN || 'free' },
  get stripeKey() { return process.env.STRIPE_SECRET_KEY || '' },
  get stripeWebhookSecret() { return process.env.STRIPE_WEBHOOK_SECRET || '' },
  get anthropicKey() { return process.env.ANTHROPIC_API_KEY || '' },
  get assistantModel() { return process.env.AI_MODEL || 'claude-opus-4-8' },
}
