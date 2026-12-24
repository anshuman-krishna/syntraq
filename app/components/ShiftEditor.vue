<script setup lang="ts">
import { SHIFT_STATUSES, type Shift } from '#shared/roster'
import { formatDay, formatHours, shiftHours, weekStart } from '#shared/time'

const FIELDS = ['employeeId', 'vehicleId', 'date', 'startTime', 'endTime', 'status', 'notes'] as const

const { shift, defaults, editable } = defineProps<{ shift: Shift | null, defaults: Partial<Shift>, editable: boolean }>()
const emit = defineEmits<{ close: [], date: [date: string] }>()
const roster = useRoster()
const { show, fail } = useToast()
const { busy, error, save } = useSave(() => shift ? `${roster.crewById.get(shift.employeeId)?.name}, ${formatDay(shift.date)}` : 'the new shift')

const { id: _id, version: _version, ...current } = shift ?? { id: '', version: 0 }
const form = reactive<ShiftFields>({
  employeeId: '', vehicleId: null, date: roster.week, startTime: '07:00', endTime: '15:00', status: 'scheduled', notes: null, ...defaults, ...current,
})
// clicking an empty 10:00 on the day board should offer ten to six, not a backwards shift
if (!shift && defaults.startTime) form.endTime = fromStart(defaults.startTime)
function fromStart(start: string) {
  return `${String((Number(start.slice(0, 2)) + 8) % 24).padStart(2, '0')}${start.slice(2)}`
}

const crew = computed(() => roster.facts.crew.filter(person => person.status === 'active' || person.id === form.employeeId))
const vehicles = computed(() => roster.facts.vehicles.filter(vehicle => !vehicle.retired || vehicle.id === form.vehicleId))
const hours = computed(() => form.startTime && form.endTime && form.startTime !== form.endTime ? shiftHours(form) : 0)

// only what was loaded can be checked here. a date in another week is checked on saving.
const inLoadedWeek = computed(() => weekStart(form.date || roster.week) === roster.week)
const conflicts = computed(() => form.employeeId && hours.value && inLoadedWeek.value
  ? roster.check({ ...form, id: shift?.id ?? 'new', version: 0 })
  : [])

// the shift can change on the board while it is open here. fields nobody touched follow it, what was
// typed stays, and it says what happened before a save can replace it
const seen = shallowRef(shift)
const onBoard = computed(() => roster.shifts.find(other => other.id === shift?.id))
const news = ref('')
watch(onBoard, (latest) => {
  const before = seen.value
  if (!before || latest?.version === before.version) return
  if (!latest) return news.value = 'it was deleted or moved to another week'
  const typed = FIELDS.filter(key => form[key] !== before[key])
  Object.assign(form, Object.fromEntries(FIELDS.filter(key => !typed.includes(key)).map(key => [key, latest[key]])))
  const both = typed.some(key => latest[key] !== before[key] && latest[key] !== form[key])
  news.value = describeChange({ action: 'updated', before, after: latest }, roster)
    + (both ? '. what you typed is still here, and saving puts it in place of that' : '')
  seen.value = latest
})

const changed = computed(() => Object.fromEntries(FIELDS
  .filter(key => !seen.value || form[key] !== seen.value[key]).map(key => [key, form[key]])) as Partial<ShiftFields>)

async function submit() {
  if (shift && Object.keys(changed.value).length === 0) return emit('close')
  const saved = await save(() => shift ? roster.update(shift.id, changed.value) : roster.create({ ...form, notes: form.notes || null }))
  if (!saved) return
  show(shift ? 'saved' : `${roster.crewById.get(saved.shift.employeeId)?.name} is on`)
  if (weekStart(saved.shift.date) !== roster.week) emit('date', saved.shift.date)
  emit('close')
}
async function remove() {
  try {
    await roster.remove(shift!.id)
    show('shift deleted', { action: { label: 'undo', run: () => void roster.undo().catch(fail) } })
    emit('close')
  } catch (cause) {
    fail(cause)
  }
}

const tab = ref<'talk' | 'history' | null>(null)
const asking = ref(false)
const past = ref<RosterChange[]>([])
watch(tab, async (value) => {
  if (value === 'history' && shift) past.value = await $fetch<RosterChange[]>(`/api/shifts/${shift.id}/history`).catch(() => [])
})
const root = useTemplateRef('root')
onMounted(() => root.value?.querySelector<HTMLElement>('select, input')?.focus({ preventScroll: true }))
</script>

