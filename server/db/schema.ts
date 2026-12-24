import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const id = () => text('id').primaryKey()
const companyId = () => text('company_id').notNull().references(() => companies.id)
const timestamp = (name: string) => integer(name, { mode: 'timestamp' })
const createdAt = () => timestamp('created_at').notNull().$defaultFn(() => new Date())

export const companies = sqliteTable('companies', {
  id: id(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull().default('UTC'),
  minRestHours: integer('min_rest_hours').notNull().default(10),
  maxWeekHours: integer('max_week_hours').notNull().default(60),
  // set only on throwaway demo companies; they are deleted after this time
  demoExpiresAt: timestamp('demo_expires_at'),
  createdAt: createdAt(),
})

export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  // null for people who only sign in through google or microsoft
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  role: text('role', { enum: ['admin', 'manager', 'operator'] }).notNull().default('operator'),
  companyId: companyId(),
  disabledAt: timestamp('disabled_at'),
  createdAt: createdAt(),
})

export const sessions = sqliteTable('sessions', {
  // sha-256 of the cookie value, never the value itself
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  expiresAt: timestamp('expires_at').notNull(),
})

export const loginChallenges = sqliteTable('login_challenges', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at').notNull(),
})

export const oauthAccounts = sqliteTable('oauth_accounts', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  provider: text('provider', { enum: ['google', 'microsoft'] }).notNull(),
  providerAccountId: text('provider_account_id').notNull(),
  email: text('email'),
  createdAt: createdAt(),
})

export const passwordResetTokens = sqliteTable('password_reset_tokens', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: createdAt(),
})

export const userTotp = sqliteTable('user_totp', {
  userId: text('user_id').primaryKey().references(() => users.id),
  secret: text('secret').notNull(),
  verifiedAt: timestamp('verified_at'),
  recoveryCodesHash: text('recovery_codes_hash'),
  lastUsedStep: integer('last_used_step'),
  createdAt: createdAt(),
})

export const invites = sqliteTable('invites', {
  id: id(),
  companyId: companyId(),
  email: text('email').notNull(),
  role: text('role', { enum: ['admin', 'manager', 'operator'] }).notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  invitedBy: text('invited_by').notNull().references(() => users.id),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  createdAt: createdAt(),
})

export const employees = sqliteTable('employees', {
  id: id(),
  companyId: companyId(),
  name: text('name').notNull(),
  role: text('role', { enum: ['driver', 'operator', 'mechanic', 'supervisor'] }).notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  hireDate: text('hire_date').notNull(),
  status: text('status', { enum: ['active', 'inactive'] }).notNull().default('active'),
  createdAt: createdAt(),
})

