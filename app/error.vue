<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const words = computed(() => {
  const status = props.error.statusCode ?? 500
  if (status === 404) return { title: 'there\'s no page here', more: 'the link may be old, or the page may have moved.' }
  if (status === 429) return { title: 'that was a lot of tries', more: 'wait a few minutes, then try again.' }
  if (status < 500) return { title: 'that didn\'t work', more: 'part of the link may be missing, or you may be signed out.' }
  return { title: 'something broke on our side', more: 'it has been logged. trying again often works.' }
})
</script>

<template>
  <main class="mx-auto max-w-md px-5 py-24">
    <h1 class="text-xl">
      {{ words.title }}
    </h1>
    <p class="mt-2 text-ink-2">
      {{ words.more }}
    </p>
    <button class="btn mt-5" @click="clearError({ redirect: '/' })">
      go to the start
    </button>
  </main>
</template>
