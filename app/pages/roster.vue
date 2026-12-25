<script setup lang="ts">
import { conflictsFor, CREW_ROLES, SHIFT_STATUSES, type CrewRole, type Shift, type ShiftStatus } from '#shared/roster'
import { addDays, dayNumber, daysBetween, formatDay, minutesNowIn, todayIn, weekStart } from '#shared/time'

useHead({ title: 'roster' })
const { user, may } = useViewer()
const roster = useRoster()
const { show, fail } = useToast()
const route = useRoute()
const editable = computed(() => may('roster:edit') && !history.value)

const today = ref(todayIn(user.value?.timezone ?? 'UTC'))
const clock = ref(0)
function tick() {
  today.value = todayIn(user.value?.timezone ?? 'UTC')
  clock.value = minutesNowIn(user.value?.timezone ?? 'UTC')
}

// where we are
const asked = typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) ? route.query.date : today.value
const date = ref(asked)
const view = ref<'week' | 'day'>('week')
const by = ref<RowsBy>(route.query.rows === 'vehicles' ? 'vehicles' : 'crew')
const week = computed(() => weekStart(date.value))
const lastDay = computed(() => addDays(week.value, 6))

async function go(to: string) {
  date.value = to
  if (weekStart(to) === roster.week && roster.loaded) return
  editing.value = null
  await roster.load(to)
}
onMounted(async () => {
  tick()
  const timer = setInterval(tick, 30_000)
  onBeforeUnmount(() => clearInterval(timer))
  // the board kept from last time shows at once, but nobody told it what changed since
  await roster.load(date.value)
  const wanted = roster.shifts.find(shift => shift.id === route.query.shift)
  if (wanted) await openShift(wanted)
})
watch(() => route.query, async (query) => {
  if (typeof query.date !== 'string') return
  await go(query.date)
  const wanted = roster.shifts.find(shift => shift.id === query.shift)
  if (wanted) await openShift(wanted)
})
const shiftBy = (direction: number) => go(addDays(date.value, direction * (view.value === 'week' ? 7 : 1)))

// what is shown
const search = ref('')
const role = ref<CrewRole | ''>('')
const status = ref<ShiftStatus | ''>('')
const problemsOnly = ref(false)

const history = ref<{ changes: RosterChange[], step: number } | null>(null)
const draft = ref<Shift | null>(null)
const editing = ref<{ shift: Shift | null, defaults: Partial<Shift> } | null>(null)

// nothing moves under someone's hand, or while they look at the past. it's made up for right after
const held = computed(() => Boolean(draft.value || history.value))
let behind = false
function catchUp() {
  behind = held.value
  if (!behind) return roster.load()
}
refreshOn(['roster', 'crew', 'fleet'], catchUp)
watch(held, () => {
  if (behind) void catchUp()
})

// stepping back undoes the later changes on top of what is there now
const past = computed(() => {
  if (!history.value) return null
  const { changes, step } = history.value
  const map = new Map(roster.shifts.map(shift => [shift.id, shift]))
  for (const { shiftId, before } of changes.slice(step).reverse()) {
    if (before) map.set(shiftId, before)
    else map.delete(shiftId)
  }
  return [...map.values()]
})
const base = computed(() => past.value ?? roster.shifts)
const shown = computed(() => draft.value ? [...base.value.filter(shift => shift.id !== draft.value!.id), draft.value] : base.value)
// what was wrong in the past that is on the board
const then = computed(() => past.value && roster.conflictsIn(past.value))
const problems = computed(() => {
  if (draft.value) return problemsByShift(roster.conflictsIn(shown.value))
  return then.value ? problemsByShift(then.value) : roster.problems
})
const listed = computed(() => then.value?.filter(conflict => weekStart(conflict.date) === week.value) ?? roster.conflicts)
const draftProblems = computed(() => draft.value ? conflictsFor(draft.value, base.value, roster.facts) : [])

const matching = computed(() => {
  const term = search.value.trim().toLowerCase()
  return shown.value.filter((shift) => {
    if (problemsOnly.value && !problems.value.has(shift.id) && shift.id !== draft.value?.id) return false
    if (status.value && shift.status !== status.value) return false
    if (!term) return true
    const person = roster.crewById.get(shift.employeeId)?.name ?? ''
    const vehicle = shift.vehicleId ? roster.vehicleById.get(shift.vehicleId)?.name ?? '' : ''
    return `${person} ${vehicle} ${shift.notes ?? ''}`.toLowerCase().includes(term)
  })
})
const inView = computed(() => view.value === 'week'
  ? matching.value.filter(shift => shift.date >= week.value && shift.date <= lastDay.value)
  : matching.value.filter((shift) => {
      const { start, end } = minutesInDay(shift, date.value)
      return end > 0 && start < 28 * 60
    }))

