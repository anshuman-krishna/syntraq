import { log } from '../utils/log'
import type { EventType } from '../../shared/events'
import { runAutomations } from './automations'
import { deliver } from './webhooks'

export type EventData = Record<string, string | number | boolean | null>

// call this after the change is committed. what listens to it can fail without
// taking the change down with it.
export function emit(companyId: string, type: EventType, data: EventData) {
  try {
    runAutomations(companyId, type, data)
    deliver(companyId, type, data)
  } catch (error) {
    log.error('event handling failed', { type, reason: (error as Error).message })
  }
}
