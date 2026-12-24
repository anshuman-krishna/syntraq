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
  const disconnect = connect({
    userId: user.id, userName: user.name, companyId: user.companyId, send: message => void stream.push(JSON.stringify(message)),
  })
  // the stream outlives the request that was authorised, so ask again while it's open
  const timer = setInterval(() => {
    if (sessionUser(user.sessionId)) void stream.push({ event: 'ping', data: '' })
    else void stream.close()
  }, CHECK_EVERY)
  stream.onClosed(async () => {
    clearInterval(timer)
    disconnect()
    await stream.close()
  })
  return stream.send()
})
