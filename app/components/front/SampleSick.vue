<script setup lang="ts">
const day = useSampleDay()
const shift = computed(() => day.shifts.find(({ id }) => id === 'c')!)
const refused = ref('')
watch(() => day.shifts, () => {
  refused.value = ''
})
const problem = computed(() => refused.value || day.problems.get('c')?.messages[0])
</script>

<template>
  <div class="mt-4 flex flex-wrap items-center gap-2">
    <button v-if="shift.employeeId === 'priya'" class="btn btn-main" @click="refused = day.change('c', { employeeId: 'nadia' })">
      give it to Nadia
    </button>
    <button v-else-if="problem" class="btn btn-main" @click="refused = day.change('c', { startTime: '08:00' })">
      let her start at 08:00
    </button>
    <span role="status" :class="problem ? 'text-warn' : 'text-ink-2'">
      <template v-if="problem">{{ problem }}</template>
      <template v-else-if="shift.employeeId === 'nadia'">no problems. she has had her ten hours</template>
    </span>
  </div>
  <div v-if="day.changes.length" class="mt-4 border-t border-line">
    <h3 class="label pt-2">
      history
    </h3>
    <ol>
      <li v-for="(change, index) in day.changes" :key="change.id" class="flex items-baseline gap-3 border-b border-line py-1.5 last:border-0">
        <span class="mr-auto">you {{ describeChange(change, day.names) }}</span>
        <button v-if="index === day.changes.length - 1" class="btn-text shrink-0 font-medium text-accent" @click="day.undo()">
          undo
        </button>
      </li>
    </ol>
  </div>
</template>
