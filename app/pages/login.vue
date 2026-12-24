<script setup lang="ts">
definePageMeta({ layout: 'plain' })
useHead({ title: 'sign in' })
const { has, reload } = useViewer()
const route = useRoute()

const form = reactive({ email: '', password: '' })
const code = ref('')
const step = ref<'password' | 'code'>(route.query.step === 'code' ? 'code' : 'password')
const { busy, error, save } = useSave()
if (typeof route.query.error === 'string') error.value = route.query.error

// only paths on this site, or a crafted link could send people elsewhere after signing in
const next = computed(() => {
  const path = route.query.next
  return typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : '/today'
})

async function enter() {
  await reload()
  await navigateTo(next.value)
}
async function signIn() {
  const reply = await save(() => $fetch('/api/auth/login', { method: 'POST', body: form }))
  if (reply?.code) step.value = 'code'
  else if (reply) await enter()
}
async function sendCode() {
  if (await save(() => $fetch('/api/auth/code', { method: 'POST', body: { code: code.value } }))) await enter()
}
</script>

<template>
  <div>
    <form v-if="step === 'password'" class="flex flex-col gap-3" @submit.prevent="signIn">
      <h1 class="text-xl">
        sign in
      </h1>
      <TextField v-model="form.email" label="email" type="email" autocomplete="email" required autofocus />
      <TextField v-model="form.password" label="password" type="password" autocomplete="current-password" required />
      <p v-if="error" class="text-bad" role="alert">
        {{ error }}
      </p>
      <button class="btn btn-main" :disabled="busy">
        sign in
      </button>
      <template v-if="has.providers.length">
        <a v-for="provider in has.providers" :key="provider" class="btn text-ink" :href="`/api/auth/oauth/${provider}`">sign in with {{ provider }}</a>
      </template>
      <p class="mt-2">
        <NuxtLink to="/forgot-password">
          forgot your password?
        </NuxtLink>
      </p>
      <p class="-mt-2 text-ink-2">
        no company here yet?
        <NuxtLink to="/register">
          set one up
        </NuxtLink>
      </p>
    </form>
    <form v-else class="flex flex-col gap-3" @submit.prevent="sendCode">
      <h1 class="text-xl">
        one more step
      </h1>
      <TextField v-model="code" label="code from your authenticator app" autocomplete="one-time-code" hint="or one of your recovery codes" required autofocus :error="error" />
      <button class="btn btn-main" :disabled="busy">
        continue
      </button>
      <button type="button" class="btn-text self-start" @click="step = 'password'; error = ''">
        start again
      </button>
    </form>
  </div>
</template>
