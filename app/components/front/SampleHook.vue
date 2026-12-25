<script setup lang="ts">
import type { EventType } from '#shared/events'

const day = useSampleDay()
// what the server would have sent for it. see webhooks.ts
const last = computed(() => {
  const change = day.changes.at(-1)
  const { id, employeeId, vehicleId, date, startTime, endTime, status } = change?.after ?? { ...day.shifts.find(shift => shift.id === 'e')!, status: 'completed' as const }
  const event: EventType = change ? 'shift.updated' : 'shift.completed'
  return { id: '0f3c5a1be2d94c7788a1c2d3', event, createdAt: change?.createdAt ?? '2026-03-10T21:00:00.000Z', data: { id, employeeId, vehicleId, date, startTime, endTime, status } }
})
</script>

<template>
  <pre class="mt-4 overflow-x-auto rounded border border-line bg-sunken px-3 py-2 text-[12.5px] leading-[1.5]" tabindex="0" aria-label="a webhook">{{ JSON.stringify(last, null, 2) }}</pre>
  <p class="note mt-2">
    {{ day.changes.length ? 'your last change on the board' : 'Ray, finishing his second shift' }}, as it is sent to every address that asked for it.
  </p>
</template>
