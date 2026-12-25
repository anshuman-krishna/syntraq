<script setup lang="ts">
const day = useSampleDay()
const booked = computed(() => day.visits.length > 0)
// whatever still counts on the truck later today
const problem = computed(() => day.conflicts.find(({ kind }) => kind === 'vehicle-in-shop'))
const evening = computed(() => day.shifts.find(({ id }) => id === 'e')!)
</script>

<template>
  <div class="mt-4 flex flex-wrap items-center gap-2">
    <button class="btn" :class="!booked && 'btn-main'" :aria-pressed="booked" @click="day.toShop('h12', !booked)">
      {{ booked ? 'Hydrovac 12 is booked in' : 'book Hydrovac 12 in' }}
    </button>
    <button v-if="booked && problem && evening.vehicleId === 'h12'" class="btn btn-main" @click="day.change('e', { vehicleId: 't7' })">
      give Ray Truck 7
    </button>
  </div>
  <p class="mt-3 min-h-10" role="status" :class="problem ? 'text-warn' : 'text-ink-2'">
    <template v-if="problem">
      {{ problem.message }}, and Ray is on it from {{ evening.startTime }}
    </template>
    <template v-else-if="booked">
      no problems. nobody else is waiting for it today
    </template>
  </p>
</template>
