<script setup lang="ts">
// what a page shows until it has something to show. after that it stays, also when asking again fails
const { pending, error } = defineProps<{ pending: boolean, error: unknown }>()
const emit = defineEmits<{ retry: [] }>()

// a weak signal or a server that restarts is over in seconds, so it asks again by itself
watch(() => error, (cause, _, onCleanup) => {
  const status = cause ? errorStatus(cause) ?? 503 : 200
  if (status !== 429 && status < 500) return
  const timer = setTimeout(() => emit('retry'), 5000)
  onCleanup(() => clearTimeout(timer))
})
watch(() => Boolean(error) && !pending, now => outOfDate.page = now)
onBeforeUnmount(() => outOfDate.page = false)
</script>

<template>
  <div v-if="pending && error" class="panel border-bad px-5 py-6" role="alert">
    <p>{{ errorText(error) }}</p>
    <button class="btn mt-3" @click="$emit('retry')">
      try again
    </button>
  </div>
  <p v-else-if="pending" class="py-6 text-ink-3" role="status">
    loading
  </p>
  <slot v-else />
</template>
