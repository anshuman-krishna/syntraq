<script setup lang="ts">
import { formatDay, toMinutes } from '#shared/time'

useHead({ title: 'today' })
const { user, may } = useViewer()
const { data, error, refresh } = useFetch('/api/today', { server: false, lazy: true })
const { data: signOffs, refresh: refreshSignOffs } = useFetch('/api/approvals', { server: false, lazy: true })
refreshOn(['roster', 'crew', 'fleet'], refresh)
refreshOn(['approvals'], refreshSignOffs)
onMounted(() => {
  const timer = setInterval(() => void refresh(), 60_000)
  onBeforeUnmount(() => clearInterval(timer))
})

const waiting = computed(() => (signOffs.value?.approvals ?? []).filter(item => item.forMe && item.status === 'pending'))
const order = { active: 0, scheduled: 1, completed: 2, cancelled: 3 }
const shifts = computed(() => [...data.value?.shifts ?? []].sort((a, b) =>
  order[a.status] - order[b.status] || toMinutes(a.startTime) - toMinutes(b.startTime)))
const counts = computed(() => {
  const n = (status: string) => shifts.value.filter(shift => shift.status === status).length
  return `${n('active')} out now, ${n('scheduled')} still to start, ${n('completed')} done`
})
// companies made before v5 had no time zone and were put on UTC
const wrongClock = computed(() => user.value?.timezone === 'UTC' && may('company:manage') && !['UTC', 'Etc/UTC', 'GMT'].includes(browserTimezone()))
const isNew = computed(() => data.value && !(data.value.setUp.crew && data.value.setUp.vehicles && data.value.setUp.shifts))
const steps = computed(() => [
  { done: data.value?.setUp.crew, to: '/crew?new=1', label: 'add the people on your crew' },
  { done: data.value?.setUp.vehicles, to: '/fleet?new=1', label: 'add the vehicles they take out' },
  { done: data.value?.setUp.shifts, to: '/roster', label: 'put the first shift on the roster' },
])
const linkTo = (conflict: { date: string, shiftIds: string[] }) => `/roster?date=${conflict.date}&shift=${conflict.shiftIds.at(-1)}`
const dueText = (days: number) => days < 0 ? `ran out ${plural(-days, 'day')} ago` : days === 0 ? 'runs out today' : `${plural(days, 'day')} left`
</script>

