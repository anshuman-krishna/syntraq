<script setup lang="ts">
import { VEHICLE_TYPES } from '#shared/roster'
import { daysBetween, formatDay, todayIn } from '#shared/time'

useHead({ title: 'fleet' })
const { user, may } = useViewer()
const { data, error, refresh } = useLoad('/api/fleet')
refreshOn(['fleet'], refresh)
const { show } = useToast()

type Fleet = NonNullable<typeof data.value>
type Vehicle = Fleet['vehicles'][number]
type Work = Fleet['records'][number]
const editable = computed(() => may('fleet:edit'))
const today = computed(() => todayIn(user.value?.timezone ?? 'UTC'))
const withRetired = ref(false)
const vehicles = computed(() => (data.value?.vehicles ?? []).filter(vehicle => withRetired.value || !vehicle.retired))
const retired = computed(() => (data.value?.vehicles ?? []).filter(vehicle => vehicle.retired).length)
const nameOf = (id: string) => data.value?.vehicles.find(vehicle => vehicle.id === id)?.name ?? ''

const STATUS = { 'available': 'in the yard', 'on-route': 'out', 'maintenance': 'in the shop' }
const WORK_STATUS = { 'scheduled': 'booked', 'in-progress': 'in the shop', 'completed': 'done' }
const dueIn = (vehicle: Vehicle) => vehicle.inspectionDue ? daysBetween(today.value, vehicle.inspectionDue) : null
const dueTone = (days: number | null) => days === null || days > 30 ? '' : days < 0 ? 'text-bad' : 'text-warn'

const shopFilter = ref('')
const work = computed(() => {
  const records = (data.value?.records ?? []).filter(record => !shopFilter.value || record.vehicleId === shopFilter.value)
  return [...records.filter(record => record.status !== 'completed').reverse(), ...records.filter(record => record.status === 'completed')]
})

const { busy, error: saveError, save } = useSave(() => booking.value ? 'the shop work' : editing.value === 'new' ? 'the new vehicle' : editing.value?.name ?? '')

const editing = ref<Vehicle | 'new' | null>(null)
const form = reactive({ name: '', plate: '', type: 'truck' as Vehicle['type'], status: 'available' as Vehicle['status'], mileage: 0, seats: 1, inspectionDue: '', retired: false })
function open(vehicle: Vehicle | 'new') {
  editing.value = vehicle
  saveError.value = ''
  const { id: _id, ...known } = vehicle === 'new' ? { id: '' } : vehicle
  Object.assign(form, { name: '', plate: '', type: 'truck', status: 'available', mileage: 0, seats: 1, inspectionDue: '', retired: false }, known)
  form.inspectionDue ??= ''
}
async function submit() {
  const vehicle = editing.value
  if (!editable.value) return editing.value = null
  const body = { ...form, inspectionDue: form.inspectionDue || null }
  const saved = await save(() => vehicle === 'new'
    ? $fetch('/api/fleet/vehicles', { method: 'POST', body })
    : $fetch(`/api/fleet/vehicles/${vehicle!.id}`, { method: 'PUT', body }))
  if (!saved) return
  show(vehicle === 'new' ? `${body.name} added` : 'saved')
  if (editing.value === vehicle) editing.value = null
  await refresh()
}

