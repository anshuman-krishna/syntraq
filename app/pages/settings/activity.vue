<script setup lang="ts">
definePageMeta({ needs: 'audit:read' })
const { data, error, refresh } = useFetch('/api/audit', { server: false, lazy: true })
const search = ref('')
const list = computed(() => (data.value ?? []).filter(entry => `${entry.userName} ${entry.action}`.toLowerCase().includes(search.value.trim().toLowerCase())))
// {"name":"Truck 9","seats":2} reads better as "name Truck 9, seats 2"
const detail = (metadata: Record<string, unknown> | null) => Object.entries(metadata ?? {})
  .map(([key, value]) => `${key} ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join(', ')
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap gap-2">
      <input v-model="search" type="search" class="input max-w-60" placeholder="person or action" aria-label="filter activity">
      <a class="btn ml-auto text-ink" href="/api/export/audit" download>export csv</a>
    </div>
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <p v-if="!list.length" class="panel px-4 py-5 text-ink-2">
        {{ search ? 'nothing matches that' : 'nothing has been changed yet' }}
      </p>
      <div v-else class="panel overflow-x-auto" role="region" aria-label="activity" tabindex="0">
        <table class="grid-table min-w-[560px]">
          <thead>
            <tr>
              <th scope="col">
                when
              </th>
              <th scope="col">
                who
              </th>
              <th scope="col">
                what
              </th>
              <th scope="col">
                detail
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in list" :key="entry.id">
              <td class="whitespace-nowrap" :title="new Date(entry.createdAt).toLocaleString()">
                {{ ago(entry.createdAt) }}
              </td>
              <td class="whitespace-nowrap">
                {{ entry.userName }}
              </td>
              <td class="whitespace-nowrap">
                {{ entry.action }}
              </td>
              <td class="break-words text-ink-2">
                {{ detail(entry.metadata) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </LoadState>
  </div>
</template>
