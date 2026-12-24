<script setup lang="ts">
import type { CrewRole, ShiftStatus } from '#shared/roster'

interface Filters {
  search?: string | undefined
  role?: CrewRole | undefined
  status?: ShiftStatus | undefined
  rows?: RowsBy | undefined
  conflictsOnly?: boolean | undefined
}
const filters = defineModel<Filters>({ required: true })
const { fail, show } = useToast()
const { data: views, refresh } = useFetch<{ id: string, name: string, filters: Filters }[]>('/api/saved-views', { server: false, lazy: true })
const naming = ref(false)
const name = ref('')
const picked = ref('')

function pick(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'save') naming.value = true
  else if (value === 'remove') void remove()
  else {
    picked.value = value
    filters.value = views.value?.find(view => view.id === value)?.filters ?? {}
  }
  void nextTick(() => (event.target as HTMLSelectElement).value = picked.value)
}
async function save() {
  try {
    const view = await $fetch<{ id: string }>('/api/saved-views', { method: 'POST', body: { name: name.value, filters: filters.value } })
    await refresh()
    picked.value = view.id
    naming.value = false
    name.value = ''
  } catch (error) {
    fail(error)
  }
}
async function remove() {
  await $fetch(`/api/saved-views/${picked.value}`, { method: 'DELETE' }).catch(fail)
  picked.value = ''
  await refresh()
  show('view removed')
}
</script>

<template>
  <div>
    <form v-if="naming" class="flex gap-1" @submit.prevent="save">
      <input v-model="name" class="input w-36" aria-label="name for this view" placeholder="name this view" maxlength="60" required autofocus @keydown.esc="naming = false">
      <button class="btn">
        save
      </button>
    </form>
    <select v-else class="input w-auto" aria-label="saved views" :value="picked" @change="pick">
      <option value="">
        all shifts
      </option>
      <option v-for="view in views" :key="view.id" :value="view.id">
        {{ view.name }}
      </option>
      <option value="save">
        save these filters…
      </option>
      <option v-if="picked" value="remove">
        remove this view
      </option>
    </select>
  </div>
</template>