export const vehicles = sqliteTable('vehicles', {
  id: id(),
  companyId: companyId(),
  name: text('name').notNull(),
  plate: text('plate').notNull(),
  type: text('type', { enum: ['truck', 'hydrovac', 'service'] }).notNull(),
  status: text('status', { enum: ['available', 'on-route', 'maintenance'] }).notNull().default('available'),
  mileage: integer('mileage').notNull().default(0),
  inspectionDue: text('inspection_due'),
  // crew that can be on it at the same time
  seats: integer('seats').notNull().default(1),
  retired: integer('retired', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
})

export const shifts = sqliteTable('shifts', {
  id: id(),
  companyId: companyId(),
  employeeId: text('employee_id').notNull().references(() => employees.id),
  date: text('date').notNull(),
  startTime: text('start_time').notNull(),
  // an end at or before the start means the shift runs past midnight
  endTime: text('end_time').notNull(),
  status: text('status', { enum: ['scheduled', 'active', 'completed', 'cancelled'] }).notNull().default('scheduled'),
  vehicleId: text('vehicle_id').references(() => vehicles.id),
  notes: text('notes'),
  version: integer('version').notNull().default(1),
  createdAt: createdAt(),
})

export const shiftChanges = sqliteTable('shift_changes', {
  id: id(),
  seq: integer('seq').notNull(),
  companyId: companyId(),
  shiftId: text('shift_id').notNull(),
  userId: text('user_id').references(() => users.id),
  userName: text('user_name').notNull(),
  action: text('action', { enum: ['created', 'updated', 'deleted'] }).notNull(),
  before: text('before'),
  after: text('after'),
  undone: integer('undone', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
})

export const shiftTemplates = sqliteTable('shift_templates', {
  id: id(),
  companyId: companyId(),
  name: text('name').notNull(),
  employeeId: text('employee_id').notNull().references(() => employees.id),
  vehicleId: text('vehicle_id').references(() => vehicles.id),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  // json array of weekday numbers, 0 = sunday
  weekdays: text('weekdays').notNull().default('[]'),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
})

export const savedViews = sqliteTable('saved_views', {
  id: id(),
  userId: text('user_id').notNull().references(() => users.id),
  companyId: companyId(),
  name: text('name').notNull(),
  filters: text('filters').notNull().default('{}'),
  createdAt: createdAt(),
})

export const maintenanceRecords = sqliteTable('maintenance_records', {
  id: id(),
  companyId: companyId(),
  vehicleId: text('vehicle_id').notNull().references(() => vehicles.id),
  type: text('type', { enum: ['service', 'inspection', 'repair'] }).notNull(),
  date: text('date').notNull(),
  odometer: integer('odometer'),
  // cents
  cost: integer('cost'),
  status: text('status', { enum: ['scheduled', 'in-progress', 'completed'] }).notNull().default('completed'),
  notes: text('notes'),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
})

export const workflows = sqliteTable('workflows', {
  id: id(),
  companyId: companyId(),
  name: text('name').notNull(),
  description: text('description'),
  steps: text('steps').notNull(),
  status: text('status', { enum: ['draft', 'active', 'archived'] }).notNull().default('draft'),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at').notNull().$defaultFn(() => new Date()),
})

export const workflowRuns = sqliteTable('workflow_runs', {
  id: id(),
  companyId: companyId(),
  workflowId: text('workflow_id').notNull().references(() => workflows.id),
  vehicleId: text('vehicle_id').references(() => vehicles.id),
  // the steps as they were when the run started, each with who ticked it and when
  steps: text('steps').notNull(),
  startedBy: text('started_by').notNull().references(() => users.id),
  startedByName: text('started_by_name').notNull(),
  completedAt: timestamp('completed_at'),
  createdAt: createdAt(),
})

export const activities = sqliteTable('activities', {
  id: id(),
  companyId: companyId(),
  type: text('type', { enum: ['shift_created', 'shift_updated', 'shift_completed', 'employee_added', 'vehicle_maintenance'] }).notNull(),
  description: text('description').notNull(),
  employeeId: text('employee_id').references(() => employees.id),
  createdAt: createdAt(),
})

export const messages = sqliteTable('messages', {
  id: id(),
  companyId: companyId(),
  channelId: text('channel_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  userName: text('user_name').notNull(),
  content: text('content').notNull(),
  replyTo: text('reply_to'),
  createdAt: createdAt(),
})

export const comments = sqliteTable('comments', {
  id: id(),
  companyId: companyId(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  userName: text('user_name').notNull(),
  content: text('content').notNull(),
  resolved: integer('resolved', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
})

export const approvals = sqliteTable('approvals', {
  id: id(),
  companyId: companyId(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  requestedBy: text('requested_by').notNull().references(() => users.id),
  assignedTo: text('assigned_to').notNull().references(() => users.id),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  note: text('note'),
  createdAt: createdAt(),
  resolvedAt: timestamp('resolved_at'),
})

export const notifications = sqliteTable('notifications', {
  id: id(),
  companyId: companyId(),
  userId: text('user_id').notNull().references(() => users.id),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  read: integer('read', { mode: 'boolean' }).notNull().default(false),
  metadata: text('metadata'),
  createdAt: createdAt(),
})

export const notificationPreferences = sqliteTable('notification_preferences', {
  userId: text('user_id').primaryKey().references(() => users.id),
  companyId: companyId(),
  // json map of type to boolean; a missing type counts as on
  preferences: text('preferences').notNull().default('{}'),
  updatedAt: timestamp('updated_at').notNull().$defaultFn(() => new Date()),
})

export const auditLogs = sqliteTable('audit_logs', {
  id: id(),
  companyId: companyId(),
  userId: text('user_id').notNull().references(() => users.id),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  metadata: text('metadata'),
  createdAt: createdAt(),
})

export const apiKeys = sqliteTable('api_keys', {
  id: id(),
  companyId: companyId(),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull(),
  keyPrefix: text('key_prefix').notNull(),
  permissions: text('permissions').notNull().default('{}'),
  lastUsedAt: timestamp('last_used_at'),
  revokedAt: timestamp('revoked_at'),
  createdAt: createdAt(),
})

export const apiUsageLogs = sqliteTable('api_usage_logs', {
  id: id(),
  apiKeyId: text('api_key_id').notNull().references(() => apiKeys.id),
  companyId: companyId(),
  method: text('method').notNull(),
  path: text('path').notNull(),
  statusCode: integer('status_code').notNull(),
  responseTime: integer('response_time'),
  createdAt: createdAt(),
})

export const webhooks = sqliteTable('webhooks', {
  id: id(),
  companyId: companyId(),
  url: text('url').notNull(),
  eventTypes: text('event_types').notNull(),
  secret: text('secret').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  lastTriggeredAt: timestamp('last_triggered_at'),
  failureCount: integer('failure_count').notNull().default(0),
  createdAt: createdAt(),
})

export const webhookLogs = sqliteTable('webhook_logs', {
  id: id(),
  webhookId: text('webhook_id').notNull().references(() => webhooks.id),
  companyId: companyId(),
  eventType: text('event_type').notNull(),
  status: integer('status').notNull(),
  responseTime: integer('response_time'),
  error: text('error'),
  createdAt: createdAt(),
})

export const automations = sqliteTable('automations', {
  id: id(),
  companyId: companyId(),
  name: text('name').notNull(),
  trigger: text('trigger').notNull(),
  conditions: text('conditions').notNull().default('[]'),
  actions: text('actions').notNull().default('[]'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  lastTriggeredAt: timestamp('last_triggered_at'),
  triggerCount: integer('trigger_count').notNull().default(0),
  createdBy: text('created_by').notNull().references(() => users.id),
  createdAt: createdAt(),
})

export const plans = sqliteTable('plans', {
  id: id(),
  name: text('name').notNull(),
  stripePriceId: text('stripe_price_id'),
  maxUsers: integer('max_users').notNull(),
  maxEmployees: integer('max_employees').notNull(),
  maxShiftsPerMonth: integer('max_shifts_per_month').notNull(),
  maxWorkflows: integer('max_workflows').notNull(),
  features: text('features').notNull().default('{}'),
  price: integer('price').notNull().default(0),
})

export const subscriptions = sqliteTable('subscriptions', {
  id: id(),
  companyId: companyId(),
  planId: text('plan_id').notNull().references(() => plans.id),
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  status: text('status', { enum: ['active', 'cancelled', 'expired'] }).notNull().default('active'),
  currentPeriodEnd: timestamp('current_period_end'),
  createdAt: createdAt(),
})
