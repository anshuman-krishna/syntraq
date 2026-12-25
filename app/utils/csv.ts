import type { HoursRow } from '#shared/hours'

type Cell = string | number

// a name that begins like a formula would be run by whatever opens the file
const cell = (value: Cell) => typeof value === 'string' ? `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"` : value
export const toCsv = (rows: readonly (readonly Cell[])[]) => rows.map(row => row.map(cell).join(',')).join('\r\n')

export const hoursCsv = (rows: readonly Omit<HoursRow, 'id'>[]) =>
  toCsv([['name', 'role', 'shifts', 'rostered', 'worked', 'nights', 'weekend days'], ...rows.map(row => [row.name, row.role, row.shifts, row.rostered, row.worked, row.nights, row.weekends])])

export function saveFile(name: string, text: string, type = 'text/csv') {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name })
  link.click()
  URL.revokeObjectURL(link.href)
}
