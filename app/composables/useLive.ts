import type { LiveMessage } from '#shared/events'

type Topic = Extract<LiveMessage, { type: 'changed' }>['topic']

const listeners = new Set<(message: LiveMessage) => void>()
let source: EventSource | undefined

export function connectLive(onDrop: () => void) {
  if (source) return
  source = new EventSource('/api/live')
  source.onmessage = (event: MessageEvent<string>) => {
    const message = JSON.parse(event.data) as LiveMessage
    for (const listener of listeners) listener(message)
  }
  // the browser reconnects by itself unless the server said no, which means signed out
  source.onerror = () => {
    if (source?.readyState !== EventSource.CLOSED) return
    source = undefined
    onDrop()
  }
}

export function disconnectLive() {
  source?.close()
  source = undefined
}

export function onLive(listener: (message: LiveMessage) => void) {
  onMounted(() => listeners.add(listener))
  onBeforeUnmount(() => listeners.delete(listener))
}

// runs refresh when someone changes one of these, bunching up bursts
export function refreshOn(topics: Topic[], refresh: () => unknown) {
  let timer: ReturnType<typeof setTimeout> | undefined
  onLive((message) => {
    if (message.type !== 'changed' || !topics.includes(message.topic)) return
    clearTimeout(timer)
    timer = setTimeout(() => void refresh(), 150)
  })
  onBeforeUnmount(() => clearTimeout(timer))
}
