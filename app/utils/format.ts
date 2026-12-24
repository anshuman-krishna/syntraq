export function ago(value: string | Date, now = Date.now()): string {
  const minutes = Math.round((now - new Date(value).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days < 30 ? `${days} d ago` : new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export const money = (cents: number) => (cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`

// text that couldn't be sent goes back in front of what has been typed since
export const putBack = (unsent: string, typed: string, gap = ' ') => typed ? `${unsent}${gap}${typed}` : unsent

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}
