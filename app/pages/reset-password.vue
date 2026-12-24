<script setup lang="ts">
definePageMeta({ layout: 'plain' })
useHead({ title: 'choose a new password' })
const token = ref('')
const password = ref('')
const { busy, error, save } = useSave()
const { show } = useToast()

onMounted(() => {
  token.value = location.hash.slice(1)
  // out of the address bar and the history
  history.replaceState(history.state, '', location.pathname)
})

async function submit() {
  if (!await save(() => $fetch('/api/auth/password-reset/confirm', { method: 'POST', body: { token: token.value, password: password.value } }))) return
  show('password changed. sign in with the new one')
  await navigateTo('/login')
}
</script>

<template>
  <form class="flex flex-col gap-3" @submit.prevent="submit">
    <h1 class="text-xl">
      choose a new password
    </h1>
    <TextField v-model="password" label="new password" type="password" autocomplete="new-password" required minlength="10" hint="at least 10 characters" autofocus :error="error" />
    <button class="btn btn-main" :disabled="busy">
      save it
    </button>
  </form>
</template>
