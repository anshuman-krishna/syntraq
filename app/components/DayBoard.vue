<script setup lang="ts">
import type { Shift } from '#shared/roster'

const { date, rows, by, shifts, names, problems, now = null, editable = false, selected = null, dragging = null, changed = null, startHour = 5 } = defineProps<{
  date: string
  rows: BoardRow[]
  by: RowsBy
  shifts: Shift[]
  names: BoardNames
  problems: Map<string, ShiftProblem>
  // minutes since midnight of `date`, when that is within view
  now?: number | null
  editable?: boolean
  selected?: string | null
  dragging?: string | null
  changed?: string | null
  startHour?: number
}>()
const emit = defineEmits<{ open: [shift: Shift], add: [at: { date: string, row: string | null, startTime: string }], draft: [shift: Shift | null], commit: [] }>()

// runs to 4 the next morning, so a night shift can be seen whole
const HOURS = 28
const SNAP = 15
const LANE = 42
const scroller = useTemplateRef('scroller')
const labelWidth = ref(160)
const hour = ref(40)
function measure() {
  if (!scroller.value) return
  labelWidth.value = scroller.value.clientWidth < 640 ? 104 : 160
  hour.value = Math.max(38, (scroller.value.clientWidth - labelWidth.value) / HOURS)
}
onMounted(() => {
  measure()
  scroller.value!.scrollLeft = startHour * hour.value
  const observer = new ResizeObserver(measure)
  observer.observe(scroller.value!)
  onBeforeUnmount(() => observer.disconnect())
})

const layout = computed(() => rows.map((row) => {
  const items = shifts.filter(shift => rowOf(shift, by) === row.id)
    .map(shift => ({ shift, id: shift.id, ...minutesInDay(shift, date) }))
    .filter(item => item.end > 0 && item.start < HOURS * 60)
  const { lane, count } = lanes(items)
  return { row, items: items.map(item => ({ ...item, lane: lane.get(item.id)! })), height: count * LANE + 8 }
}))
const px = (minutes: number) => minutes / 60 * hour.value
function barStyle(item: { start: number, end: number, lane: number }) {
  const start = Math.max(0, item.start)
  const end = Math.min(HOURS * 60, item.end)
  return { left: `${px(start)}px`, width: `${Math.max(18, px(end - start) - 1)}px`, top: `${item.lane * LANE + 4}px`, height: `${LANE - 4}px` }
}
const snap = (minutes: number) => Math.round(minutes / SNAP) * SNAP

function rowAt(event: PointerEvent): { id: string | null } | null {
  const el = document.elementsFromPoint(event.clientX, event.clientY).map(el => el.closest<HTMLElement>('[data-row]')).find(el => el !== null)
  return el ? { id: el.dataset.row || null } : null
}

const { onPointerdown, onKeydown, wasDragged } = useShiftMoves({
  enabled: () => editable,
  find: id => shifts.find(shift => shift.id === id),
  drag: (shift, from, mode) => {
    const { start, end } = minutesInDay(shift, date)
    const scrolled = scroller.value!.scrollLeft
    return (event) => {
      const box = scroller.value!.getBoundingClientRect()
      if (event.clientX > box.right - 36) scroller.value!.scrollLeft += 12
      else if (event.clientX < box.left + labelWidth.value + 24) scroller.value!.scrollLeft -= 12
      const moved = snap((event.clientX - from.clientX + scroller.value!.scrollLeft - scrolled) / hour.value * 60)
      if (mode === 'start') return atMinutes(date, Math.max(end - 1425, Math.min(start + moved, end - SNAP)), end)
      if (mode === 'end') return atMinutes(date, start, Math.min(start + 1425, Math.max(end + moved, start + SNAP)))
      const row = rowAt(event)
      return { ...atMinutes(date, start + moved, end + moved), ...(row ? toRow(by, row.id) : {}) }
    }
  },
  nudge: (shift, x, y, resize) => {
    const { start, end } = minutesInDay(shift, date)
    if (resize) return x ? atMinutes(date, start, Math.min(start + 1425, Math.max(end + x * SNAP, start + SNAP))) : {}
    const row = rows[Math.min(rows.length - 1, Math.max(0, rows.findIndex(r => r.id === rowOf(shift, by)) + y))]
    return { ...atMinutes(date, start + x * SNAP, end + x * SNAP), ...(row ? toRow(by, row.id) : {}) }
  },
  draft: shift => emit('draft', shift),
  commit: () => emit('commit'),
})
function open(shift: Shift) {
  if (!wasDragged()) emit('open', shift)
}
function addAt(event: MouseEvent, row: BoardRow) {
  if (!editable || wasDragged()) return
  const minutes = Math.floor((event.clientX - (event.currentTarget as HTMLElement).getBoundingClientRect().left) / hour.value) * 60
  emit('add', { row: row.id, ...atMinutes(date, minutes, minutes) })
}
const hourLabel = (h: number) => String(h % 24).padStart(2, '0')
</script>