<template>
  <div class="max-w-6xl">
    <PageHead :title="data ? formatDay(data.date) : 'today'" :sub="data && shifts.length ? counts : ''" />
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <p v-if="wrongClock" class="mb-5 border-l-4 border-warn bg-warn-soft px-3 py-2">
        this company is on UTC and your clock is on {{ browserTimezone() }}, so today may start and end at the wrong hour.
        <NuxtLink to="/settings/company">
          set the time zone
        </NuxtLink>
      </p>
      <section v-if="isNew && may('crew:edit')" class="panel mb-5 max-w-lg px-5 py-4">
        <h2 class="text-base">
          three things and you can roster
        </h2>
        <ol class="mt-2">
          <li v-for="(step, index) in steps" :key="step.to" class="flex gap-3 py-1">
            <span class="w-4 text-ink-3">{{ index + 1 }}</span>
            <s v-if="step.done" class="text-ink-3">{{ step.label }}</s>
            <NuxtLink v-else :to="step.to">
              {{ step.label }}
            </NuxtLink>
          </li>
        </ol>
      </section>

      <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div class="flex min-w-0 flex-col gap-5">
          <section v-if="data!.mine.length" aria-labelledby="mine">
            <h2 id="mine" class="mb-2 text-base">
              your shifts
            </h2>
            <ul class="panel">
              <li v-for="shift in data!.mine" :key="shift.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2.5 last:border-0">
                <span class="mr-auto">
                  <span class="font-medium">{{ shift.date === data!.date ? 'today' : formatDay(shift.date) }}, {{ timeRange(shift) }}</span>
                  <span class="block text-ink-2">{{ shift.vehicleName ?? 'no vehicle' }}<template v-if="shift.notes">. {{ shift.notes }}</template></span>
                </span>
                <ClockButton :shift="shift" mine @done="refresh()" />
              </li>
            </ul>
          </section>

          <section aria-labelledby="out">
            <h2 id="out" class="mb-2 text-base">
              on the roster today
            </h2>
            <div v-if="shifts.length" class="panel overflow-x-auto">
              <table class="grid-table">
                <thead>
                  <tr>
                    <th scope="col">
                      time
                    </th>
                    <th scope="col">
                      who
                    </th>
                    <th scope="col">
                      vehicle
                    </th>
                    <th scope="col">
                      status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="shift in shifts" :key="shift.id">
                    <td class="whitespace-nowrap">
                      <NuxtLink :to="`/roster?date=${shift.date}&shift=${shift.id}`">
                        {{ timeRange(shift) }}
                      </NuxtLink>
                    </td>
                    <td>{{ shift.crewName }}</td>
                    <td :class="!shift.vehicleName && 'text-ink-3'">
                      {{ shift.vehicleName ?? 'none' }}
                    </td>
                    <td>
                      <span v-if="data!.late.includes(shift.id)" class="tag tag-warn">not started</span>
                      <span v-else class="tag" :class="shift.status === 'active' && 'tag-on'">{{ shift.status === 'active' ? 'out' : shift.status === 'completed' ? 'done' : 'later' }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="panel px-4 py-5 text-ink-2">
              nobody is rostered today.
              <NuxtLink to="/roster">
                open the roster
              </NuxtLink>
            </p>
          </section>
        </div>

        <div class="flex flex-col gap-5">
          <section v-if="may('roster:edit') || data!.conflicts.length" aria-labelledby="problems">
            <h2 id="problems" class="mb-2 text-base">
              {{ may('roster:edit') ? `to sort out by ${formatDay(data!.until)}` : 'about your shifts' }}
            </h2>
            <ul v-if="data!.conflicts.length" class="panel">
              <li v-for="conflict in data!.conflicts" :key="conflict.kind + conflict.shiftIds" class="border-b border-line last:border-0">
                <NuxtLink :to="linkTo(conflict)" class="flex gap-2.5 px-3 py-2 text-ink no-underline hover:bg-sunken hover:no-underline">
                  <span class="w-1 shrink-0 self-stretch" :class="conflict.level === 'block' ? 'bg-bad' : 'bg-warn'" />
                  <span>{{ conflict.message }}</span>
                </NuxtLink>
              </li>
            </ul>
            <p v-else class="panel px-3 py-3 text-ink-2">
              no clashes or warnings
            </p>
          </section>

          <section v-if="waiting.length" aria-labelledby="waiting">
            <h2 id="waiting" class="mb-2 text-base">
              waiting for you
            </h2>
            <ul class="panel">
              <li v-for="item in waiting" :key="item.id" class="border-b border-line last:border-0">
                <NuxtLink to="/approvals" class="block px-3 py-2 text-ink no-underline hover:bg-sunken hover:no-underline">
                  {{ item.requestedBy }} needs a sign-off <span class="block text-ink-2">{{ item.subject }}</span>
                </NuxtLink>
              </li>
            </ul>
          </section>

          <section v-if="data!.out.length || data!.inspections.length" aria-labelledby="vehicles">
            <h2 id="vehicles" class="mb-2 text-base">
              vehicles
            </h2>
            <ul class="panel">
              <li v-for="vehicle in data!.out" :key="vehicle.id" class="flex justify-between gap-3 border-b border-line px-3 py-2 last:border-0">
                <NuxtLink :to="`/fleet?open=${vehicle.id}`">
                  {{ vehicle.name }}
                </NuxtLink><span class="text-warn">in the shop</span>
              </li>
              <li v-for="vehicle in data!.inspections" :key="vehicle.id" class="flex justify-between gap-3 border-b border-line px-3 py-2 last:border-0">
                <NuxtLink :to="`/fleet?open=${vehicle.id}`">
                  {{ vehicle.name }}
                </NuxtLink>
                <span :class="vehicle.days < 0 ? 'text-bad' : vehicle.days <= 7 ? 'text-warn' : 'text-ink-2'">inspection {{ dueText(vehicle.days) }}</span>
              </li>
            </ul>
          </section>
          <p v-if="user?.role === 'operator' && !data!.mine.length" class="note">
            no shifts are linked to {{ user.email }}. a manager can put that address on your crew entry.
          </p>
        </div>
      </div>
    </LoadState>
  </div>
</template>
