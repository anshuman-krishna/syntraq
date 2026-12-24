import { z } from 'zod'
import { USER_ROLES } from './access'
import { API_SCOPES, EVENT_TYPES, type EventType } from './events'
import { CREW_ROLES, SHIFT_STATUSES, VEHICLE_TYPES } from './roster'
import { isTimezone } from './time'

export const id = z.string().trim().min(1).max(64)
export const idParams = z.object({ id })

const text = (max: number) => z.string().trim().min(1, 'this can\'t be empty').max(max)
const note = (max: number) => z.string().trim().max(max).nullish().transform(value => value || null)
const email = z.string().trim().toLowerCase().email('that doesn\'t look like an email address').max(255)
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use a date like 2026-01-31')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
  }, 'that date doesn\'t exist')
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use a time like 06:30')

const newPassword = z.string().min(10, 'use at least 10 characters').max(128)
const currentPassword = z.string().min(1).max(128)

export const loginBody = z.object({ email, password: currentPassword })
export const registerBody = z.object({ email, password: newPassword, name: text(100), companyName: text(100), timezone: z.string().refine(isTimezone).default('UTC') })
export const mfaCodeBody = z.object({ code: z.string().trim().min(6).max(20) })
export const resetRequestBody = z.object({ email })
export const resetConfirmBody = z.object({ token: z.string().min(20).max(100), password: newPassword })
// whichever of these the account has. see reauthenticate()
export const proofBody = z.object({ password: currentPassword.optional(), code: z.string().trim().max(30).optional() })
export const passwordBody = proofBody.extend({ next: newPassword })
export const profileBody = z.object({ name: text(100) })
export const companyBody = z.object({
  name: text(100),
  timezone: z.string().refine(isTimezone, 'unknown time zone'),
  minRestHours: z.number().int().min(0).max(24),
  maxWeekHours: z.number().int().min(1).max(168),
}).partial()

export const inviteBody = z.object({ email, role: z.enum(USER_ROLES) })
const token = z.string().min(20).max(100)
export const tokenBody = z.object({ token })
export const acceptInviteBody = tokenBody.extend({ name: text(100), password: newPassword })
export const memberBody = z.object({ role: z.enum(USER_ROLES), disabled: z.boolean() }).partial()

export const crewBody = z.object({
  name: text(100),
  role: z.enum(CREW_ROLES),
  email,
  phone: z.string().trim().max(40).default(''),
  hireDate: date,
  status: z.enum(['active', 'inactive']).default('active'),
})
export const vehicleBody = z.object({
  name: text(100),
  plate: text(20),
  type: z.enum(VEHICLE_TYPES),
  status: z.enum(['available', 'on-route', 'maintenance']).default('available'),
  mileage: z.number().int().min(0).max(10_000_000).default(0),
  seats: z.number().int().min(1).max(10).default(1),
  inspectionDue: date.nullable().default(null),
  retired: z.boolean().default(false),
})
export const maintenanceBody = z.object({
  vehicleId: id,
  type: z.enum(['service', 'inspection', 'repair']),
  date,
  odometer: z.number().int().min(0).max(10_000_000).nullable().default(null),
  cost: z.number().int().min(0).max(100_000_000).nullable().default(null),
  status: z.enum(['scheduled', 'in-progress', 'completed']).default('scheduled'),
  notes: note(1000),
})

const shiftFields = z.object({
  employeeId: id,
  vehicleId: id.nullable(),
  date,
  startTime: time,
  endTime: time,
  status: z.enum(SHIFT_STATUSES),
  notes: note(500),
})
export const shiftBody = shiftFields.extend({
  vehicleId: id.nullable().default(null),
  status: z.enum(SHIFT_STATUSES).default('scheduled'),
}).refine(shift => shift.startTime !== shift.endTime, 'a shift can\'t start and end at the same time')
// `notes` is spelled out because note() would turn a missing field into an empty one
export const shiftPatchBody = shiftFields.extend({ notes: z.string().trim().max(500).nullable() }).partial()
  .extend({ version: z.number().int().positive() })

