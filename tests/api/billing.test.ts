import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import { eq } from 'drizzle-orm'
import { db } from '../../server/db/client'
import { subscriptions } from '../../server/db/schema'
import { stripeClient, syncSubscription } from '../../server/services/billing'
import { companyPlan } from '../../server/services/plans'
import { resetLimits } from '../../server/utils/limit'
import { Client, newCompany, startServer } from '../server'

let server: Awaited<ReturnType<typeof startServer>>
let company: Awaited<ReturnType<typeof newCompany>>
const SECRET = 'whsec_test'

beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())
beforeEach(async () => {
  resetLimits()
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_offline', STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_ENTERPRISE: 'price_ent' })
  company = await newCompany(server.url, 'Acme')
})

const remote = (id: string, extra: Record<string, unknown> = {}, price = 'price_pro') => ({
  id, status: 'active', customer: 'cus_1', current_period_end: 1_900_000_000,
  metadata: { companyId: company.companyId, planId: 'pln-002' }, items: { data: [{ price: { id: price } }] }, ...extra,
}) as unknown as Stripe.Subscription
// stripe ids are unique across companies
const sub = (id: string) => `${id}_${company.companyId}`
const plan = () => companyPlan(company.companyId).name

function deliver(subscription: Stripe.Subscription, secret = SECRET) {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'customer.subscription.updated', data: { object: { id: subscription.id } } })
  const signature = stripeClient().webhooks.generateTestHeaderString({ payload, secret: secret || 'unused' })
  vi.spyOn(stripeClient().subscriptions, 'retrieve').mockResolvedValue(subscription as never)
  return new Client(server.url).post('/api/billing/webhook', payload, { 'stripe-signature': signature, 'origin': 'https://stripe.example' })
}

it('changes the plan only on a signed event', async () => {
  expect(plan()).toBe('free')
  expect((await deliver(remote(sub('sub_1')), 'whsec_wrong')).status).toBe(400)
  expect(plan()).toBe('free')
  expect((await deliver(remote(sub('sub_1')))).status).toBe(200)
  expect(plan()).toBe('pro')
})

it('takes events larger than other requests may be, up to a megabyte', async () => {
  const send = (size: number) => new Client(server.url).post('/api/billing/webhook', 'x'.repeat(size), { origin: 'https://stripe.example' })
  expect((await send(600_000)).body.message).toBe('bad signature')
  expect((await send(1_100_000)).status).toBe(413)
})

it('refuses every event while the webhook secret is missing', async () => {
  process.env.STRIPE_WEBHOOK_SECRET = ''
  expect((await deliver(remote(sub('sub_1')))).status).toBe(503)
  expect(plan()).toBe('free')
})

it('keeps one active subscription and follows the price through the portal', () => {
  syncSubscription(remote(sub('sub_1')))
  syncSubscription(remote(sub('sub_1'), {}, 'price_ent'))
  expect(plan()).toBe('enterprise')
  syncSubscription(remote(sub('sub_2')))
  const rows = db.select().from(subscriptions).where(eq(subscriptions.companyId, company.companyId)).all()
  expect(rows.map(row => [row.stripeSubscriptionId, row.status])).toEqual([[sub('sub_1'), 'cancelled'], [sub('sub_2'), 'active']])
  // the end of the old one arriving late must not end the new one
  syncSubscription(remote(sub('sub_1'), { status: 'canceled' }))
  expect(plan()).toBe('pro')
})

it('keeps the plan while a card is being retried, and drops it when that fails', () => {
  syncSubscription(remote(sub('sub_1'), { status: 'past_due' }))
  expect(plan()).toBe('pro')
  syncSubscription(remote(sub('sub_1'), { status: 'unpaid' }))
  expect(plan()).toBe('free')
})

it('sends a paying company to the portal instead of a second checkout', async () => {
  const checkout = vi.spyOn(stripeClient().checkout.sessions, 'create').mockResolvedValue({ url: 'https://checkout.example' } as never)
  vi.spyOn(stripeClient().billingPortal.sessions, 'create').mockResolvedValue({ url: 'https://portal.example' } as never)
  const buy = () => company.admin.post('/api/billing/checkout', { planId: 'pln-002' })
  expect((await buy()).body).toEqual({ url: 'https://checkout.example' })
  expect(checkout.mock.calls[0]![0]).toMatchObject({ metadata: { companyId: company.companyId }, line_items: [{ price: 'price_pro' }] })
  syncSubscription(remote(sub('sub_1')))
  expect((await buy()).body).toEqual({ url: 'https://portal.example' })
  expect(checkout).toHaveBeenCalledTimes(1)
})

it('has no way to a paid plan when stripe isn\'t set up', async () => {
  delete process.env.STRIPE_SECRET_KEY
  expect((await company.admin.post('/api/billing/checkout', { planId: 'pln-003' })).status).toBe(503)
  expect((await company.admin.get('/api/billing')).body).toMatchObject({ enabled: false, current: 'pln-001' })
  process.env.DEFAULT_PLAN = 'pro'
  expect(plan()).toBe('pro')
  delete process.env.DEFAULT_PLAN
})
