import { and, count, eq, gte, isNull, lte, desc } from 'drizzle-orm'
import { db } from '../db/client'
import { employees, invites, plans, shifts, subscriptions, users, workflows } from '../db/schema'
import { env } from '../utils/env'
import { fail } from '../utils/fail'

export const activeSubscription = (companyId: string) => db.select().from(subscriptions)
  .where(and(eq(subscriptions.companyId, companyId), eq(subscriptions.status, 'active')))
  .orderBy(desc(subscriptions.createdAt)).get()

export function companyPlan(companyId: string) {
  const subscription = activeSubscription(companyId)
  const subscribed = subscription && db.select().from(plans).where(eq(plans.id, subscription.planId)).get()
  const plan = subscribed
    ?? db.select().from(plans).where(eq(plans.name, env.defaultPlan)).get()
    ?? db.select().from(plans).where(eq(plans.name, 'free')).get()
  if (!plan) throw new Error('the plans table has no free plan')
  return plan
}

export function listPlans() {
  return db.select({
    id: plans.id, name: plans.name, price: plans.price, maxUsers: plans.maxUsers, maxEmployees: plans.maxEmployees,
    maxShiftsPerMonth: plans.maxShiftsPerMonth, maxWorkflows: plans.maxWorkflows,
  }).from(plans).orderBy(plans.price).all()
}

export function shiftsInMonth(companyId: string, date: string): number {
  const month = date.slice(0, 7)
  return db.select({ n: count() }).from(shifts)
    .where(and(eq(shifts.companyId, companyId), gte(shifts.date, `${month}-01`), lte(shifts.date, `${month}-31`))).get()!.n
}

const activeCrew = (companyId: string) => db.select({ n: count() }).from(employees)
  .where(and(eq(employees.companyId, companyId), eq(employees.status, 'active'))).get()!.n

const seatsTaken = (companyId: string) => {
  const members = db.select({ n: count() }).from(users).where(and(eq(users.companyId, companyId), isNull(users.disabledAt))).get()!.n
  const pending = db.select({ n: count() }).from(invites)
    .where(and(eq(invites.companyId, companyId), isNull(invites.acceptedAt), gte(invites.expiresAt, new Date()))).get()!.n
  return members + pending
}

const checklists = (companyId: string) => db.select({ n: count() }).from(workflows).where(eq(workflows.companyId, companyId)).get()!.n

export function usage(companyId: string, today: string) {
  return {
    crew: activeCrew(companyId),
    users: seatsTaken(companyId),
    shifts: shiftsInMonth(companyId, today),
    checklists: checklists(companyId),
  }
}

export function requireRoom(companyId: string, what: 'crew' | 'users' | 'checklists') {
  const plan = companyPlan(companyId)
  const [used, max, label] = {
    crew: [activeCrew, plan.maxEmployees, 'active crew'] as const,
    users: [seatsTaken, plan.maxUsers, 'sign-ins, counting open invites'] as const,
    checklists: [checklists, plan.maxWorkflows, 'checklists'] as const,
  }[what]
  if (used(companyId) >= max) fail(403, `the ${plan.name} plan covers ${max} ${label}`, { limit: what })
}

export function requireShiftRoom(companyId: string, date: string) {
  const plan = companyPlan(companyId)
  if (shiftsInMonth(companyId, date) >= plan.maxShiftsPerMonth) {
    fail(403, `the ${plan.name} plan covers ${plan.maxShiftsPerMonth} shifts a month`, { limit: 'shifts' })
  }
}