const booking = ref<Work | 'new' | null>(null)
const job = reactive({ vehicleId: '', type: 'service' as Work['type'], date: '', odometer: '' as string | number | null, cost: '' as string | number | null, status: 'scheduled' as Work['status'], notes: '' as string | null })
function openWork(record: Work | 'new') {
  if (!editable.value) return
  booking.value = record
  saveError.value = ''
  if (record === 'new') Object.assign(job, { vehicleId: shopFilter.value || vehicles.value[0]?.id || '', type: 'service', date: today.value, odometer: '', cost: '', status: 'scheduled', notes: '' })
  else Object.assign(job, record, { odometer: record.odometer ?? '', cost: record.cost === null ? '' : record.cost / 100 })
}
const number = (value: string | number | null) => value === '' || value === null ? null : Number(value)
async function submitWork() {
  const record = booking.value
  const cost = number(job.cost)
  const body = {
    vehicleId: job.vehicleId, type: job.type, date: job.date, status: job.status, notes: job.notes,
    odometer: number(job.odometer), cost: cost === null ? null : Math.round(cost * 100),
  }
  const saved = await save(() => record === 'new'
    ? $fetch('/api/fleet/maintenance', { method: 'POST', body })
    : $fetch(`/api/fleet/maintenance/${record!.id}`, { method: 'PUT', body }))
  if (!saved) return
  show('saved')
  if (booking.value === record) booking.value = null
  await refresh()
}
const asking = ref('')
useOpenFromLink(data, (id) => {
  const vehicle = data.value!.vehicles.find(v => v.id === id)
  if (vehicle || editable.value) open(vehicle ?? 'new')
})
</script>

