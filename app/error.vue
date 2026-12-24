<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error.statusCode === 404)
</script>

<template>
  <main class="mx-auto max-w-md px-5 py-24">
    <h1 class="text-xl">
      {{ missing ? 'there\'s no page here' : 'something broke on our side' }}
    </h1>
    <p class="mt-2 text-ink-2">
      {{ missing ? 'the link may be old, or the page may have moved.' : 'it has been logged. trying again often works.' }}
    </p>
    <button class="btn mt-5" @click="clearError({ redirect: '/' })">
      go to the start
    </button>
  </main>
</template>
