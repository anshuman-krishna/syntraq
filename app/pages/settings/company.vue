<script setup lang="ts">
definePageMeta({ needs: 'company:manage' })
const { reload } = useViewer()
const { show } = useToast()
const { data, error, refresh } = useFetch('/api/company', { server: false, lazy: true })
const form = reactive({ name: '', timezone: '', minRestHours: 0, maxWeekHours: 0 })
watch(data, value => value && Object.assign(form, value), { immediate: true })
const { busy, error: saveError, save } = useSave()
const zones = computed(() => [...new Set([form.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].filter(Boolean).map(value => ({ value, label: value.replaceAll('_', ' ') })))

async function submit() {
  if (!await save(() => $fetch('/api/company', { method: 'PATCH', body: form }))) return
  await reload()
  show('saved')
}
</script>

<template>
  <LoadState :pending="!data" :error="error" @retry="refresh()">
    <form @submit.prevent="submit">
      <SettingsBlock title="company">
        <div class="flex max-w-md flex-col gap-3">
          <TextField v-model="form.name" label="name" required maxlength="100" />
          <ClientOnly><SelectField v-model="form.timezone" label="time zone" :options="zones" hint="decides what today is, and when a shift is late" /></ClientOnly>
        </div>
      </SettingsBlock>
      <SettingsBlock title="roster rules" about="shifts outside these can still be saved, with a warning">
        <div class="grid max-w-md grid-cols-2 gap-3">
          <TextField v-model.number="form.minRestHours" label="hours off between shifts" type="number" min="0" max="24" required />
          <TextField v-model.number="form.maxWeekHours" label="hours in a week, at most" type="number" min="1" max="168" required />
        </div>
        <p v-if="saveError" class="mt-4 text-bad" role="alert">
          {{ saveError }}
        </p>
        <button class="btn btn-main mt-4" :disabled="busy">
          save
        </button>
      </SettingsBlock>
    </form>
  </LoadState>
</template>
