export const USER_ROLES = ['admin', 'manager', 'operator'] as const
export type UserRole = typeof USER_ROLES[number]

// the least privileged role that may do each thing. anything a signed-in user can do
// regardless of role isn't listed.
const MINIMUM = {
  'roster:edit': 'manager',
  'crew:edit': 'manager',
  'fleet:edit': 'manager',
  'checklists:edit': 'manager',
  'approvals:resolve': 'manager',
  'reports:read': 'manager',
  'data:export': 'manager',
  'audit:read': 'admin',
  'team:manage': 'admin',
  'company:manage': 'admin',
  'billing:manage': 'admin',
  'integrations:manage': 'admin',
} as const satisfies Record<string, UserRole>

export type Permission = keyof typeof MINIMUM

const RANK: Record<UserRole, number> = { operator: 1, manager: 2, admin: 3 }

export function can(role: string, permission: Permission): boolean {
  return (RANK[role as UserRole] ?? 0) >= RANK[MINIMUM[permission]]
}
