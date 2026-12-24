// a path from the address bar, if it leads somewhere on this site. asks the url parser, because
// a browser reads "/\evil.example" and even "/<tab>/evil.example" as another site
export function ownPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/')) return null
  try {
    return new URL(value, 'http://here').origin === 'http://here' ? value : null
  } catch {
    return null
  }
}
