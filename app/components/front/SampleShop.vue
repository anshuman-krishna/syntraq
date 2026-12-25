<script setup lang="ts">
const day = useSampleDay()
const booked = computed(() => day.visits.length > 0)
const refused = ref('')
watch(() => [day.shifts, day.visits], () => {
  refused.value = ''
})
// whoever still needs the truck today, and the second shift before anybody else
const waiting = computed(() => {
  if (!booked.value || day.trying) return null
  const problems = day.conflicts.filter(({ kind }) => kind === 'vehicle-in-shop')
  const problem = problems.find(({ shiftIds }) => shiftIds.includes('e')) ?? problems[0]
  const shift = day.shifts.find(({ id }) => id === problem?.shiftIds[0])
  if (!problem || !shift) return null
  return { shift, message: problem.message, name: day.names.crewById.get(shift.employeeId)!.name.split(' ')[0] }
})
</script>

<template>
  <div class="mt-4 flex flex-wrap items-center gap-2">
    <button class="btn" :class="!booked && 'btn-main'" :aria-pressed="booked" @click="day.toShop('h12', !booked)">
      {{ booked ? 'Hydrovac 12 is booked in' : 'book Hydrovac 12 in' }}
    </button>
    <button v-if="waiting?.shift.id === 'e'" class="btn btn-main" @click="refused = day.change('e', { vehicleId: 't7' })">
      give {{ waiting.name }} Truck 7
    </button>
  </div>
  <p class="mt-3 min-h-10" role="status" :class="refused || waiting ? 'text-warn' : 'text-ink-2'">
    <template v-if="refused">
      {{ refused }}
    </template>
    <template v-else-if="waiting">
      {{ waiting.message }}, and {{ waiting.name }} is on it from {{ waiting.shift.startTime }}
    </template>
    <template v-else-if="booked">
      no problems. nobody else is waiting for it today
    </template>
  </p>
</template>
