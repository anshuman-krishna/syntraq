import type { LiveMessage } from '../../shared/events'

interface Connection {
  userId: string
  userName: string
  companyId: string
  sessionId: string
  send: (message: LiveMessage) => void
  close: () => void
}

// connections held by this process. running more than one instance would need a shared
// channel between them.
const connections = new Set<Connection>()

function announce(companyId: string) {
  const people = new Map([...connections].filter(c => c.companyId === companyId).map(c => [c.userId, c.userName]))
  broadcast(companyId, { type: 'present', people: [...people].map(([id, name]) => ({ id, name })) })
}

export function broadcast(companyId: string, message: LiveMessage) {
  for (const connection of connections) {
    if (connection.companyId === companyId) connection.send(message)
  }
}

export function connectionsOf(userId: string): number {
  return [...connections].filter(connection => connection.userId === userId).length
}

// a stream is let in once, when it opens, so whatever ends a session has to end its streams
export function closeStreams(ended: (connection: Connection) => boolean) {
  for (const connection of connections) {
    if (ended(connection)) connection.close()
  }
}

export function connect(connection: Connection): () => void {
  connections.add(connection)
  announce(connection.companyId)
  return () => {
    if (connections.delete(connection)) announce(connection.companyId)
  }
}
