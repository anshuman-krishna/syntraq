import type { LiveMessage } from '#shared/events'

type Topic = Extract<LiveMessage, { type: 'changed' }>['topic']
// 'missed' is said here: the connection was gone for a while, and so is what was sent meanwhile
type Heard = LiveMessage | { type: 'missed' }

// the server says something every 25 seconds, so this much silence means nobody is there
const SILENCE = 70_000
const RETRY = 5_000

// why what's on screen may be old: nobody can tell us about changes, or asking again failed
export const outOfDate = reactive({ live: false, page: false })

const listeners = new Set<(message: Heard) => void>()
let source: EventSource | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let missed = false

function tell(message: Heard) {
  for (const listener of listeners) listener(message)
}

export function connectLive(onRefused: () => void) {
  source?.close()
  const stream = source = new EventSource('/api/live')
  const again = (wait: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      missed = outOfDate.live = true
      connectLive(onRefused)
    }, wait)
  }
  const heard = () => again(SILENCE)
  heard()
  stream.addEventListener('ping', heard)
  stream.onopen = () => {
    heard()
    if (missed) tell({ type: 'missed' })
    missed = outOfDate.live = false
  }
  stream.onmessage = (event: MessageEvent<string>) => {
    heard()
    tell(JSON.parse(event.data) as LiveMessage)
  }
  // the browser tries again by itself, unless the answer wasn't a stream: signed out, or a
  // proxy in front of a server that is restarting
  stream.onerror = () => {
    missed = outOfDate.live = true
    if (stream.readyState !== EventSource.CLOSED) return
    again(RETRY)
    onRefused()
  }
}

export function disconnectLive() {
  clearTimeout(timer)
  source?.close()
  source = undefined
  missed = outOfDate.live = false
}

export function onLive(listener: (message: Heard) => void) {
  onMounted(() => listeners.add(listener))
  onBeforeUnmount(() => listeners.delete(listener))
}

// runs refresh when someone changes one of these, bunching up bursts
export function refreshOn(topics: Topic[], refresh: () => unknown) {
  let timer: ReturnType<typeof setTimeout> | undefined
  onLive((message) => {
    if (message.type !== 'missed' && (message.type !== 'changed' || !topics.includes(message.topic))) return
    clearTimeout(timer)
    timer = setTimeout(() => void refresh(), 150)
  })
  onBeforeUnmount(() => clearTimeout(timer))
}
