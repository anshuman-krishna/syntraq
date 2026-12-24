export const EVENTS = {
  'shift.created': 'a shift is added',
  'shift.updated': 'a shift is changed',
  'shift.completed': 'a shift is completed',
  'shift.cancelled': 'a shift is cancelled',
  'employee.created': 'someone joins the crew',
  'employee.updated': 'a crew member is changed',
  'vehicle.status_changed': 'a vehicle changes status',
  'approval.created': 'a sign-off is requested',
  'approval.resolved': 'a sign-off is answered',
  'workflow.completed': 'a checklist is finished',
} as const

export type EventType = keyof typeof EVENTS
export const EVENT_TYPES = Object.keys(EVENTS) as EventType[]

export const NOTIFICATION_TYPES = {
  roster: 'changes to upcoming shifts',
  approval: 'sign-offs you asked for or have to answer',
  comment: 'replies on shifts you commented on',
  automation: 'rules someone set up to tell you things',
} as const

export type NotificationType = keyof typeof NOTIFICATION_TYPES

export const API_SCOPES = ['employees', 'shifts', 'vehicles', 'workflows'] as const
export type ApiScope = typeof API_SCOPES[number]

// what the live connection sends. clients refetch what a topic covers instead of
// trusting the message to carry the data.
export type LiveMessage =
  | { type: 'changed', topic: 'roster' | 'crew' | 'fleet' | 'checklists' | 'approvals' | 'comments' | 'notifications', by: string | null }
  | { type: 'message', message: { id: string, channelId: string, userId: string, userName: string, content: string, createdAt: string } }
  | { type: 'present', people: { id: string, name: string }[] }
