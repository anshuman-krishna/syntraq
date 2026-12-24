// dates are 'YYYY-MM-DD' and times are 'HH:MM', both on the company's wall clock.
// spans are minutes since 1970-01-01 on that same wall clock, so a night shift that
// crosses a daylight saving change is counted an hour long or short.

const DAY = 1440

export function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

export function fromMinutes(minutes: number): string {
  const wrapped = ((minutes % DAY) + DAY) % DAY
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

export function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000)
}

export function addDays(date: string, days: number): string {
  return new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from)
}

// 0 = sunday, as in Date
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

export function weekStart(date: string): string {
  return addDays(date, -((weekday(date) + 6) % 7))
}

export function todayIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

export function minutesNowIn(timezone: string, now = new Date()): number {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now)
  return dayNumber(todayIn(timezone, now)) * DAY + toMinutes(time)
}

interface Times {
  date: string
  startTime: string
  endTime: string
}

export function span({ date, startTime, endTime }: Times): { start: number, end: number } {
  const base = dayNumber(date) * DAY
  const start = base + toMinutes(startTime)
  const end = base + toMinutes(endTime)
  return { start, end: end <= start ? end + DAY : end }
}

export function shiftHours(shift: Times): number {
  const { start, end } = span(shift)
  return (end - start) / 60
}

export function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

export function formatHours(hours: number): string {
  return `${Math.round(hours * 100) / 100} h`
}
