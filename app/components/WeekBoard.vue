<script setup lang="ts">
import type { Shift } from '#shared/roster'
import { addDays, formatDay, shiftHours } from '#shared/time'

const { week, rows, by, shifts, names, problems, today, editable = false, selected = null, dragging = null, changed = null } = defineProps<{
  week: string
  rows: BoardRow[]
  by: RowsBy
  shifts: Shift[]
  names: BoardNames
  problems: Map<string, ShiftProblem>
  today: string
  editable?: boolean
  selected?: string | null
  dragging?: string | null
  changed?: string | null
}>()
const emit = defineEmits<{ open: [shift: Shift], add: [at: { date: string, row: string | null }], draft: [shift: Shift | null], commit: [], day: [date: string] }>()

const days = computed(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)))
const cells = computed(() => {
  const map = new Map<string, Shift[]>()
  for (const shift of shifts) {
    const key = `${rowOf(shift, by)}|${shift.date}`
    map.set(key, [...map.get(key) ?? [], shift])
  }
  for (const list of map.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime))
  return map
})
const inCell = (row: BoardRow, date: string) => cells.value.get(`${row.id}|${date}`) ?? []
const hours = (row: BoardRow) => days.value.flatMap(date => inCell(row, date))
  .filter(shift => shift.status !== 'cancelled').reduce((sum, shift) => sum + shiftHours(shift), 0)

const { onPointerdown, onKeydown, wasDragged } = useShiftMoves({
  enabled: () => editable,
  find: id => shifts.find(shift => shift.id === id),
  drag: () => (event) => {
    const cell = document.elementsFromPoint(event.clientX, event.clientY)
      .map(el => el.closest<HTMLElement>('[data-cell]')).find(el => el !== null)
    return cell ? { date: cell.dataset.date!, ...toRow(by, cell.dataset.row || null) } : {}
  },
  nudge: (shift, x, y) => {
    const index = rows.findIndex(row => row.id === rowOf(shift, by))
    const row = rows[Math.min(rows.length - 1, Math.max(0, index + y))]
    return { date: addDays(shift.date, x), ...(row ? toRow(by, row.id) : {}) }
  },
  draft: shift => emit('draft', shift),
  commit: () => emit('commit'),
})
const open = (shift: Shift) => {
  if (!wasDragged()) emit('open', shift)
}
</script>

<template>
  <div class="panel overflow-x-auto" data-board>
    <table class="w-full min-w-[740px] table-fixed border-collapse">
      <thead>
        <tr class="bg-sunken">
          <th class="sticky left-0 z-10 w-36 border-b border-line bg-sunken px-3 py-1.5 text-left" scope="col">
            <span class="label">{{ by === 'crew' ? 'crew' : 'vehicle' }}</span>
          </th>
          <th
            v-for="day in days"
            :key="day"
            scope="col"
            class="border-b border-l border-line px-1.5 py-1 text-left"
            :class="day === today && 'border-b-accent shadow-[inset_0_-2px_0_var(--accent)]'"
          >
            <button class="label hover:underline" :class="day === today && 'font-semibold text-ink'" @click="emit('day', day)">
              {{ formatDay(day) }}
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id ?? 'none'" class="group/row">
          <th scope="row" class="sticky left-0 z-10 border-b border-line bg-panel px-3 py-1.5 text-left align-top font-normal">
            <span class="block truncate font-medium">{{ row.label }}</span>
            <span class="note flex justify-between font-narrow"><span>{{ row.detail }}</span><span v-if="hours(row)">{{ Math.round(hours(row) * 10) / 10 }} h</span></span>
          </th>
          <td
            v-for="day in days"
            :key="day"
            data-cell
            :data-date="day"
            :data-row="row.id ?? ''"
            class="group relative h-13 border-b border-l border-line p-1 align-top"
          >
            <button
              v-for="shift in inCell(row, day)"
              :key="shift.id"
              class="shift mb-1 w-full last:mb-0"
              :class="editable && 'cursor-grab'"
              :data-shift="shift.id"
              :data-status="shift.status"
              :data-level="problems.get(shift.id)?.level"
              :data-selected="shift.id === selected || undefined"
              :data-changed="shift.id === changed || undefined"
              :title="problems.get(shift.id)?.messages.join('\n')"
              :aria-pressed="shift.id === selected"
              @pointerdown="onPointerdown(shift, $event)"
              @keydown="onKeydown(shift, $event)"
              @click="open(shift)"
            >
              <!-- the +1 drops to a second, hidden line before the end time gets cut -->
              <span class="flex h-4 flex-wrap gap-x-1 overflow-hidden" :class="shift.id === dragging && 'font-semibold'"><span>{{ shift.startTime }}-{{ shift.endTime }}</span><span v-if="shift.endTime <= shift.startTime">+1</span></span>
              <span class="block truncate font-normal text-ink-2">{{ shiftCaption(shift, by, names) || '\u00a0' }}</span>
              <span class="sr-only">{{ shiftPlace(shift, by, names) }}</span>
            </button>
            <!-- out of the way while the pointer is on a shift, which can reach under it -->
            <button
              v-if="editable"
              class="absolute bottom-0.5 right-0.5 size-5 rounded-sm bg-panel leading-none text-ink-3 opacity-0 hover:text-accent group-hover:opacity-100 group-has-[.shift:hover]:pointer-events-none group-has-[.shift:hover]:opacity-0"
              tabindex="-1"
              :aria-label="`add a shift for ${row.label} on ${formatDay(day)}`"
              @click="emit('add', { date: day, row: row.id })"
            >
              +
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
