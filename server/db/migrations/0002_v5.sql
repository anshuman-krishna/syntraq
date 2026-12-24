-- users: the old seed script created password_hash as NOT NULL, which breaks sso-only
-- accounts. sqlite can't relax a column, so the table is copied.
CREATE TABLE users_next (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'operator',
  company_id TEXT NOT NULL REFERENCES companies(id),
  disabled_at INTEGER,
  created_at INTEGER NOT NULL
);
INSERT INTO users_next (id, email, password_hash, name, role, company_id, created_at)
  SELECT id, email, password_hash, name, role, company_id, created_at FROM users;
DROP TABLE users;
ALTER TABLE users_next RENAME TO users;

ALTER TABLE companies ADD COLUMN timezone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE companies ADD COLUMN min_rest_hours INTEGER NOT NULL DEFAULT 10;
ALTER TABLE companies ADD COLUMN max_week_hours INTEGER NOT NULL DEFAULT 60;
ALTER TABLE companies ADD COLUMN demo_expires_at INTEGER;

-- sessions are stored as hashes from here on, so the old raw ids can't be matched.
-- everyone signs in once more.
DROP TABLE sessions;
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE login_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

ALTER TABLE user_totp ADD COLUMN last_used_step INTEGER;

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  accepted_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX invites_company ON invites (company_id);

ALTER TABLE shifts ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
CREATE INDEX shifts_company_date ON shifts (company_id, date);
CREATE INDEX shifts_employee_date ON shifts (employee_id, date);
CREATE INDEX shifts_vehicle_date ON shifts (vehicle_id, date);

-- one row per edit, with the shift as it was before and after. shift_id has no
-- foreign key because the history outlives the shift.
CREATE TABLE shift_changes (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id),
  shift_id TEXT NOT NULL,
  user_id TEXT REFERENCES users(id),
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  before TEXT,
  after TEXT,
  undone INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX shift_changes_seq ON shift_changes (company_id, seq);
CREATE INDEX shift_changes_shift ON shift_changes (shift_id);

ALTER TABLE vehicles ADD COLUMN inspection_due TEXT;
ALTER TABLE vehicles ADD COLUMN retired INTEGER NOT NULL DEFAULT 0;
-- how many crew can be on one vehicle at once. 1 keeps the old one-shift-per-vehicle rule.
ALTER TABLE vehicles ADD COLUMN seats INTEGER NOT NULL DEFAULT 1;

CREATE TABLE workflow_runs (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  workflow_id TEXT NOT NULL REFERENCES workflows(id),
  vehicle_id TEXT REFERENCES vehicles(id),
  steps TEXT NOT NULL,
  started_by TEXT NOT NULL REFERENCES users(id),
  started_by_name TEXT NOT NULL,
  completed_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX workflow_runs_company ON workflow_runs (company_id, created_at);

-- deleting a used key failed on the usage log's foreign key. keys are now revoked
-- in place, which also keeps the usage history readable.
ALTER TABLE api_keys ADD COLUMN revoked_at INTEGER;
CREATE INDEX api_keys_prefix ON api_keys (key_prefix);

DELETE FROM oauth_accounts WHERE rowid NOT IN (
  SELECT MIN(rowid) FROM oauth_accounts GROUP BY provider, provider_account_id
);
CREATE UNIQUE INDEX oauth_accounts_identity ON oauth_accounts (provider, provider_account_id);

CREATE INDEX employees_company ON employees (company_id);
CREATE INDEX vehicles_company ON vehicles (company_id);
CREATE INDEX messages_channel ON messages (company_id, channel_id, created_at);
CREATE INDEX comments_entity ON comments (company_id, entity_type, entity_id);
CREATE INDEX notifications_user ON notifications (user_id, created_at);
CREATE INDEX audit_logs_company ON audit_logs (company_id, created_at);
CREATE INDEX activities_company ON activities (company_id, created_at);
CREATE INDEX webhook_logs_webhook ON webhook_logs (webhook_id, created_at);
CREATE INDEX api_usage_company ON api_usage_logs (company_id, created_at);

INSERT OR IGNORE INTO plans (id, name, max_users, max_employees, max_shifts_per_month, max_workflows, features, price) VALUES
  ('pln-001', 'free', 3, 5, 50, 2, '{}', 0),
  ('pln-002', 'pro', 15, 50, 500, 20, '{}', 49),
  ('pln-003', 'enterprise', 999, 999, 99999, 999, '{}', 199);
