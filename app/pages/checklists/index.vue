<script setup lang="ts">
useHead({ title: 'checklists' })
const { may } = useViewer()
const { data, error, refresh } = useLoad('/api/checklists')
const { data: fleet } = useLoad('/api/fleet')
refreshOn(['checklists'], refresh)
const { show, fail } = useToast()
const editable = computed(() => may('checklists:edit'))

type Checklist = NonNullable<typeof data.value>['checklists'][number]
const lists = computed(() => (data.value?.checklists ?? []).filter(list => editable.value || list.status === 'active'))
const open = computed(() => (data.value?.runs ?? []).filter(run => !run.completedAt))
const finished = computed(() => (data.value?.runs ?? []).filter(run => run.completedAt))

const starting = ref<Checklist | null>(null)
const vehicleId = ref<string | null>(null)
const { busy, error: saveError, save } = useSave(() => editing.value === 'new' ? 'the new checklist' : (editing.value ?? starting.value)?.name ?? '')
async function start() {
  const run = await save(() => $fetch('/api/checklists/runs', { method: 'POST', body: { workflowId: starting.value!.id, vehicleId: vehicleId.value } }))
  if (run) await navigateTo(`/checklists/${run.id}`)
}
const vehicles = computed(() => [
  { value: null, label: 'no vehicle' },
  ...(fleet.value?.vehicles ?? []).filter(vehicle => !vehicle.retired).map(vehicle => ({ value: vehicle.id as string | null, label: vehicle.name })),
])

const editing = ref<Checklist | 'new' | null>(null)
const form = reactive({ name: '', description: '', status: 'active' as Checklist['status'], steps: [] as { name: string, description: string }[] })
function edit(list: Checklist | 'new') {
  editing.value = list
  saveError.value = ''
  if (list === 'new') Object.assign(form, { name: '', description: '', status: 'active', steps: [{ name: '', description: '' }] })
  else Object.assign(form, { name: list.name, description: list.description, status: list.status, steps: list.steps.map(step => ({ ...step })) })
}
function useStarter(starter: typeof STARTERS[number]) {
  Object.assign(form, { name: starter.name, description: starter.description, steps: starter.steps.map(([name, description]) => ({ name, description })) })
}
function moveStep(index: number, by: number) {
  const [step] = form.steps.splice(index, 1)
  form.steps.splice(index + by, 0, step!)
}
async function submit() {
  const list = editing.value
  const body = { ...form, steps: form.steps.filter(step => step.name.trim()) }
  const saved = await save(() => list === 'new'
    ? $fetch('/api/checklists', { method: 'POST', body })
    : $fetch(`/api/checklists/${list!.id}`, { method: 'PUT', body }))
  if (!saved) return
  if (editing.value === list) editing.value = null
  show('saved')
  await refresh()
}
async function remove(list: Checklist) {
  try {
    await $fetch(`/api/checklists/${list.id}`, { method: 'DELETE' })
    editing.value = null
    show(`${list.name} deleted`)
    await refresh()
  } catch (cause) {
    fail(cause)
  }
}
const answered = (run: { steps: { result: string | null }[] }) => run.steps.filter(step => step.result).length
useOpenFromLink(data, (id) => {
  const list = lists.value.find(item => item.id === id)
  if (list && editable.value) edit(list)
  else if (list) starting.value = list
})
</script>

