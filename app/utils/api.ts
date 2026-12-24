interface ApiError {
  statusCode?: number
  data?: { message?: string, data?: Record<string, unknown> }
}

// the server writes its error messages for people, so they can be shown as they are
export function errorText(error: unknown): string {
  const { statusCode, data } = error as ApiError
  if (statusCode === undefined) return 'no connection. nothing was saved'
  return data?.message || 'that didn\'t work. try again'
}

export function errorData(error: unknown): Record<string, unknown> {
  return (error as ApiError).data?.data ?? {}
}

export function errorStatus(error: unknown): number | undefined {
  return (error as ApiError).statusCode
}
