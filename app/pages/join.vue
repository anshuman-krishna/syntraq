<script setup lang="ts">
definePageMeta({ layout: 'plain' })
useHead({ title: 'join' })
const { user, reload } = useViewer()
const token = ref('')
const invite = ref<{ email: string, companyName: string }>()
const form = reactive({ name: '', password: '' })
const { busy, error, save } = useSave()

onMounted(async () => {
  token.value = location.hash.slice(1)
  history.replaceState(history.state, '', location.pathname)
  if (!token.value) return error.value = 'the end of the link is missing'
  invite.value = await save(() => $fetch('/api/invites/lookup', { method: 'POST', body: { token: token.value } }))
})

async function submit() {
  if (!await save(() => $fetch('/api/invites/accept', { method: 'POST', body: { token: token.value, ...form } }))) return
  await reload()
  await navigateTo('/today')
}
</script>

<template>
  <form v-if="invite" class="flex flex-col gap-3" @submit.prevent="submit">
    <h1 class="text-xl">
      join {{ invite.companyName }}
    </h1>
    <p class="text-ink-2">
      you'll sign in as {{ invite.email }}.<template v-if="user">
        this signs {{ user.name }} out of this browser.
      </template>
    </p>
    <TextField v-model="form.name" label="your name" autocomplete="name" required maxlength="100" autofocus />
    <TextField v-model="form.password" label="password" type="password" autocomplete="new-password" required minlength="10" hint="at least 10 characters" :error="error" />
    <button class="btn btn-main" :disabled="busy">
      join
    </button>
  </form>
  <div v-else-if="error">
    <h1 class="text-xl">
      this invite doesn't work
    </h1>
    <p class="mt-2 text-ink-2">
      {{ error }}. open it from the email again, or ask whoever sent it for a new one.
    </p>
  </div>
  <p v-else class="text-ink-3" role="status">
    checking the invite
  </p>
</template>
