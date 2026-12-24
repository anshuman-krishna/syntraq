<script setup lang="ts">
definePageMeta({ layout: 'plain' })
useHead({ title: 'forgot password' })
const email = ref('')
const sent = ref(false)
const { busy, error, save } = useSave()

async function submit() {
  sent.value = Boolean(await save(() => $fetch('/api/auth/password-reset/request', { method: 'POST', body: { email: email.value } })))
}
</script>

<template>
  <div v-if="sent">
    <h1 class="text-xl">
      check your mail
    </h1>
    <p class="mt-2 text-ink-2">
      if {{ email }} has an account, a link to choose a new password is on its way. it works for an hour.
    </p>
  </div>
  <form v-else class="flex flex-col gap-3" @submit.prevent="submit">
    <h1 class="text-xl">
      forgot your password?
    </h1>
    <TextField v-model="email" label="email" type="email" autocomplete="email" required autofocus :error="error" />
    <button class="btn btn-main" :disabled="busy">
      send me a link
    </button>
  </form>
</template>
