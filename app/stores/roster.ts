import { conflictsOf, findConflicts, type Conflict, type RosterFacts, type Shift } from '#shared/roster'
import { addDays, weekStart } from '#shared/time'

export type ShiftFields = Omit<Shift, 'id' | 'version'>

interface Saved {
  shift: Shift
  warnings: Conflict[]
  changeId: string
}

export interface RosterChange {
  id: string
  shiftId: string
  userName: string
  action: 'created' | 'updated' | 'deleted'
  before: Shift | null
  after: Shift | null
  undone: boolean
  createdAt: string
}

export interface ShiftProblem {
  level: Conflict['level']
  messages: string[]
}

export function problemsByShift(conflicts: Conflict[]): Map<string, ShiftProblem> {
  const map = new Map<string, ShiftProblem>()
  for (const { shiftIds, level, message } of conflicts) {
    for (const id of shiftIds) {
      const entry = map.get(id)
      if (!entry) map.set(id, { level, messages: [message] })
      else {
        entry.messages.push(message)
        if (level === 'block') entry.level = 'block'
      }
    }
  }
  return map
}

export const useRoster = defineStore('roster', () => {
  const week = ref('')
  const shifts = ref<Shift[]>([])
  const facts = shallowRef<RosterFacts>({ crew: [], vehicles: [], shopVisits: [], rules: { minRestHours: 10, maxWeekHours: 60 } })
  // the viewer's own crew entries
  const me = shallowRef<string[]>([])
  const loaded = ref(false)
  const error = shallowRef<unknown>(null)
  const { may } = useViewer()

  // the same rule as conflictsSeenBy() on the server
  function conflictsIn(list: Shift[]) {
    const found = findConflicts(list, facts.value)
    return may('roster:edit') ? found : conflictsOf(me.value, found, list)
  }
  const conflicts = computed(() => conflictsIn(shifts.value)
    .filter(conflict => weekStart(conflict.date) === week.value))
  const problems = computed(() => problemsByShift(conflicts.value))
  const crewById = computed(() => new Map(facts.value.crew.map(person => [person.id, person])))
  const vehicleById = computed(() => new Map(facts.value.vehicles.map(vehicle => [vehicle.id, vehicle])))
  const check = (shift: Shift) => conflictsIn([...shifts.value.filter(other => other.id !== shift.id), shift])
    .filter(conflict => conflict.shiftIds.includes(shift.id))

  let latest = 0
  async function load(date = week.value) {
    const monday = weekStart(date)
    const mine = ++latest
    if (monday !== week.value) {
      loaded.value = false
      error.value = null
    }
    week.value = monday
    try {
      const { shifts: found, me: own, ...rest } = await $fetch('/api/roster', { query: { from: monday, to: addDays(monday, 6) } })
      if (mine !== latest) return
      shifts.value = found
      facts.value = rest
      me.value = own
      loaded.value = true
      error.value = null
    } catch (cause) {
      if (mine === latest) error.value = cause
    }
  }

  // each entry is what one action changed. undoing it returns the ids that would undo the undo.
  const undoable = ref<string[][]>([])
  const redoable = ref<string[][]>([])
  function did(changeIds: string[]) {
    if (changeIds.length === 0) return
    undoable.value = [...undoable.value.slice(-49), changeIds]
    redoable.value = []
  }

  function put(shift: Shift) {
    shifts.value = [...shifts.value.filter(other => other.id !== shift.id), shift]
  }

  async function create(fields: ShiftFields) {
    const saved = await $fetch<Saved>('/api/shifts', { method: 'POST', body: fields })
    put(saved.shift)
    did([saved.changeId])
    return saved
  }

  // shows the change at once and takes it back if the server refuses it
  async function update(id: string, fields: Partial<ShiftFields>) {
    const before = shifts.value.find(shift => shift.id === id)
    if (!before) throw new Error('that shift isn\'t on screen any more')
    put({ ...before, ...fields })
    try {
      const saved = await $fetch<Saved>(`/api/shifts/${id}`, { method: 'PATCH', body: { version: before.version, ...fields } })
      put(saved.shift)
      did([saved.changeId])
      return saved
    } catch (cause) {
      const { stale, shift } = errorData(cause) as { stale?: boolean, shift?: Shift }
      put(stale && shift ? shift : before)
      throw cause
    }
  }

  async function remove(id: string) {
    const { changeId } = await $fetch<{ changeId: string }>(`/api/shifts/${id}`, { method: 'DELETE' })
    shifts.value = shifts.value.filter(shift => shift.id !== id)
    did([changeId])
  }

  async function step(from: Ref<string[][]>, to: Ref<string[][]>) {
    const changeIds = from.value.at(-1)
    if (!changeIds) return undefined
    from.value = from.value.slice(0, -1)
    const result = await $fetch<{ changeIds: string[], date?: string }>('/api/roster/undo', { method: 'POST', body: { changeIds } })
    to.value = [...to.value, result.changeIds]
    await load(result.date ?? week.value)
    return result
  }
  const undo = () => step(undoable, redoable)
  const redo = () => step(redoable, undoable)

  async function fill(path: string, body: Record<string, string>) {
    const result = await $fetch<{ added: number, skipped: string[], changeIds: string[] }>(path, { method: 'POST', body })
    did(result.changeIds)
    await load()
    return result
  }

  return {
    week, shifts, facts, loaded, error, conflicts, problems, crewById, vehicleById, undoable, redoable,
    check, conflictsIn, load, create, update, remove, undo, redo, fill,
  }
})
