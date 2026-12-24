import { createEventStream, setResponseHeader } from 'h3'
import { connect, connectionsOf } from '../services/live'
import { fail } from '../utils/fail'
import { defineRoute } from '../utils/route'
import { sessionUser } from '../utils/session'

const MAX_TABS = 8
const CHECK_EVERY = 25_000

export default defineRoute({ access: 'user' }, ({ event, user }) => {
  if (connectionsOf(user.id) >= MAX_TABS) fail(429, 'too many open tabs')
  const stream = createEventStream(event)
  setResponseHeader(event, 'X-Accel-Buffering', 'no')
  const close = () => {
    clearInterval(timer)
    disconnect()
    void stream.close()
  }
  const disconnect = connect({
    userId: user.id, userName: user.name, companyId: user.companyId, sessionId: user.sessionId, close,
    send: message => void stream.push(JSON.stringify(message)),
  })
  // for sessions and demos that run out by themselves. signing out and being switched off close the stream at once
  const timer = setInterval(() => {
    if (sessionUser(user.sessionId)) void stream.push({ event: 'ping', data: '' })
    else close()
  }, CHECK_EVERY)
  stream.onClosed(close)
  return stream.send()
})
