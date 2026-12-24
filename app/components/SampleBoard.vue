<script setup lang="ts">
import { conflictsFor, findConflicts, type RosterFacts, type Shift } from '#shared/roster'

// the real day board and the real checks, on a made-up tuesday that lives only in this page
const DATE = '2026-03-10'
const facts: RosterFacts = {
  crew: [
    { id: 'marcus', name: 'Marcus Oyelaran', role: 'operator', status: 'active' },
    { id: 'priya', name: 'Priya Raman', role: 'operator', status: 'active' },
    { id: 'tom', name: 'Tom Kowalczyk', role: 'operator', status: 'active' },
    { id: 'aisha', name: 'Aisha Farouk', role: 'driver', status: 'active' },
    { id: 'ray', name: 'Ray Castellanos', role: 'driver', status: 'active' },
  ],
  vehicles: [
    { id: 'h11', name: 'Hydrovac 11', plate: 'HVX 1183', type: 'hydrovac', status: 'available', seats: 2, inspectionDue: null, retired: false },
    { id: 'h12', name: 'Hydrovac 12', plate: 'HVX 1207', type: 'hydrovac', status: 'available', seats: 1, inspectionDue: null, retired: false },
    { id: 't7', name: 'Truck 7', plate: 'CTR 3078', type: 'truck', status: 'available', seats: 1, inspectionDue: null, retired: false },
  ],
  shopVisits: [],
  rules: { minRestHours: 10, maxWeekHours: 60 },
}
const shift = (id: string, employeeId: string, vehicleId: string, startTime: string, endTime: string, date = DATE): Shift =>
  ({ id, employeeId, vehicleId, date, startTime, endTime, status: 'scheduled', notes: null, version: 1 })

const shifts = ref<Shift[]>([
  shift('a', 'marcus', 'h11', '06:00', '14:00'),
  shift('b', 'aisha', 'h11', '06:00', '14:00'),
  shift('c', 'priya', 'h12', '07:00', '15:00'),
  shift('d', 'ray', 't7', '05:30', '13:30'),
  shift('e', 'ray', 'h12', '16:00', '21:00'),
  shift('f', 'tom', 'h11', '15:00', '23:00', '2026-03-09'),
  shift('g', 'tom', 'h11', '15:00', '23:00'),
])
const draft = ref<Shift | null>(null)
const refused = ref('')

const names = {
  crewById: new Map(facts.crew.map(person => [person.id, person])),
  vehicleById: new Map(facts.vehicles.map(vehicle => [vehicle.id, vehicle])),
}
const rows: BoardRow[] = facts.crew.map(person => ({ id: person.id, label: person.name, detail: person.role }))
const shown = computed(() => draft.value ? [...shifts.value.filter(s => s.id !== draft.value!.id), draft.value] : shifts.value)
const conflicts = computed(() => findConflicts(shown.value, facts))
const problems = computed(() => problemsByShift(conflicts.value))
const message = computed(() => draft.value ? conflictsFor(draft.value, shifts.value, facts)[0] ?? null : conflicts.value[0] ?? null)

function onDraft(next: Shift | null) {
  if (next) refused.value = ''
  draft.value = next
}
function commit() {
  const next = draft.value
  const clash = message.value?.level === 'block' && draft.value ? message.value.message : ''
  draft.value = null
  if (!next) return
  if (clash) refused.value = `put back. ${clash}`
  else shifts.value = [...shifts.value.filter(s => s.id !== next.id), next]
}
</script>

<template>
  <div>
    <DayBoard
      :date="DATE"
      :rows="rows"
      by="crew"
      :shifts="shown"
      :names="names"
      :problems="problems"
      :dragging="draft?.id ?? null"
      editable
      @draft="onDraft"
      @commit="commit"
    />
    <p class="mt-2 min-h-10" role="status" :class="refused || message?.level === 'block' ? 'text-bad' : message ? 'text-warn' : 'text-ink-2'">
      <template v-if="refused || message">
        {{ refused || message!.message }}
      </template>
      <template v-else>
        no problems.
        <span class="pointer-coarse:hidden">pull Tom's shift earlier, or drop Ray's morning on Priya's row</span>
        <span class="hidden pointer-coarse:inline">hold Ray's morning shift, then drag it onto Priya's row</span>
      </template>
    </p>
  </div>
</template>
