<script setup lang="ts">
import type { Shift } from '#shared/roster'
import { addDays, formatDay } from '#shared/time'

// the week on a phone: pick a day, read down the shifts
const { week, shifts, names, problems, today, changed = null } = defineProps<{
  week: string
  shifts: Shift[]
  names: BoardNames
  problems: Map<string, ShiftProblem>
  today: string
  changed?: string | null
}>()
const date = defineModel<string>({ required: true })
defineEmits<{ open: [shift: Shift] }>()

const days = computed(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)))
const list = computed(() => shifts.filter(shift => shift.date === date.value).sort((a, b) => a.startTime.localeCompare(b.startTime)))
const flagged = (day: string) => shifts.some(shift => shift.date === day && problems.has(shift.id))
</script>

<template>
  <div>
    <div class="grid grid-cols-7 border border-line bg-panel" role="group" aria-label="day">
      <button
        v-for="day in days"
        :key="day"
        class="relative flex min-h-12 flex-col items-center justify-center border-l border-line font-narrow first:border-l-0"
        :class="day === date ? 'bg-ink text-panel' : day === today && 'shadow-[inset_0_-3px_0_var(--accent)]'"
        :aria-pressed="day === date"
        @click="date = day"
      >
        <span class="text-[12px]">{{ formatDay(day).slice(0, 3) }}</span>
        <span class="font-semibold">{{ Number(day.slice(8)) }}</span>
        <span class="sr-only">{{ formatDay(day).slice(-3) }}{{ flagged(day) ? ', has problems' : '' }}</span>
        <span v-if="flagged(day)" aria-hidden="true" class="absolute right-1 top-0.5 text-[12px] font-semibold" :class="day !== date && 'text-bad'">!</span>
      </button>
    </div>
    <p v-if="list.length === 0" class="py-8 text-center text-ink-2">
      nobody is rostered on {{ formatDay(date) }}
    </p>
    <ul v-else class="mt-2 flex flex-col gap-1.5">
      <li v-for="shift in list" :key="shift.id">
        <button
          class="shift w-full px-3! py-2! text-[15px]! leading-5!"
          :data-status="shift.status"
          :data-level="problems.get(shift.id)?.level"
          :data-changed="shift.id === changed || undefined"
          @click="$emit('open', shift)"
        >
          <span class="flex justify-between gap-3 pr-3"><span class="truncate">{{ names.crewById.get(shift.employeeId)?.name }}</span><span class="shrink-0">{{ timeRange(shift) }}</span></span>
          <span class="block font-normal text-ink-2">{{ shiftCaption(shift, 'crew', names) || 'no vehicle' }}</span>
          <span v-for="message in problems.get(shift.id)?.messages" :key="message" class="mt-1 block font-normal text-ink">{{ message }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