const rows = computed<BoardRow[]>(() => {
  const busy = new Set(inView.value.map(shift => rowOf(shift, by.value)))
  const filtered = Boolean(search.value.trim() || status.value) || problemsOnly.value
  if (by.value === 'crew') {
    return roster.facts.crew
      .filter(person => (person.status === 'active' || busy.has(person.id)) && (!role.value || person.role === role.value) && (!filtered || busy.has(person.id)))
      .map(person => ({ id: person.id, label: person.name, detail: person.role }))
  }
  const fleet = roster.facts.vehicles
    .filter(vehicle => (!vehicle.retired || busy.has(vehicle.id)) && (!filtered || busy.has(vehicle.id)))
    .map(vehicle => ({ id: vehicle.id as string | null, label: vehicle.name, detail: vehicle.status === 'maintenance' ? 'in the shop' : vehicle.plate }))
  return !filtered || busy.has(null) ? [...fleet, { id: null, label: 'no vehicle', detail: '' }] : fleet
})
const now = computed(() => {
  const minutes = clock.value - dayNumber(date.value) * 1440
  return clock.value && minutes >= 0 && minutes <= 28 * 60 ? minutes : null
})
const title = computed(() => {
  if (view.value === 'day') return formatDay(date.value)
  return `${formatDay(week.value)} to ${formatDay(lastDay.value)}`
})

// changes
const undoAction = { label: 'undo', run: () => void undo() }
async function commit() {
  const next = draft.value
  const blocked = draftProblems.value.find(conflict => conflict.level === 'block')
  const before = next && base.value.find(shift => shift.id === next.id)
  draft.value = null
  if (!next || !before) return
  const fields = Object.fromEntries((['employeeId', 'vehicleId', 'date', 'startTime', 'endTime'] as const)
    .filter(key => next[key] !== before[key]).map(key => [key, next[key]])) as Partial<ShiftFields>
  if (Object.keys(fields).length === 0) return
  if (blocked) return show(`not moved. ${blocked.message}`, { tone: 'bad' })
  try {
    const { shift, warnings } = await roster.update(next.id, fields)
    const name = roster.crewById.get(shift.employeeId)?.name
    show(warnings[0] ? `moved, but ${warnings[0].message}` : `${name}: ${formatDay(shift.date)}, ${timeRange(shift)}`, { action: undoAction })
  } catch (error) {
    fail(error)
  }
}
async function undo() {
  try {
    if (await roster.undo()) show('undone', { action: { label: 'redo', run: () => void redo() } })
  } catch (error) {
    fail(error)
  }
}
async function redo() {
  try {
    if (await roster.redo()) show('done again', { action: undoAction })
  } catch (error) {
    fail(error)
  }
}

async function openShift(shift: Shift) {
  if (history.value) return
  // a night on monday's board can have begun in the week before
  await go(shift.date)
  editing.value = { shift, defaults: {} }
}
function addShift(defaults: Partial<Shift> = {}) {
  editing.value = { shift: null, defaults: { date: view.value === 'week' && week.value !== weekStart(today.value) ? week.value : date.value, ...defaults } }
}
const addAt = (at: { date: string, row: string | null, startTime?: string }) =>
  addShift({ date: at.date, ...toRow(by.value, at.row), ...(at.startTime ? { startTime: at.startTime } : {}) })
function closeEditor() {
  const id = editing.value?.shift?.id
  editing.value = null
  if (id) void nextTick(() => document.querySelector<HTMLElement>(`[data-board] [data-shift="${CSS.escape(id)}"]`)?.focus())
}

