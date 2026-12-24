<script setup lang="ts">
const emit = defineEmits<{ close: [] }>()
const turns = ref<{ role: 'user' | 'assistant', content: string }[]>([])
const question = ref('')
const { busy, error, save } = useSave()
const end = useTemplateRef('end')
const toEnd = () => nextTick(() => end.value?.scrollIntoView({ block: 'end' }))

async function ask() {
  const content = question.value.trim()
  if (!content || busy.value) return
  question.value = ''
  turns.value.push({ role: 'user', content })
  void toEnd()
  const reply = await save(() => $fetch('/api/assistant', { method: 'POST', body: { messages: turns.value.slice(-11) } }))
  if (reply) turns.value.push({ role: 'assistant', content: reply.answer })
  else {
    turns.value.pop()
    question.value = putBack(content, question.value)
  }
  void toEnd()
}
</script>

<template>
  <aside class="panel fixed inset-x-3 bottom-16 z-40 flex max-h-[70dvh] flex-col border-line-strong md:inset-x-auto md:bottom-4 md:right-4 md:w-96" aria-label="ask about the roster" @keydown.esc="emit('close')">
    <div class="flex items-center border-b border-line px-3 py-2">
      <h2 class="mr-auto text-[14px]">
        ask about the roster
      </h2>
      <button class="px-1 text-lg leading-none" aria-label="close" @click="emit('close')">
        ×
      </button>
    </div>
    <div class="flex-1 overflow-y-auto px-3 py-3">
      <p v-if="turns.length === 0" class="text-ink-2">
        a language model reads the next two weeks of shifts and answers. it can't change anything, and it can be wrong, so check before you act on it.
      </p>
      <div v-for="(turn, index) in turns" :key="index" class="mb-3 whitespace-pre-line" :class="turn.role === 'user' && 'font-semibold'">
        {{ turn.content }}
      </div>
      <div ref="end" />
    </div>
    <form class="border-t border-line p-3" @submit.prevent="ask">
      <p v-if="error" class="mb-2 text-bad" role="alert">
        {{ error }}
      </p>
      <div class="flex gap-2">
        <input v-model="question" class="input" aria-label="question" placeholder="who is free on friday night?" maxlength="500" autofocus>
        <button class="btn btn-main" :disabled="busy || !question.trim()">
          {{ busy ? 'reading' : 'ask' }}
        </button>
      </div>
    </form>
  </aside>
</template>