<template>
  <div class="max-w-6xl">
    <PageHead title="fleet" :sub="data?.vehicles.length ? plural(data.vehicles.length - retired, 'vehicle') : ''">
      <a v-if="may('data:export') && data?.vehicles.length" class="btn text-ink" href="/api/export/vehicles" download>export csv</a>
      <button v-if="editable" class="btn btn-main" @click="open('new')">
        add a vehicle
      </button>
    </PageHead>
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <EmptyNote v-if="!data!.vehicles.length" title="no vehicles yet">
        add trucks and units to put them on shifts and keep track of their inspections.
        <template v-if="editable" #action>
          <button class="btn btn-main" @click="open('new')">
            add a vehicle
          </button>
        </template>
      </EmptyNote>
      <template v-else>
        <div class="panel overflow-x-auto">
          <table class="grid-table">
            <thead>
              <tr>
                <th scope="col">
                  vehicle
                </th>
                <th scope="col">
                  plate
                </th>
                <th scope="col">
                  status
                </th>
                <th scope="col">
                  inspection due
                </th>
                <th scope="col" class="text-right! max-md:hidden">
                  seats
                </th>
                <th scope="col" class="text-right! max-md:hidden">
                  odometer
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="vehicle in vehicles" :key="vehicle.id" data-open>
                <td>
                  <button class="text-left font-medium text-accent hover:underline" @click="open(vehicle)">
                    {{ vehicle.name }}
                  </button>
                  <span class="note block">{{ vehicle.retired ? 'retired' : vehicle.type }}</span>
                </td>
                <td class="whitespace-nowrap">
                  {{ vehicle.plate }}
                </td>
                <td><span class="tag" :class="vehicle.status === 'maintenance' ? 'tag-warn' : vehicle.status === 'on-route' && 'tag-on'">{{ STATUS[vehicle.status] }}</span></td>
                <td class="whitespace-nowrap" :class="dueTone(dueIn(vehicle))">
                  {{ vehicle.inspectionDue ? formatDay(vehicle.inspectionDue) : 'not set' }}
                  <span v-if="dueIn(vehicle) !== null && dueIn(vehicle)! <= 30" class="block text-[13px]">{{ dueIn(vehicle)! < 0 ? 'run out' : `${plural(dueIn(vehicle)!, 'day')} left` }}</span>
                </td>
                <td class="num max-md:hidden">
                  {{ vehicle.seats }}
                </td>
                <td class="num max-md:hidden">
                  {{ vehicle.mileage.toLocaleString() }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <label v-if="retired" class="mt-2 flex items-center gap-1.5"><input v-model="withRetired" type="checkbox"> show {{ retired }} retired</label>

        <div class="mb-2 mt-8 flex flex-wrap items-center gap-3">
          <h2 class="mr-auto text-base">
            shop work
          </h2>
          <select v-model="shopFilter" class="input w-auto" aria-label="vehicle">
            <option value="">
              every vehicle
            </option>
            <option v-for="vehicle in vehicles" :key="vehicle.id" :value="vehicle.id">
              {{ vehicle.name }}
            </option>
          </select>
          <button v-if="editable" class="btn" @click="openWork('new')">
            book work
          </button>
        </div>
        <p v-if="!work.length" class="panel px-4 py-5 text-ink-2">
          nothing booked and nothing on record. booked work shows up on the roster as a warning for that day.
        </p>
        <div v-else class="panel overflow-x-auto">
          <table class="grid-table min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">
                  date
                </th>
                <th scope="col">
                  vehicle
                </th>
                <th scope="col">
                  work
                </th>
                <th scope="col">
                  status
                </th>
                <th scope="col" class="text-right!">
                  cost
                </th>
                <th scope="col">
                  <span class="sr-only">actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="record in work" :key="record.id">
                <td class="whitespace-nowrap">
                  {{ record.date }}
                </td>
                <td>{{ nameOf(record.vehicleId) }}</td>
                <td>{{ record.type }}<span v-if="record.notes" class="block text-ink-2">{{ record.notes }}</span></td>
                <td><span class="tag" :class="record.status === 'in-progress' && 'tag-warn'">{{ WORK_STATUS[record.status] }}</span></td>
                <td class="num">
                  {{ record.cost === null ? '' : money(record.cost) }}
                </td>
                <td class="num whitespace-nowrap">
                  <button v-if="editable" class="text-accent hover:underline" @click="openWork(record)">
                    edit
                  </button>
                  <button v-if="record.status === 'scheduled'" class="ml-3 text-accent hover:underline" @click="asking = record.id">
                    sign-off
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </LoadState>

    <ModalForm v-if="editing" :title="editing === 'new' ? 'add a vehicle' : editing.name" :busy="busy" :error="saveError" :submit="editable ? 'save' : 'ok'" @submit="submit" @close="editing = null">
      <fieldset class="flex flex-col gap-3" :disabled="!editable">
        <div class="grid grid-cols-2 gap-3">
          <TextField v-model="form.name" label="name" required maxlength="100" placeholder="Truck 9" autofocus />
          <TextField v-model="form.plate" label="plate" required maxlength="20" />
          <SelectField v-model="form.type" label="type" :options="VEHICLE_TYPES.map(value => ({ value, label: value }))" />
          <SelectField v-model="form.status" label="status" :options="(['available', 'on-route', 'maintenance'] as const).map(value => ({ value, label: STATUS[value] }))" />
          <TextField v-model.number="form.seats" label="seats" type="number" min="1" max="10" required hint="how many can be rostered on it at once" />
          <TextField v-model.number="form.mileage" label="odometer" type="number" min="0" required />
        </div>
        <TextField v-model="form.inspectionDue" label="inspection due" type="date" hint="finishing an inspection moves this a year on" />
        <label v-if="editing !== 'new'" class="flex items-center gap-2"><input v-model="form.retired" type="checkbox"> retired, no longer offered for shifts</label>
      </fieldset>
    </ModalForm>

    <ModalForm v-if="booking" :title="booking === 'new' ? 'book work' : `${nameOf(booking.vehicleId)}, ${booking.type}`" :busy="busy" :error="saveError" @submit="submitWork" @close="booking = null">
      <SelectField v-if="booking === 'new'" v-model="job.vehicleId" label="vehicle" :options="vehicles.map(v => ({ value: v.id, label: v.name }))" />
      <div class="grid grid-cols-2 gap-3">
        <SelectField v-model="job.type" label="work" :options="(['service', 'inspection', 'repair'] as const).map(value => ({ value, label: value }))" />
        <SelectField v-model="job.status" label="status" :options="(['scheduled', 'in-progress', 'completed'] as const).map(value => ({ value, label: WORK_STATUS[value] }))" />
        <TextField v-model="job.date" label="date" type="date" required />
        <TextField v-model="job.odometer" label="odometer" type="number" min="0" />
      </div>
      <TextField v-model="job.cost" label="cost" type="number" min="0" step="0.01" />
      <FormField v-slot="{ id }" label="note">
        <textarea :id="id" v-model="job.notes" class="input" rows="2" maxlength="1000" />
      </FormField>
    </ModalForm>
    <SignOffDialog v-if="asking" entity-type="maintenance" :entity-id="asking" @close="asking = ''" />
  </div>
</template>