async function openHistory() {
  if (history.value) return history.value = null
  editing.value = null
  try {
    const changes = await $fetch<RosterChange[]>('/api/roster/changes', { query: { from: week.value, to: lastDay.value } })
    if (changes.length === 0) return show('nothing has been changed in this week yet')
    history.value = { changes, step: changes.length }
    await showChange()
  } catch (error) {
    fail(error)
  }
}
// a phone and the day view show one day at a time, so they go to the day of the change
async function showChange() {
  const change = history.value?.changes[history.value.step - 1]
  const day = [change?.after, change?.before].find(shift => shift && shift.date >= week.value && shift.date <= lastDay.value)?.date
  if (day && (view.value === 'day' || !matchMedia('(width >= 48rem)').matches)) date.value = day
  await nextTick()
  const shift = [...document.querySelectorAll('[data-changed]')].find(element => element.getClientRects().length)
  shift?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
watch(week, () => history.value = null)
const changedNow = computed(() => history.value?.changes[history.value.step - 1]?.shiftId ?? null)

const filling = ref(false)
const viewState = computed({
  get: () => ({ search: search.value, role: role.value || undefined, status: status.value || undefined, rows: by.value, conflictsOnly: problemsOnly.value }),
  set: (value) => {
    search.value = value.search ?? ''
    role.value = value.role ?? ''
    status.value = value.status ?? ''
    by.value = value.rows ?? 'crew'
    problemsOnly.value = value.conflictsOnly ?? false
  },
})

function onKey(event: KeyboardEvent) {
  const typing = (event.target as HTMLElement).closest('input, textarea, select, dialog')
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !typing) {
    event.preventDefault()
    void (event.shiftKey ? redo() : undo())
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key === 'n' && editable.value) {
    event.preventDefault()
    addShift()
  } else if (event.key === 't') void go(today.value)
  else if (event.key === '[') void shiftBy(-1)
  else if (event.key === ']') void shiftBy(1)
  else if (event.key === 'w') view.value = 'week'
  else if (event.key === 'd') view.value = 'day'
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const boardProps = computed(() => ({
  rows: rows.value, by: by.value, shifts: inView.value, names: roster, problems: problems.value, editable: editable.value,
  selected: editing.value?.shift?.id ?? null, dragging: draft.value?.id ?? null, changed: changedNow.value,
}))
const board = { open: openShift, add: addAt, draft: (shift: Shift | null) => draft.value = shift, commit }
const weeksAway = computed(() => daysBetween(weekStart(today.value), week.value) / 7)
const weekLabel = computed(() => ({ '-1': 'last week', '0': 'this week', '1': 'next week' })[String(weeksAway.value)] ?? '')
</script>

<template>
  <div>
    <header class="mb-3 flex flex-wrap items-center gap-2">
      <h1 class="mr-2 text-xl leading-tight">
        {{ title }} <span class="ml-1 text-[14px] font-normal text-ink-3">{{ weekLabel }}</span>
      </h1>
      <div class="flex gap-1" data-no-print>
        <button class="btn px-2.5" aria-label="earlier" title="earlier [" @click="shiftBy(-1)">
          ‹
        </button>
        <button class="btn" title="t" @click="go(today)">
          today
        </button>
        <button class="btn px-2.5" aria-label="later" title="later ]" @click="shiftBy(1)">
          ›
        </button>
      </div>
      <div class="flex flex-wrap gap-2 md:ml-auto md:w-auto" :class="editable && 'w-full'" data-no-print>
        <template v-if="editable">
          <button class="btn" :disabled="!roster.undoable.length" title="ctrl z" @click="undo">
            undo
          </button>
          <button class="btn" @click="filling = true">
            fill week
          </button>
        </template>
        <button class="btn" :aria-pressed="Boolean(history)" @click="openHistory">
          history
        </button>
        <button v-if="editable" class="btn btn-main" title="n" @click="addShift()">
          add shift
        </button>
      </div>
    </header>

    <div class="mb-3 flex flex-wrap items-center gap-2" data-no-print>
      <div class="hidden md:flex" role="group" aria-label="view">
        <button class="btn rounded-r-none" :aria-pressed="view === 'week'" title="w" @click="view = 'week'">
          week
        </button>
        <button class="btn -ml-px rounded-l-none" :aria-pressed="view === 'day'" title="d" @click="view = 'day'">
          day
        </button>
      </div>
      <div class="hidden md:flex" role="group" aria-label="rows">
        <button class="btn rounded-r-none" :aria-pressed="by === 'crew'" @click="by = 'crew'">
          by crew
        </button>
        <button class="btn -ml-px rounded-l-none" :aria-pressed="by === 'vehicles'" @click="by = 'vehicles'">
          by vehicle
        </button>
      </div>
      <input v-model="search" type="search" class="input min-w-0 flex-1 md:w-44 md:flex-none" placeholder="name, truck or note" aria-label="filter shifts">
      <select v-if="by === 'crew'" v-model="role" class="input hidden w-auto md:block" aria-label="role">
        <option value="">
          every role
        </option>
        <option v-for="option in CREW_ROLES" :key="option" :value="option">
          {{ option }}s
        </option>
      </select>
      <select v-model="status" class="input hidden w-auto md:block" aria-label="status">
        <option value="">
          every status
        </option>
        <option v-for="option in SHIFT_STATUSES" :key="option" :value="option">
          {{ option }}
        </option>
      </select>
      <label class="flex min-h-8 items-center gap-1.5 px-1"><input v-model="problemsOnly" type="checkbox"> problems only</label>
      <SavedViews v-model="viewState" class="hidden md:block" />
      <a v-if="may('data:export')" class="btn btn-text ml-auto hidden md:inline-flex" href="/api/export/shifts" download>export csv</a>
    </div>

    <HistoryBar v-if="history" v-model="history.step" :changes="history.changes" :names="roster" class="sticky top-0 z-30 mb-3" @settled="showChange" @close="history = null" />

    <LoadState :pending="!roster.loaded" :error="roster.error" @retry="catchUp">
      <EmptyNote v-if="!roster.facts.crew.length" title="there's nobody to roster yet">
        <p>add the people who drive, dig and fix first. shifts are given to crew, and vehicles are optional.</p>
        <template v-if="may('crew:edit')" #action>
          <NuxtLink class="btn btn-main" to="/crew?new=1">
            add someone
          </NuxtLink>
          <NuxtLink class="btn text-ink" to="/fleet?new=1">
            add a vehicle
          </NuxtLink>
        </template>
      </EmptyNote>

      <!-- in the past the list keeps its place when it is empty, or the board would jump while it plays -->
      <div v-else class="grid items-start gap-4" :class="editing || listed.length || history ? 'xl:grid-cols-[minmax(0,1fr)_288px] 2xl:grid-cols-[minmax(0,1fr)_320px]' : ''">
        <div class="min-w-0">
          <div class="hidden md:block">
            <WeekBoard v-if="view === 'week'" v-bind="boardProps" :week="week" :today="today" v-on="board" @day="date = $event; view = 'day'" />
            <DayBoard v-else v-bind="boardProps" :date="date" :now="now" v-on="board" />
          </div>
          <DayList v-model="date" class="md:hidden" :week="week" :shifts="matching" :names="roster" :problems="problems" :today="today" :changed="changedNow" @open="openShift" />

          <!-- in sight for as long as a shift is held, however long the board is -->
          <p
            class="hidden min-h-7 py-1 text-[13px] md:block"
            :class="[draft && 'sticky bottom-0 z-30 bg-paper', draftProblems[0] ? draftProblems[0].level === 'block' ? 'text-bad' : 'text-warn' : 'text-ink-3']"
            role="status"
            data-no-print
          >
            <template v-if="draft">
              {{ draftProblems[0]?.message ?? `${roster.crewById.get(draft.employeeId)?.name}, ${formatDay(draft.date)}, ${timeRange(draft)}` }}
            </template>
            <span v-else-if="history" class="sr-only">looking at the past. nothing in it can be changed</span>
            <template v-else-if="editable">
              <span class="hidden pointer-coarse:inline">hold a shift to pick it up.</span>
              <span class="pointer-coarse:hidden">drag a shift, or focus one and hold alt with the arrow keys.</span>{{ view === 'day' ? ' alt and shift changes when it ends.' : '' }} n adds one, ctrl z takes the last change back
            </template>
          </p>
        </div>

        <ShiftEditor
          v-if="editing"
          :key="editing.shift?.id ?? 'new'"
          :shift="editing.shift"
          :defaults="editing.defaults"
          :editable="editable"
          @close="closeEditor"
          @date="go"
        />
        <ProblemList
          v-else-if="listed.length || history"
          :conflicts="listed"
          :past="Boolean(history)"
          :changed="changedNow"
          @open="id => openShift(roster.shifts.find(shift => shift.id === id)!)"
        />
      </div>
    </LoadState>

    <FillDialog v-if="filling" :week="week" @close="filling = false" />
  </div>
</template>
