<script setup lang="ts">
import { formatDay, todayIn } from '#shared/time'
import { CHANNELS } from '#shared/channels'

useHead({ title: 'chat' })
interface Message {
  id: string
  channelId: string
  userId: string
  userName: string
  content: string
  createdAt: string
}
const { user } = useViewer()
const { fail } = useToast()
const channel = ref<typeof CHANNELS[number]>('dispatch')
const messages = ref<Message[]>([])
const more = ref(false)
const loaded = ref(false)
const error = shallowRef<unknown>(null)
const list = useTemplateRef('list')
const toEnd = () => nextTick(() => list.value?.scrollTo({ top: list.value.scrollHeight }))

// pages, live messages and the reply to your own can overlap, and don't always come in order
function merge(found: Message[]) {
  const all = new Map([...messages.value, ...found].map(message => [message.id, message]))
  messages.value = [...all.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
async function load() {
  loaded.value = more.value = false
  error.value = null
  messages.value = []
  const asked = channel.value
  try {
    const page = await $fetch('/api/messages', { query: { channelId: asked } })
    if (asked !== channel.value) return
    merge(page.messages)
    more.value = page.more
    loaded.value = true
    await toEnd()
  } catch (cause) {
    if (asked === channel.value) error.value = cause
  }
}
async function loadOlder() {
  const before = new Date(messages.value[0]!.createdAt).getTime()
  const from = list.value!.scrollHeight
  const page = await $fetch('/api/messages', { query: { channelId: channel.value, before } }).catch(fail)
  if (!page) return
  merge(page.messages)
  more.value = page.more
  await nextTick()
  list.value!.scrollTop = list.value!.scrollHeight - from
}
function add(found: Message[]) {
  const here = found.filter(message => message.channelId === channel.value)
  if (here.length === 0) return
  const { scrollTop = 0, scrollHeight = 0, clientHeight = 0 } = list.value ?? {}
  merge(here)
  // don't pull someone away from what they scrolled up to read
  if (here.at(-1)!.userId === user.value?.id || scrollHeight - scrollTop - clientHeight < 80) void toEnd()
}
async function catchUp() {
  const asked = channel.value
  const page = await $fetch('/api/messages', { query: { channelId: asked } }).catch((cause: unknown) => {
    if (asked === channel.value) error.value = cause
  })
  if (!page || asked !== channel.value) return
  error.value = null
  // with a whole page missed, what's on screen doesn't join up with it any more
  if (page.more && !page.messages.some(message => messages.value.some(other => other.id === message.id))) {
    messages.value = []
    more.value = true
  }
  add(page.messages)
}
onLive((event) => {
  if (event.type === 'message') add([event.message])
  else if (event.type === 'missed') void catchUp()
})
onMounted(load)
watch(channel, load)

const text = ref('')
// on their way, one after the other so they arrive in the order they were written
const unsent = ref<{ channelId: string, content: string }[]>([])
async function send() {
  const content = text.value.trim()
  if (!content) return
  text.value = ''
  unsent.value.push({ channelId: channel.value, content })
  void toEnd()
  if (unsent.value.length > 1) return
  while (unsent.value[0]) {
    try {
      add([await $fetch<Message>('/api/messages', { method: 'POST', body: unsent.value[0] })])
      unsent.value.shift()
    } catch (cause) {
      text.value = putBack(unsent.value.map(message => message.content).join('\n'), text.value, '\n')
      unsent.value = []
      fail(cause)
    }
  }
}
function onEnter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing) return
  event.preventDefault()
  void send()
}

const zone = computed(() => user.value?.timezone ?? 'UTC')
const dayOf = (message: Message) => todayIn(zone.value, new Date(message.createdAt))
const timeOf = (message: Message) => new Date(message.createdAt).toLocaleTimeString('en-GB', { timeZone: zone.value, hour: '2-digit', minute: '2-digit' })
const sameRun = (index: number) => {
  const [previous, current] = [messages.value[index - 1], messages.value[index]!]
  return previous?.userId === current.userId && dayOf(previous) === dayOf(current)
    && Date.parse(current.createdAt) - Date.parse(previous.createdAt) < 300_000
}
</script>

<template>
  <div class="flex h-[calc(100dvh-150px)] max-w-3xl flex-col md:h-[calc(100dvh-100px)]">
    <PageHead title="chat">
      <div class="flex" role="group" aria-label="channel">
        <button v-for="name in CHANNELS" :key="name" class="btn -ml-px rounded-none first:ml-0 first:rounded-l last:rounded-r" :aria-pressed="name === channel" @click="channel = name">
          {{ name }}
        </button>
      </div>
    </PageHead>
    <div class="panel flex min-h-0 flex-1 flex-col">
      <div ref="list" class="flex-1 overflow-y-auto px-4 py-3" role="log" :aria-label="channel" tabindex="0">
        <LoadState :pending="!loaded" :error="error" @retry="loaded ? catchUp() : load()">
          <p v-if="!messages.length" class="text-ink-2">
            nobody has written in {{ channel }} yet
          </p>
          <button v-if="more" class="btn btn-text px-0" @click="loadOlder">
            older messages
          </button>
          <template v-for="(message, index) in messages" :key="message.id">
            <p v-if="index === 0 || dayOf(messages[index - 1]!) !== dayOf(message)" class="label mb-1 mt-4 border-b border-line pb-1 first:mt-0">
              {{ formatDay(dayOf(message)) }}
            </p>
            <p v-if="!sameRun(index)" class="mt-2.5">
              <span class="font-semibold">{{ message.userName }}</span> <time class="note" :datetime="message.createdAt">{{ timeOf(message) }}</time>
            </p>
            <p class="whitespace-pre-line break-words">
              {{ message.content }}
            </p>
          </template>
          <p v-for="(message, index) in unsent.filter(message => message.channelId === channel)" :key="index" class="whitespace-pre-line break-words text-ink-3">
            {{ message.content }}
          </p>
        </LoadState>
      </div>
      <form class="flex items-end gap-2 border-t border-line p-3" @submit.prevent="send">
        <textarea v-model="text" class="input resize-none" rows="1" :aria-label="`message to ${channel}`" :placeholder="`message ${channel}`" maxlength="2000" @keydown.enter="onEnter" />
        <button class="btn btn-main" :disabled="!text.trim()">
          send
        </button>
      </form>
    </div>
  </div>
</template>
