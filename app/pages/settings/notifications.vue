<script setup lang="ts">
import { NOTIFICATION_TYPES, type NotificationType } from '#shared/events'

const { data, error, refresh } = useFetch('/api/notifications/preferences', { server: false, lazy: true })
const { fail } = useToast()
async function toggle(type: NotificationType, on: boolean) {
  await $fetch('/api/notifications/preferences', { method: 'PATCH', body: { [type]: on } }).catch(fail)
  await refresh()
}
</script>

<template>
  <SettingsBlock title="tell me about" about="these go to your inbox here, not to email">
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <label v-for="(text, type) in NOTIFICATION_TYPES" :key="type" class="flex items-center gap-2 py-1.5">
        <input type="checkbox" :checked="data![type]" @change="toggle(type, ($event.target as HTMLInputElement).checked)"> {{ text }}
      </label>
    </LoadState>
  </SettingsBlock>
</template>
