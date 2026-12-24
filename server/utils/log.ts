type Fields = Record<string, unknown>

function write(level: 'info' | 'warn' | 'error', message: string, fields: Fields = {}) {
  const line = process.env.NODE_ENV === 'production'
    ? JSON.stringify({ time: new Date().toISOString(), level, message, ...fields })
    : `${level} ${message}${Object.keys(fields).length ? ` ${JSON.stringify(fields)}` : ''}`
  // eslint-disable-next-line no-console
  console[level](line)
}

export const log = {
  info: (message: string, fields?: Fields) => write('info', message, fields),
  warn: (message: string, fields?: Fields) => write('warn', message, fields),
  error: (message: string, fields?: Fields) => write('error', message, fields),
}
