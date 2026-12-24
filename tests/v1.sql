CREATE TABLE `maintenance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`vehicle_id` text NOT NULL,
	`type` text NOT NULL,
	`date` text NOT NULL,
	`odometer` integer,
	`cost` integer,
	`status` text DEFAULT 'completed' NOT NULL,
	`notes` text,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `notification_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`preferences` text DEFAULT '{}' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `oauth_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_account_id` text NOT NULL,
	`email` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `password_reset_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE UNIQUE INDEX `password_reset_tokens_token_hash_unique` ON `password_reset_tokens` (`token_hash`);
CREATE TABLE `saved_views` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`filters` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `shift_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`employee_id` text NOT NULL,
	`vehicle_id` text,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`weekdays` text DEFAULT '[]' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `user_totp` (
	`user_id` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`verified_at` integer,
	`recovery_codes_hash` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'operator',
  company_id TEXT NOT NULL REFERENCES companies(id),
  created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
CREATE TABLE employees (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  hire_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL
);
CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  plate TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available',
  mileage INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE shifts (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  vehicle_id TEXT REFERENCES vehicles(id),
  notes TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE activities (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  type TEXT NOT NULL,
  description TEXT NOT NULL,
  employee_id TEXT REFERENCES employees(id),
  created_at INTEGER NOT NULL
);
CREATE TABLE behavior_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  type TEXT NOT NULL,
  route TEXT NOT NULL,
  action TEXT,
  metadata TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE workflows (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  description TEXT,
  steps TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE replay_sessions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  user_name TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  route TEXT NOT NULL,
  event_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE replay_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES replay_sessions(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  type TEXT NOT NULL,
  route TEXT NOT NULL,
  action TEXT,
  metadata TEXT,
  timestamp INTEGER NOT NULL
);
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  channel_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  user_name TEXT NOT NULL,
  content TEXT NOT NULL,
  reply_to TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  user_name TEXT NOT NULL,
  content TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id),
  assigned_to TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE TABLE escalations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  assigned_to TEXT NOT NULL REFERENCES users(id),
  priority TEXT NOT NULL DEFAULT 'medium',
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  permissions TEXT NOT NULL DEFAULT '{}',
  last_used_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE webhooks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  url TEXT NOT NULL,
  event_types TEXT NOT NULL,
  secret TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  last_triggered_at INTEGER,
  failure_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE webhook_logs (
  id TEXT PRIMARY KEY,
  webhook_id TEXT NOT NULL REFERENCES webhooks(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  event_type TEXT NOT NULL,
  status INTEGER NOT NULL,
  response_time INTEGER,
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE api_usage_logs (
  id TEXT PRIMARY KEY,
  api_key_id TEXT NOT NULL REFERENCES api_keys(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_time INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE automations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  trigger TEXT NOT NULL,
  conditions TEXT NOT NULL DEFAULT '[]',
  actions TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  last_triggered_at INTEGER,
  trigger_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stripe_price_id TEXT,
  max_users INTEGER NOT NULL,
  max_employees INTEGER NOT NULL,
  max_shifts_per_month INTEGER NOT NULL,
  max_workflows INTEGER NOT NULL,
  features TEXT NOT NULL DEFAULT '{}',
  price INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  plan_id TEXT NOT NULL REFERENCES plans(id),
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  current_period_end INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  metadata TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE onboarding_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  completed_steps TEXT NOT NULL DEFAULT '[]',
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  created_at INTEGER NOT NULL
);

INSERT INTO companies VALUES ('c1', 'old co', 1700000000);
INSERT INTO users VALUES ('u1', 'sarah@example.com', 'hash', 'Sarah', 'admin', 'c1', 1700000000);
INSERT INTO sessions VALUES ('s1', 'u1', 1700000000);
INSERT INTO employees VALUES ('e1', 'c1', 'Mike', 'driver', 'mike@example.com', '', '2020-01-01', 'active', 1700000000);
INSERT INTO vehicles VALUES ('v1', 'c1', 'Truck 1', 'ABC 123', 'truck', 'available', 1000, 1700000000);
INSERT INTO shifts VALUES ('sh1', 'c1', 'e1', '2025-01-06', '06:00', '14:00', 'completed', 'v1', NULL, 1700000000);
INSERT INTO workflows VALUES ('w1', 'c1', 'pre-trip', NULL, '[{"id":"1","name":"tires","order":1}]', 'active', 'u1', 1700000000, 1700000000);
INSERT INTO messages VALUES ('m1', 'c1', 'general', 'u1', 'Sarah', 'hi', NULL, 1700000000);
INSERT INTO replay_sessions VALUES ('r1', 'c1', 'u1', 'Sarah', 1700000000, NULL, '/roster', 0);
INSERT INTO api_keys VALUES ('k1', 'c1', 'office', '$argon2id$x', 'abcdefgh', '{"shifts":true}', NULL, 1700000000);
INSERT INTO api_usage_logs VALUES ('l1', 'k1', 'c1', 'GET', '/api/public/shifts', 200, 12, 1700000000);
INSERT INTO saved_views VALUES ('sv1', 'u1', 'c1', 'late drivers', '{"searchQuery":"mi","filterRole":"driver","filterStatus":"active","sortField":"name","sortDirection":"asc"}', 1700000000);
INSERT INTO saved_views VALUES ('sv2', 'u1', 'c1', 'everyone', '{"filterRole":"all","filterStatus":"all"}', 1700000000);
INSERT INTO webhooks VALUES ('wh1', 'c1', 'https://example.com/a', '["shift.created","escalation.created","workflow.created"]', 'whsec_1', 1, NULL, 0, 1700000000);
INSERT INTO webhooks VALUES ('wh2', 'c1', 'https://example.com/b', '["*"]', 'whsec_2', 1, NULL, 0, 1700000000);
INSERT INTO webhooks VALUES ('wh3', 'c1', 'https://example.com/c', '["escalation.resolved"]', 'whsec_3', 1, NULL, 0, 1700000000);
INSERT INTO automations VALUES ('a1', 'c1', 'tell sarah', 'shift.created', '[]', '[{"type":"send_notification","config":{"userId":"u1","message":"look"}}]', 1, NULL, 0, 'u1', 1700000000);
INSERT INTO automations VALUES ('a2', 'c1', 'from the form', 'shift.created', '[]', '[{"type":"trigger_webhook","config":{}}]', 1, NULL, 0, 'u1', 1700000000);
INSERT INTO automations VALUES ('a3', 'c1', 'escalated', 'escalation.created', '[]', '[{"type":"send_notification","config":{"userId":"u1"}}]', 1, NULL, 0, 'u1', 1700000000);
