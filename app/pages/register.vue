<script setup lang="ts">
definePageMeta({ layout: 'plain' })
useHead({ title: 'set up a company' })
const { reload } = useViewer()
const form = reactive({ companyName: '', name: '', email: '', password: '' })
const { busy, error, field, save } = useSave()
const errorFor = (name: string) => field.value === name ? error.value : ''

async function submit() {
  if (!await save(() => $fetch('/api/auth/register', { method: 'POST', body: { ...form, timezone: browserTimezone() } }))) return
  await reload()
  await navigateTo('/today')
}
</script>

<template>
  <form class="flex flex-col gap-3" @submit.prevent="submit">
    <h1 class="text-xl">
      set up a company
    </h1>
    <p class="text-ink-2">
      you'll be its admin. crew and vehicles come next.
    </p>
    <TextField v-model="form.companyName" label="company" autocomplete="organization" required maxlength="100" autofocus :error="errorFor('companyName')" />
    <TextField v-model="form.name" label="your name" autocomplete="name" required maxlength="100" :error="errorFor('name')" />
    <TextField v-model="form.email" label="email" type="email" autocomplete="email" required :error="errorFor('email')" />
    <TextField v-model="form.password" label="password" type="password" autocomplete="new-password" required minlength="10" hint="at least 10 characters" :error="errorFor('password')" />
    <p v-if="error && !field" class="text-bad" role="alert">
      {{ error }}
    </p>
    <button class="btn btn-main" :disabled="busy">
      create the company
    </button>
    <p class="text-ink-2">
      already have a sign-in?
      <NuxtLink to="/login">
        use it
      </NuxtLink>
    </p>
  </form>
</template>