<template>
  <section ref="root" class="panel fixed inset-0 z-40 overflow-y-auto border-line-strong max-xl:md:left-auto max-xl:md:w-96 xl:static xl:z-auto xl:overflow-visible" :aria-label="shift ? 'shift' : 'new shift'" @keydown.esc="emit('close')">
    <div class="flex items-center border-b border-line px-3 py-2">
      <h2 class="mr-auto text-[14px]">
        {{ shift ? 'shift' : 'new shift' }}
      </h2>
      <button class="px-2 text-lg leading-none" aria-label="close" @click="emit('close')">
        ×
      </button>
    </div>

    <form class="px-3 py-3" @submit.prevent="submit">
      <fieldset class="flex flex-col gap-3" :disabled="!editable || (shift !== null && !onBoard)">
        <FormField v-slot="{ id }" label="who">
          <select :id="id" v-model="form.employeeId" class="input" required>
            <option value="" disabled>
              pick someone
            </option>
            <option v-for="person in crew" :key="person.id" :value="person.id">
              {{ person.name }}, {{ person.role }}
            </option>
          </select>
        </FormField>
        <FormField v-slot="{ id }" label="vehicle">
          <select :id="id" v-model="form.vehicleId" class="input">
            <option :value="null">
              none
            </option>
            <option v-for="vehicle in vehicles" :key="vehicle.id" :value="vehicle.id">
              {{ vehicle.name }}
            </option>
          </select>
        </FormField>
        <TextField v-model="form.date" label="date" type="date" required />
        <div class="grid grid-cols-2 gap-3">
          <TextField v-model="form.startTime" label="from" type="time" required />
          <TextField v-model="form.endTime" label="to" type="time" required :hint="hours ? `${formatHours(hours)}${form.endTime <= form.startTime ? ', next day' : ''}` : ''" />
        </div>
        <SelectField v-if="shift" v-model="form.status" label="status" :options="SHIFT_STATUSES.map(value => ({ value, label: value }))" />
        <FormField v-slot="{ id }" label="note">
          <textarea :id="id" v-model="form.notes" class="input" rows="2" maxlength="500" />
        </FormField>
      </fieldset>

      <ul v-if="conflicts.length" class="mt-3 flex flex-col gap-1.5" aria-live="polite">
        <li v-for="conflict in conflicts" :key="conflict.kind + conflict.shiftIds" class="border-l-4 px-2 py-1" :class="conflict.level === 'block' ? 'border-bad bg-bad-soft' : 'border-warn bg-warn-soft'">
          {{ conflict.message }}
        </li>
      </ul>
      <p v-if="news" class="mt-3 border-l-4 border-warn bg-warn-soft px-2 py-1" role="status">
        since you opened this: {{ news }}
      </p>
      <p v-if="error" class="mt-3 text-bad" role="alert">
        {{ error }}
      </p>
      <div v-if="editable && (!shift || onBoard)" class="mt-3 flex gap-2">
        <button class="btn btn-main flex-1" :disabled="busy">
          {{ shift ? 'save' : 'add shift' }}
        </button>
        <button v-if="shift" type="button" class="btn btn-bad" @click="remove">
          delete
        </button>
      </div>
    </form>

    <template v-if="shift">
      <ClockButton v-if="onBoard" :shift="onBoard" class="border-t border-line px-3 py-3" @done="emit('close')" />
      <div class="flex flex-wrap gap-2 border-t border-line px-3 py-2">
        <button class="btn" :aria-pressed="tab === 'talk'" @click="tab = tab === 'talk' ? null : 'talk'">
          comments
        </button>
        <button class="btn" :aria-pressed="tab === 'history'" @click="tab = tab === 'history' ? null : 'history'">
          history
        </button>
        <button class="btn" @click="asking = true">
          ask for a sign-off
        </button>
      </div>
      <CommentThread v-if="tab === 'talk'" :shift-id="shift.id" class="border-t border-line px-3 py-3" />
      <ol v-if="tab === 'history'" class="border-t border-line px-3 py-2">
        <li v-if="!past.length" class="text-ink-2">
          no changes on record. it was made before history was kept.
        </li>
        <li v-for="change in past" :key="change.id" class="py-1" :class="change.undone && 'text-ink-3'">
          {{ change.userName }} {{ describeChange(change, roster) }}{{ change.undone ? ' (undone)' : '' }} <span class="note">{{ ago(change.createdAt) }}</span>
        </li>
      </ol>
      <SignOffDialog v-if="asking" entity-type="shift" :entity-id="shift.id" @close="asking = false" />
    </template>
  </section>
</template>
