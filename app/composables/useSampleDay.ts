import { conflictsFor, findConflicts, type ConflictKind, type Shift, type ShopVisit } from '#shared/roster'
import { DAY, tripsOf, truckAt } from '~/county/day'
import { CASES, CREW, DATE, FLEET, plan, SHIFTS, statusAt } from '~/county/sample'
import { STOPS } from '~/county/stops'

type SampleDay = ReturnType<typeof makeSampleDay>
const DAY_OF_THE_PAGE: InjectionKey<SampleDay> = Symbol('the sample day')

// everything on the front page looks at the same day: the board, the trucks behind it and the
// sections further down
export function provideSampleDay() {
  const day = makeSampleDay()
  provide(DAY_OF_THE_PAGE, day)
  return day
}
export const useSampleDay = () => inject(DAY_OF_THE_PAGE)!

function makeSampleDay() {
  const shifts = ref<Shift[]>(SHIFTS)
  const visits = ref<ShopVisit[]>([])
  const draft = ref<Shift | null>(null)
  const refused = ref('')
  const changes = ref<RosterChange[]>([])
  // one of the checks, tried out on a day of its own
  const trying = ref<ConflictKind | null>(null)
  const minute = ref<number>(STOPS[0]!.minute)
  const playing = ref(false)
  // whether the county is there yet, moves, or only changes from picture to picture
  const scene = ref<'waiting' | 'live' | 'still' | 'none'>('waiting')

  const planned = computed(() => draft.value ? [...shifts.value.filter(one => one.id !== draft.value!.id), draft.value] : shifts.value)
  // only changes when a shift begins or ends, and not with every minute
  const statuses = computed(() => planned.value.map(one => statusAt(one, minute.value)).join())
  const now = computed(() => {
    const attempt = CASES.find(({ kind }) => kind === trying.value)
    if (attempt) return attempt.day
    const list = statuses.value.split(',') as Shift['status'][]
    return plan(planned.value.map((one, index) => ({ ...one, status: list[index]! })), { shopVisits: visits.value })
  })
  const conflicts = computed(() => findConflicts(now.value.shifts, now.value.facts))
  const problems = computed(() => problemsByShift(conflicts.value))
  const message = computed(() => {
    if (trying.value) return conflicts.value.find(({ kind }) => kind === trying.value) ?? null
    return (draft.value ? conflictsFor(draft.value, shifts.value, now.value.facts) : conflicts.value)[0] ?? null
  })
  const names = computed<BoardNames>(() => ({
    crewById: new Map(now.value.facts.crew.map(person => [person.id, person])),
    vehicleById: new Map(now.value.facts.vehicles.map(vehicle => [vehicle.id, vehicle])),
  }))

  const trips = computed(() => FLEET.map(({ id }) => tripsOf(id, now.value.shifts, DATE, minutesInDay)))
  // what stands on the sign over each truck
  const signs = computed(() => FLEET.map(({ id, name }, index) => {
    const { crew, shifts: aboard, at } = truckAt(trips.value[index]!, minute.value)
    const inShop = now.value.facts.shopVisits.some(visit => visit.vehicleId === id && visit.status !== 'completed')
    const people = crew.map(person => names.value.crewById.get(person)?.name.split(' ')[0]).join(', ')
    const levels = aboard.map(shift => problems.value.get(shift)?.level)
    return {
      vehicle: name,
      text: people || (inShop ? 'in the shop' : ''),
      level: levels.includes('block') ? 'block' as const : levels.includes('warn') || (inShop && at === 'yard') ? 'warn' as const : null,
    }
  }))

  // the board, by hand
  function onDraft(next: Shift | null) {
    trying.value = null
    if (next) refused.value = ''
    draft.value = next
  }
  function save(next: Shift): string {
    const before = shifts.value.find(one => one.id === next.id)!
    const clash = conflictsFor(next, shifts.value, now.value.facts)[0]
    if (clash?.level === 'block') return clash.message
    const after = { ...next, status: before.status, version: before.version + 1 }
    shifts.value = [...shifts.value.filter(one => one.id !== next.id), after]
    if (rowOf(before, 'crew') !== rowOf(after, 'crew') || before.vehicleId !== after.vehicleId || timeRange(before) !== timeRange(after) || before.date !== after.date) {
      changes.value = [...changes.value, {
        id: String(changes.value.length + 1), shiftId: after.id, userName: 'you', action: 'updated', before, after, undone: false, createdAt: new Date().toISOString(),
      }]
    }
    return ''
  }
  function commit() {
    const next = draft.value
    draft.value = null
    if (!next) return
    const clash = save(next)
    if (clash) refused.value = `put back. ${clash}`
  }
  // and from the sections under it, which say themselves what was wrong
  function change(id: string, fields: Partial<Shift>) {
    trying.value = null
    refused.value = ''
    const clash = save({ ...shifts.value.find(one => one.id === id)!, ...fields })
    return clash && `not saved. ${clash}`
  }
  function undo() {
    const last = changes.value.at(-1)
    if (!last) return
    trying.value = null
    refused.value = ''
    shifts.value = [...shifts.value.filter(one => one.id !== last.shiftId), last.before!]
    changes.value = changes.value.slice(0, -1)
  }
  function toShop(vehicleId: string, booked: boolean) {
    trying.value = null
    visits.value = booked ? [{ vehicleId, date: DATE, type: 'repair', status: 'scheduled' }] : []
  }

  return reactive({
    date: DATE, crew: CREW, fleet: FLEET, from: DAY.from, to: DAY.to,
    shifts, visits, draft, refused, changes, trying, minute, playing, scene, now, conflicts, problems, message, names, trips, signs,
    onDraft, commit, change, undo, toShop,
  })
}
