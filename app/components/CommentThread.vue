<script setup lang="ts">
const { entityType, entityId } = defineProps<{ entityType: 'shift' | 'vehicle', entityId: string }>()
const { data, refresh } = useFetch('/api/comments', { query: { entityType, entityId }, server: false, lazy: true })
refreshOn(['comments'], refresh)
const text = ref('')
const { busy, error, save } = useSave()
const { fail } = useToast()

async function post() {
  if (!await save(() => $fetch('/api/comments', { method: 'POST', body: { entityType, entityId, content: text.value } }))) return
  text.value = ''
  await refresh()
}
async function resolve(id: string, resolved: boolean) {
  await $fetch(`/api/comments/${id}`, { method: 'PATCH', body: { resolved } }).catch(fail)
  await refresh()
}
</script>

<template>
  <div>
    <p v-if="data && !data.length" class="mb-2 text-ink-2">
      nobody has said anything about this {{ entityType }}.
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