export const rosterQuery = z.object({ from: date, to: date })
  .refine(range => range.from <= range.to, 'the range ends before it starts')
  .refine(range => Date.parse(range.to) - Date.parse(range.from) <= 62 * 86_400_000, 'ask for two months or less')
export const copyWeekBody = z.object({ from: date, to: date })
export const templateBody = z.object({
  name: text(100),
  employeeId: id,
  vehicleId: id.nullable().default(null),
  startTime: time,
  endTime: time,
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'pick at least one day').max(7)
    .transform(days => [...new Set(days)].sort()),
}).refine(shift => shift.startTime !== shift.endTime, 'a shift can\'t start and end at the same time')
export const applyTemplateBody = z.object({ weekStart: date })
export const viewBody = z.object({
  name: text(60),
  filters: z.object({
    search: z.string().max(100).optional(),
    role: z.enum(CREW_ROLES).optional(),
    rows: z.enum(['crew', 'vehicles']).optional(),
    conflictsOnly: z.boolean().optional(),
  }),
})

const checklistStep = z.object({
  name: text(120),
  description: z.string().trim().max(500).default(''),
})
export const checklistBody = z.object({
  name: text(100),
  description: z.string().trim().max(500).default(''),
  steps: z.array(checklistStep).min(1, 'add at least one step').max(50),
  status: z.enum(['draft', 'active', 'archived']).default('active'),
})
export const runBody = z.object({ workflowId: id, vehicleId: id.nullable().default(null) })
export const runStepBody = z.object({
  step: z.number().int().min(0).max(49),
  result: z.enum(['pass', 'fail']).nullable(),
  note: z.string().trim().max(300).default(''),
})

export const CHANNELS = ['general', 'dispatch', 'shop'] as const
export const messageBody = z.object({ channelId: z.enum(CHANNELS), content: text(2000) })
export const messagesQuery = z.object({ channelId: z.enum(CHANNELS), before: z.coerce.number().int().positive().optional() })
export const COMMENT_ENTITIES = ['shift', 'vehicle', 'workflow'] as const
export const commentQuery = z.object({ entityType: z.enum(COMMENT_ENTITIES), entityId: id })
export const commentBody = commentQuery.extend({ content: text(1000) })
export const approvalBody = z.object({
  entityType: z.enum(['shift', 'maintenance']),
  entityId: id,
  assignedTo: id,
  note: note(500),
})
export const resolveBody = z.object({ status: z.enum(['approved', 'rejected']) })
export const preferencesBody = z.object({
  roster: z.boolean(), approval: z.boolean(), comment: z.boolean(), automation: z.boolean(),
}).partial()

export const apiKeyBody = z.object({
  name: text(60),
  scopes: z.array(z.enum(API_SCOPES)).min(1, 'pick at least one kind of data'),
})
const eventType = z.enum(EVENT_TYPES as [EventType, ...EventType[]])
export const webhookBody = z.object({
  url: z.string().trim().url('that isn\'t a url').max(500),
  eventTypes: z.array(eventType).min(1, 'pick at least one event'),
  active: z.boolean().default(true),
})
export const automationBody = z.object({
  name: text(100),
  trigger: eventType,
  conditions: z.array(z.object({
    field: z.string().trim().regex(/^[a-zA-Z]{1,40}$/),
    operator: z.enum(['equals', 'not_equals', 'contains', 'greater_than', 'less_than']),
    value: z.union([z.string().max(200), z.number(), z.boolean()]),
  })).max(5).default([]),
  notify: z.array(id).min(1, 'pick someone to tell').max(20),
  message: text(300),
  active: z.boolean().default(true),
})
export const checkoutBody = z.object({ planId: id })
export const assistantBody = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: text(4000) })).min(1).max(20)
    .refine(messages => messages[0]!.role === 'user' && messages.at(-1)!.role === 'user', 'the last message has to be a question'),
})
export const clientErrorBody = z.object({
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  path: z.string().max(200).optional(),
})
