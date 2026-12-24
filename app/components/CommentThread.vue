<script setup lang="ts">
const { shiftId } = defineProps<{ shiftId: string }>()
const { data, refresh } = useLoad('/api/comments', { query: { shiftId } })
refreshOn(['comments'], refresh)
const text = ref('')
const { busy, error, save } = useSave(() => 'your comment')
const { fail } = useToast()

async function post() {
  const content = text.value
  text.value = ''
  if (await save(() => $fetch('/api/comments', { method: 'POST', body: { shiftId, content } }))) return refresh()
  text.value = putBack(content, text.value)
}
async function resolve(id: string, resolved: boolean) {
  await $fetch(`/api/comments/${id}`, { method: 'PATCH', body: { resolved } }).catch(fail)
  await refresh()
}
</script>

<template>
  <div>
    <p v-if="data && !data.length" class="mb-2 text-ink-2">
      nobody has said anything about this shift.
    </p>
    <ul>
      <li v-for="comment in data" :key="comment.id" class="mb-2" :class="comment.resolved && 'text-ink-3'">
        <span class="font-medium">{{ comment.userName }}</span> <span class="note">{{ ago(comment.createdAt) }}</span>
        <p class="break-words" :class="comment.resolved && 'line-through'">
          {{ comment.content }}
        </p>
        <button class="text-[13px] text-accent" @click="resolve(comment.id, !comment.resolved)">
          {{ comment.resolved ? 'open again' : 'mark as sorted' }}
        </button>
      </li>
    </ul>
    <form class="flex gap-2" @submit.prevent="post">
      <input v-model="text" class="input" aria-label="comment" placeholder="write a comment" maxlength="1000" required>
      <button class="btn" :disabled="busy">
        send
      </button>
    </form>
    <p v-if="error" class="mt-1 text-bad" role="alert">
      {{ error }}
    </p>
  </div>
</template>
