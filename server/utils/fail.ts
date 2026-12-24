import { createError } from 'h3'

// throws an error whose message is meant for the person who made the request
export function fail(statusCode: number, message: string, data?: Record<string, unknown>): never {
  throw createError({ statusCode, message, ...(data ? { data } : {}) })
}
