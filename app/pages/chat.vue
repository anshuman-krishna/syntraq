<script setup lang="ts">
import { formatDay, todayIn } from '#shared/time'
import { CHANNELS } from '#shared/schemas'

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

async function load() {
  loaded.value = false
  error.value = null
  const asked = channel.value
  try {
    const page = await $fetch('/api/messages', { query: { channelId: asked } })
    if (asked !== channel.value) return
    messages.value = page.messages
    more.value = page.more
    loaded.value = true
    await toEnd()
  } catch (cause) {
    error.value = cause
  }
}
async function loadOlder() {
  const before = new Date(messages.value[0]!.createdAt).getTime()
  const from = list.value!.scrollHeight
  const page = await $fetch('/api/messages', { query: { channelId: channel.value, before } }).catch(fail)
  if (!page) return
  messages.value = [...page.messages, ...messages.value]
  more.value = page.more
  await nextTick()
  list.value!.scrollTop = list.value!.scrollHeight - from
}
function add(message: Message) {
  if (message.channelId !== channel.value || messages.value.some(other => other.id === message.id)) return
  const { scrollTop = 0, scrollHeight = 0, clientHeight = 0 } = list.value ?? {}
  messages.value.push(message)
  // don't pull someone away from what they scrolled up to read
  if (message.userId === user.value?.id || scrollHeight - scrollTop - clientHeight < 80) void toEnd()
}
onLive((event) => {
  if (event.type === 'message') add(event.message)
})
onMounted(load)
watch(channel, load)

const text = ref('')
const sending = ref(false)
async function send() {
  const content = text.value.trim()
  if (!content || sending.value) return
  sending.value = true
  try {
    add(await $fetch<Message>('/api/messages', { method: 'POST', body: { channelId: channel.value, content } }))
    text.value = ''
  } catch (cause) {
    fail(cause)
  } finally {
    sending.value = false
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
        <div v-if="error" role="alert">
          {{ errorText(error) }} <button class="btn btn-text" @click="load">
            try again
          </button>
        </div>
        <p v-else-if="loaded && !messages.length" class="text-ink-2">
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
      </div>
      <form class="flex items-end gap-2 border-t border-line p-3" @submit.prevent="send">
        <textarea v-model="text" class="input resize-none" rows="1" :aria-label="`message to ${channel}`" :placeholder="`message ${channel}`" maxlength="2000" @keydown.enter="onEnter" />
        <button class="btn btn-main" :disabled="sending || !text.trim()">
          send
        </button>
      </form>
    </div>
  </div>
</template>