<template>
  <div ref="scroller" class="panel relative overflow-x-auto" data-board>
    <div class="relative" :style="{ width: `${labelWidth + HOURS * hour}px` }">
      <div class="flex border-b border-line bg-sunken">
        <div class="label sticky left-0 z-20 shrink-0 bg-sunken px-3 py-1.5" :style="{ width: `${labelWidth}px` }">
          {{ by === 'crew' ? 'crew' : 'vehicle' }}
        </div>
        <div
          v-for="h in HOURS"
          :key="h"
          class="label shrink-0 border-l py-1.5 pl-1"
          :class="h === 25 ? 'border-line-strong' : 'border-line'"
          :style="{ width: `${hour}px` }"
        >
          {{ hourLabel(h - 1) }}
        </div>
      </div>

      <div v-for="{ row, items, height } in layout" :key="row.id ?? 'none'" class="flex border-b border-line last:border-0" :data-row="row.id ?? ''">
        <div class="sticky left-0 z-20 shrink-0 overflow-hidden border-r border-line bg-panel px-3 py-1" :style="{ width: `${labelWidth}px` }">
          <span class="block truncate font-medium">{{ row.label }}</span>
          <span class="note block truncate font-narrow leading-4">{{ row.detail }}</span>
        </div>
        <!-- clicks on empty time are a shortcut. the "add shift" button does the same from the keyboard -->
        <div
          class="hours relative flex-1"
          :style="{ height: `${height}px`, '--hour': `${hour}px` }"
          @click.self="addAt($event, row)"
        >
          <button
            v-for="item in items"
            :key="item.id"
            class="shift absolute!"
            :class="editable && 'cursor-grab'"
            :style="barStyle(item)"
            :data-shift="item.id"
            :data-status="item.shift.status"
            :data-level="problems.get(item.id)?.level"
            :data-selected="item.id === selected || undefined"
            :data-changed="item.id === changed || undefined"
            :title="problems.get(item.id)?.messages.join('\n')"
            :aria-pressed="item.id === selected"
            @pointerdown="onPointerdown(item.shift, $event)"
            @keydown="onKeydown(item.shift, $event)"
            @click="open(item.shift)"
          >
            <!-- above the line that marks now, which would otherwise run through the text of whoever just started -->
            <span class="relative z-[15] block w-fit max-w-full truncate bg-inherit" :class="item.id === dragging && 'font-semibold'">{{ timeRange(item.shift) }}</span>
            <span class="relative z-[15] block w-fit max-w-full truncate bg-inherit font-normal text-ink-2">{{ shiftCaption(item.shift, by, names) }}</span>
            <span class="sr-only">{{ shiftPlace(item.shift, by, names) }}</span>
            <template v-if="editable">
              <span class="absolute inset-y-0 -left-1 w-2.5 cursor-ew-resize" @pointerdown="onPointerdown(item.shift, $event, 'start')" />
              <span class="absolute inset-y-0 right-0 w-2 cursor-ew-resize" @pointerdown="onPointerdown(item.shift, $event, 'end')" />
            </template>
          </button>
        </div>
      </div>

      <div
        v-if="now !== null && now >= 0 && now <= HOURS * 60"
        class="pointer-events-none absolute bottom-0 top-7 z-10 w-px bg-ink"
        :style="{ left: `${labelWidth + px(now)}px` }"
        aria-hidden="true"
      />
    </div>
  </div>
</template>

<style scoped>
.hours {
  background-image:
    linear-gradient(to right, var(--line-strong) 1px, transparent 1px),
    repeating-linear-gradient(to right, var(--line) 0 1px, transparent 1px var(--hour));
  background-size: 1px 100%, auto;
  background-position: calc(var(--hour) * 24) 0, 0 0;
  background-repeat: no-repeat, repeat;
}
</style>
