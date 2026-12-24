<script setup lang="ts">
import { CREW_ROLES } from '#shared/roster'
import { todayIn } from '#shared/time'

useHead({ title: 'crew' })
const { user, may } = useViewer()
const { data, error, refresh } = useLoad('/api/crew')
refreshOn(['crew'], refresh)
const { show } = useToast()

type Person = NonNullable<typeof data.value>[number]
const search = ref('')
const withLeft = ref(false)
const editable = computed(() => may('crew:edit'))
const list = computed(() => (data.value ?? []).filter(person =>
  (withLeft.value || person.status === 'active') && `${person.name} ${person.role}`.toLowerCase().includes(search.value.trim().toLowerCase())))
const inactive = computed(() => (data.value ?? []).filter(person => person.status === 'inactive').length)

const editing = ref<Person | 'new' | null>(null)
const form = reactive({ name: '', role: 'driver' as Person['role'], email: '', phone: '', hireDate: '', status: 'active' as Person['status'] })
const { busy, error: saveError, field, save } = useSave(() => editing.value === 'new' ? 'the new person' : editing.value?.name ?? '')
function open(person: Person | 'new') {
  if (!editable.value) return
  editing.value = person
  saveError.value = ''
  const { id: _id, ...known } = person === 'new' ? { id: '' } : person
  Object.assign(form, { name: '', role: 'driver', email: '', phone: '', hireDate: todayIn(user.value?.timezone ?? 'UTC'), status: 'active' }, known)
}
async function submit() {
  const person = editing.value
  const { name } = form
  const saved = await save(() => person === 'new'
    ? $fetch('/api/crew', { method: 'POST', body: form })
    : $fetch(`/api/crew/${person!.id}`, { method: 'PUT', body: form }))
  if (!saved) return
  show(person === 'new' ? `${name} is on the crew` : 'saved')
  if (editing.value === person) editing.value = null
  await refresh()
}
useOpenFromLink(data, id => open(id === 'new' ? 'new' : data.value!.find(person => person.id === id) ?? 'new'))
</script>

<template>
  <div class="max-w-5xl">
    <PageHead title="crew" :sub="data?.length ? plural(data.length - inactive, 'person', 'people') : ''">
      <a v-if="may('data:export') && data?.length" class="btn text-ink" href="/api/export/employees" download>export csv</a>
      <button v-if="editable" class="btn btn-main" @click="open('new')">
        add someone
      </button>
    </PageHead>
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <EmptyNote v-if="!data!.length" title="no crew yet">
        add everyone who works shifts. they don't need a sign-in here to be rostered.
        <template v-if="editable" #action>
          <button class="btn btn-main" @click="open('new')">
            add someone
          </button>
        </template>
      </EmptyNote>
      <template v-else>
        <div class="mb-2 flex flex-wrap items-center gap-3">
          <input v-model="search" type="search" class="input max-w-60" placeholder="name or role" aria-label="filter crew">
          <label v-if="inactive" class="flex items-center gap-1.5"><input v-model="withLeft" type="checkbox"> show {{ inactive }} inactive</label>
        </div>
        <div class="panel overflow-x-auto">
          <table class="grid-table">
            <thead>
              <tr>
                <th scope="col">
                  name
                </th>
                <th scope="col">
                  role
                </th>
                <template v-if="editable">
                  <th scope="col">
                    phone
                  </th>
                  <th scope="col" class="max-md:hidden">
                    email
                  </th>
                  <th scope="col" class="max-md:hidden">
                    since
                  </th>
                </template>
              </tr>
            </thead>
            <tbody>
              <tr v-for="person in list" :key="person.id" :data-open="editable || undefined">
                <td>
                  <button v-if="editable" class="text-left font-medium text-accent hover:underline" @click="open(person)">
                    {{ person.name }}
                  </button>
                  <span v-else class="font-medium">{{ person.name }}</span>
                  <span v-if="person.status === 'inactive'" class="tag ml-2">inactive</span>
                </td>
                <td>{{ person.role }}</td>
                <template v-if="editable">
                  <td class="whitespace-nowrap">
                    <a v-if="person.phone" class="text-ink" :href="`tel:${person.phone}`">{{ person.phone }}</a>
                  </td>
                  <td class="max-md:hidden">
                    {{ person.email }}
                  </td>
                  <td class="whitespace-nowrap max-md:hidden">
                    {{ person.hireDate }}
                  </td>
                </template>
              </tr>
              <tr v-if="!list.length">
                <td colspan="5" class="text-ink-2">
                  nobody matches that
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </LoadState>

    <ModalForm v-if="editing" :title="editing === 'new' ? 'add someone' : editing.name" :busy="busy" :error="field ? '' : saveError" @submit="submit" @close="editing = null">
      <TextField v-model="form.name" label="name" required maxlength="100" autofocus :error="field === 'name' ? saveError : ''" />
      <SelectField v-model="form.role" label="role" :options="CREW_ROLES.map(value => ({ value, label: value }))" />
      <TextField v-model="form.email" label="email" type="email" required hint="if they sign in with this address, they see their own shifts" :error="field === 'email' ? saveError : ''" />
      <div class="grid grid-cols-2 gap-3">
        <TextField v-model="form.phone" label="phone" type="tel" maxlength="40" />
        <TextField v-model="form.hireDate" label="since" type="date" required />
      </div>
      <SelectField v-model="form.status" label="status" :options="[{ value: 'active', label: 'active' }, { value: 'inactive', label: 'inactive, keeps their history' }]" />
    </ModalForm>
  </div>
</template>