<template>
  <div class="max-w-4xl">
    <PageHead title="checklists">
      <button v-if="editable" class="btn btn-main" @click="edit('new')">
        new checklist
      </button>
    </PageHead>
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <EmptyNote v-if="!lists.length" title="no checklists yet">
        write down what gets checked before a truck leaves, and people tick it off on their phones.
        <template v-if="editable" #action>
          <button class="btn btn-main" @click="edit('new')">
            new checklist
          </button>
        </template>
      </EmptyNote>
      <template v-else>
        <section v-if="open.length" class="mb-6" aria-labelledby="open">
          <h2 id="open" class="mb-2 text-base">
            being filled in
          </h2>
          <ul class="panel">
            <li v-for="run in open" :key="run.id" class="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
              <span class="mr-auto"><span class="font-medium">{{ run.name }}</span>{{ run.vehicleName ? `, ${run.vehicleName}` : '' }}
                <span class="note block">{{ run.startedByName }}, {{ ago(run.createdAt) }}. {{ answered(run) }} of {{ run.steps.length }} checked</span></span>
              <NuxtLink class="btn text-ink" :to="`/checklists/${run.id}`">
                carry on
              </NuxtLink>
            </li>
          </ul>
        </section>

        <section aria-labelledby="lists">
          <h2 id="lists" class="mb-2 text-base">
            lists
          </h2>
          <ul class="panel">
            <li v-for="list in lists" :key="list.id" class="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
              <span class="mr-auto min-w-0"><span class="font-medium">{{ list.name }}</span> <span v-if="list.status !== 'active'" class="tag">{{ list.status }}</span>
                <span class="note block">{{ [plural(list.steps.length, 'step'), list.description].filter(Boolean).join(', ') }}</span></span>
              <button v-if="editable" class="btn" @click="edit(list)">
                edit
              </button>
              <button v-if="list.status === 'active'" class="btn btn-main" @click="starting = list; vehicleId = null; saveError = ''">
                fill in
              </button>
            </li>
          </ul>
        </section>

        <section class="mt-6" aria-labelledby="finished">
          <h2 id="finished" class="mb-2 text-base">
            finished
          </h2>
          <p v-if="!finished.length" class="panel px-4 py-5 text-ink-2">
            none yet
          </p>
          <ul v-else class="panel">
            <li v-for="run in finished" :key="run.id" class="border-b border-line last:border-0">
              <NuxtLink :to="`/checklists/${run.id}`" class="flex items-center gap-3 px-3 py-2 text-ink no-underline hover:bg-sunken hover:no-underline">
                <span class="mr-auto">{{ run.name }}{{ run.vehicleName ? `, ${run.vehicleName}` : '' }} <span class="note">{{ run.startedByName }}, {{ ago(run.completedAt!) }}</span></span>
                <span class="tag" :class="run.failed ? 'tag-bad' : 'tag-on'">{{ run.failed ? `${run.failed} failed` : 'all fine' }}</span>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </template>
    </LoadState>

    <ModalForm v-if="starting" :title="starting.name" submit="start" :busy="busy" :error="saveError" @submit="start" @close="starting = null">
      <SelectField v-model="vehicleId" label="which vehicle" :options="vehicles" />
    </ModalForm>

    <ModalForm v-if="editing" wide :title="editing === 'new' ? 'new checklist' : editing.name" :busy="busy" :error="saveError" @submit="submit" @close="editing = null">
      <div v-if="editing === 'new'" class="flex flex-wrap items-center gap-2">
        <span class="label">start from</span>
        <button v-for="starter in STARTERS" :key="starter.name" type="button" class="btn" @click="useStarter(starter)">
          {{ starter.name.toLowerCase() }}
        </button>
      </div>
      <div class="grid gap-3 md:grid-cols-2">
        <TextField v-model="form.name" label="name" required maxlength="100" autofocus />
        <TextField v-model="form.description" label="when it's used" maxlength="500" />
      </div>
      <fieldset>
        <legend class="label mb-1">
          steps
        </legend>
        <ol class="flex flex-col gap-1.5">
          <li v-for="(step, index) in form.steps" :key="index" class="flex items-center gap-1.5">
            <span class="w-5 shrink-0 text-ink-3">{{ index + 1 }}</span>
            <input v-model="step.name" class="input" :aria-label="`step ${index + 1}`" placeholder="what to check" maxlength="120">
            <input v-model="step.description" class="input max-md:hidden" :aria-label="`detail for step ${index + 1}`" placeholder="what counts as fine" maxlength="500">
            <button type="button" class="btn px-2" :disabled="index === 0" :aria-label="`move step ${index + 1} up`" @click="moveStep(index, -1)">
              ↑
            </button>
            <button type="button" class="btn px-2" :disabled="form.steps.length === 1" :aria-label="`remove step ${index + 1}`" @click="form.steps.splice(index, 1)">
              ×
            </button>
          </li>
        </ol>
        <button type="button" class="btn mt-2" :disabled="form.steps.length >= 50" @click="form.steps.push({ name: '', description: '' })">
          add a step
        </button>
      </fieldset>
      <SelectField v-if="editing !== 'new'" v-model="form.status" label="status" :options="[{ value: 'active', label: 'in use' }, { value: 'draft', label: 'draft, only managers see it' }, { value: 'archived', label: 'archived' }]" />
      <template v-if="editing !== 'new'" #aside>
        <button type="button" class="btn btn-text mr-auto text-bad!" @click="remove(editing)">
          delete
        </button>
      </template>
    </ModalForm>
  </div>
</template>
