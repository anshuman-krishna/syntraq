import Stripe from 'stripe'
import { and, desc, eq, isNotNull, ne } from 'drizzle-orm'
import { db } from '../db/client'
import { companies, plans, subscriptions } from '../db/schema'
import { newId } from '../utils/crypto'
import { env } from '../utils/env'
import { fail } from '../utils/fail'
import { log } from '../utils/log'
import type { SessionUser } from '../utils/session'
import { todayIn } from '../../shared/time'
import { audit } from './audit'
import { activeSubscription, companyPlan, usage } from './plans'

let client: { key: string, stripe: Stripe } | undefined

export function stripeClient(): Stripe {
  const key = env.stripeKey
  if (!key) fail(503, 'billing isn\'t set up on this server')
  if (client?.key !== key) client = { key, stripe: new Stripe(key) }
  return client.stripe
}

const priceFor = (plan: typeof plans.$inferSelect) => process.env[`STRIPE_PRICE_${plan.name.toUpperCase()}`] || plan.stripePriceId

const customerOf = (companyId: string) => db.select({ id: subscriptions.stripeCustomerId }).from(subscriptions)
  .where(and(eq(subscriptions.companyId, companyId), isNotNull(subscriptions.stripeCustomerId)))
  .orderBy(desc(subscriptions.createdAt)).get()?.id ?? null

export function billingOverview(user: SessionUser) {
  const subscription = activeSubscription(user.companyId)
  return {
    enabled: Boolean(env.stripeKey),
    current: companyPlan(user.companyId),
    renewsAt: subscription?.currentPeriodEnd ?? null,
    paid: Boolean(subscription?.stripeSubscriptionId),
    usage: usage(user.companyId, todayIn(user.timezone)),
    plans: db.select().from(plans).orderBy(plans.price).all()
      .map(plan => ({ ...plan, buyable: plan.price > 0 && Boolean(priceFor(plan)) })),
  }
}

export async function startCheckout(user: SessionUser, planId: string): Promise<{ url: string }> {
  const stripe = stripeClient()
  // a second checkout would be a second subscription. changes to one go through the portal.
  if (activeSubscription(user.companyId)?.stripeSubscriptionId) return openPortal(user)
  const plan = db.select().from(plans).where(eq(plans.id, planId)).get() ?? fail(404, 'no such plan')
  const price = priceFor(plan)
  if (plan.price === 0 || !price) fail(400, 'that plan can\'t be bought here')

  const metadata = { companyId: user.companyId, planId }
  const customer = customerOf(user.companyId)
  const session = await stripe.checkout.sessions.create({
    ...(customer ? { customer } : { customer_email: user.email }),
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    success_url: `${env.appUrl}/settings/billing?paid=1`,
    cancel_url: `${env.appUrl}/settings/billing`,
    metadata,
    subscription_data: { metadata },
  })
  if (!session.url) throw new Error('stripe returned no checkout url')
  audit(user, 'billing.checkout_started', 'plan', planId, { plan: plan.name })
  return { url: session.url }
}

export async function openPortal(user: SessionUser): Promise<{ url: string }> {
  const customer = customerOf(user.companyId)
  if (!customer) fail(409, 'there\'s no paid plan to manage')
  const { url } = await stripeClient().billingPortal.sessions.create({ customer, return_url: `${env.appUrl}/settings/billing` })
  return { url }
}

const SUBSCRIPTION_EVENTS = ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted']

export async function handleStripeEvent(rawBody: string, signature: string) {
  const stripe = stripeClient()
  // with an empty secret anyone can produce a signature that checks out
  if (!env.stripeWebhookSecret) fail(503, 'STRIPE_WEBHOOK_SECRET isn\'t set')
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, env.stripeWebhookSecret)
  } catch {
    fail(400, 'bad signature')
  }
  if (!SUBSCRIPTION_EVENTS.includes(event.type)) return
  // events can arrive late or out of order, so ask for the subscription as it is now
  syncSubscription(await stripe.subscriptions.retrieve((event.data.object as Stripe.Subscription).id))
}

export function syncSubscription(remote: Stripe.Subscription) {
  const price = remote.items.data[0]?.price.id
  const all = db.select().from(plans).all()
  // a plan changed in the portal shows up as a new price, while the metadata stays as it was
  const plan = all.find(p => price && priceFor(p) === price) ?? all.find(p => p.id === remote.metadata.planId)
  const known = db.select().from(subscriptions).where(eq(subscriptions.stripeSubscriptionId, remote.id)).get()
  const companyId = known?.companyId ?? remote.metadata.companyId
  if (!plan || !companyId || !db.select({ id: companies.id }).from(companies).where(eq(companies.id, companyId)).get()) {
    log.warn('stripe subscription doesn\'t match a company and plan', { subscription: remote.id })
    return
  }

  // past_due keeps the plan while stripe retries the card
  const status = ['active', 'trialing', 'past_due'].includes(remote.status) ? 'active' as const
    : remote.status === 'canceled' ? 'cancelled' as const : 'expired' as const
  const values = {
    planId: plan.id,
    status,
    stripeCustomerId: typeof remote.customer === 'string' ? remote.customer : remote.customer.id,
    stripeSubscriptionId: remote.id,
    currentPeriodEnd: new Date(remote.current_period_end * 1000),
  }
  db.transaction((tx) => {
    if (status === 'active') {
      tx.update(subscriptions).set({ status: 'cancelled' })
        .where(and(eq(subscriptions.companyId, companyId), eq(subscriptions.status, 'active'), known ? ne(subscriptions.id, known.id) : undefined)).run()
    }
    if (known) tx.update(subscriptions).set(values).where(eq(subscriptions.id, known.id)).run()
    else tx.insert(subscriptions).values({ id: newId(), companyId, ...values }).run()
  })
}
