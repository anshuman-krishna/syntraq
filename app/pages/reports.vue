<script setup lang="ts">
import { addDays, formatDay, todayIn, weekStart } from '#shared/time'

definePageMeta({ needs: 'reports:read' })
useHead({ title: 'hours' })
const { user, may } = useViewer()
const monday = weekStart(todayIn(user.value?.timezone ?? 'UTC'))
const range = reactive({ from: addDays(monday, -7), to: addDays(monday, 6) })
const presets = [
  { label: 'last week', from: addDays(monday, -7), to: addDays(monday, -1) },
  { label: 'this week', from: monday, to: addDays(monday, 6) },
  { label: 'both', from: addDays(monday, -7), to: addDays(monday, 6) },
  { label: 'last four weeks', from: addDays(monday, -28), to: addDays(monday, -1) },
]
// not useLoad: one range's hours must not stay on screen under the next one's dates
const { data, error, refresh } = useFetch('/api/reports/hours', { query: range, server: false, lazy: true })
refreshOn(['roster'], refresh)

const h = (value: number) => (Math.round(value * 10) / 10).toLocaleString()
const total = computed(() => (data.value?.perCrew ?? []).reduce((sum, row) => ({
  rostered: sum.rostered + row.rostered, worked: sum.worked + row.worked, shifts: sum.shifts + row.shifts,
}), { rostered: 0, worked: 0, shifts: 0 }))
const most = computed(() => Math.max(1, ...(data.value?.perCrew ?? []).map(row => row.rostered)))

function csv() {
  const cell = (value: string | number) => typeof value === 'string' ? `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"` : value
  const rows = [['name', 'role', 'shifts', 'rostered', 'worked', 'nights', 'weekend days'], ...(data.value?.perCrew ?? []).map(r => [r.name, r.role, r.shifts, r.rostered, r.worked, r.nights, r.weekends])]
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([rows.map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })),
    download: `hours-${range.from}-to-${range.to}.csv`,
  })
  link.click()
  URL.revokeObjectURL(link.href)
}
</script>

<template>
  <div class="max-w-5xl">
    <PageHead title="hours" :sub="`${formatDay(range.from)} to ${formatDay(range.to)}`">
      <button v-if="may('data:export')" class="btn" :disabled="!data?.perCrew.length" @click="csv">
        export csv
      </button>
    </PageHead>
    <div class="mb-4 flex flex-wrap items-end gap-2">
      <button v-for="preset in presets" :key="preset.label" class="btn" :aria-pressed="preset.from === range.from && preset.to === range.to" @click="Object.assign(range, { from: preset.from, to: preset.to })">
        {{ preset.label }}
      </button>
      <label class="flex items-center gap-1.5 md:ml-auto"><span class="label">from</span><input v-model.lazy="range.from" type="date" class="input w-auto" required></label>
      <label class="flex items-center gap-1.5"><span class="label">to</span><input v-model.lazy="range.to" type="date" class="input w-auto" required></label>
    </div>
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <EmptyNote v-if="!data!.perCrew.length" title="no shifts in these dates">
        pick other dates, or put someone on the roster first.
      </EmptyNote>
      <template v-else>
        <p class="mb-3">
          {{ h(total.rostered) }} hours rostered over {{ plural(total.shifts, 'shift') }}, {{ h(total.worked) }} of them worked.
          <span class="text-ink-2">cancelled shifts aren't counted, and worked means the shift was marked finished.</span>
        </p>
        <div class="panel overflow-x-auto" role="region" aria-label="hours per person" tabindex="0">
          <table class="grid-table md:min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">
                  who
                </th>
                <th scope="col" class="hidden w-1/3 md:table-cell">
                  worked, out of rostered
                </th>
                <th scope="col" class="text-right!">
                  rostered
                </th>
                <th scope="col" class="text-right!">
                  worked
                </th>
                <th scope="col" class="hidden text-right! md:table-cell">
                  shifts
                </th>
                <th scope="col" class="text-right!">
                  nights
                </th>
                <th scope="col" class="text-right!">
                  weekend
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data!.perCrew" :key="row.id">
                <td class="md:whitespace-nowrap">
                  {{ row.name }} <span class="note hidden md:inline">{{ row.role }}</span>
                </td>
                <td class="hidden align-middle! md:table-cell">
                  <span class="relative block h-2.5 bg-sunken" aria-hidden="true">
                    <span class="absolute inset-y-0 left-0 bg-line-strong" :style="{ width: `${row.rostered / most * 100}%` }" />
                    <span class="absolute inset-y-0 left-0 bg-accent" :style="{ width: `${row.worked / most * 100}%` }" />
                  </span>
                </td>
                <td class="num font-medium">
                  {{ h(row.rostered) }}
                </td>
                <td class="num">
                  {{ h(row.worked) }}
                </td>
                <td class="num hidden md:table-cell">
                  {{ row.shifts }}
                </td>
                <td class="num">
                  {{ row.nights || '' }}
                </td>
                <td class="num">
                  {{ row.weekends || '' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p v-if="data!.idle.length" class="mt-2 text-ink-2">
          no shifts in these dates: {{ data!.idle.join(', ') }}
        </p>

        <h2 v-if="data!.perVehicle.length" class="mb-2 mt-8 text-base">
          how often each vehicle went out
        </h2>
        <div v-if="data!.perVehicle.length" class="panel overflow-x-auto">
          <table class="grid-table">
            <thead>
              <tr>
                <th scope="col">
                  vehicle
                </th>
                <th scope="col" class="text-right!">
                  days out of {{ data!.days }}
                </th>
                <th scope="col" class="text-right!">
                  crew hours on it
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data!.perVehicle" :key="row.id">
                <td>{{ row.name }}</td>
                <td class="num">
                  {{ row.daysOut }}
                </td>
                <td class="num">
                  {{ h(row.crewHours) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </LoadState>
  </div>
</template>
