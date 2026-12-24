<script setup lang="ts">
import { addDays, formatDay } from '#shared/time'

const { week } = defineProps<{ week: string }>()
const emit = defineEmits<{ close: [] }>()
const roster = useRoster()
const { show, fail } = useToast()
const { busy, error, save } = useSave(() => adding.value ? 'the pattern' : 'the week you filled')
const { data: templates, refresh } = useLoad('/api/shift-templates')

const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']] as const
const choice = ref('copy')
const adding = ref(false)
const form = reactive({ name: '', employeeId: '', vehicleId: null as string | null, startTime: '07:00', endTime: '15:00', weekdays: [1, 2, 3, 4, 5] as number[] })
const skipped = ref<string[]>([])
const added = ref(0)
const done = ref(false)

const label = (template: { employeeId: string, startTime: string, endTime: string, weekdays: number[] }) =>
  `${roster.crewById.get(template.employeeId)?.name ?? 'someone who left'}, ${template.startTime} to ${template.endTime}, ${DAYS.filter(([n]) => template.weekdays.includes(n)).map(([, name]) => name).join(' ')}`

async function submit() {
  if (done.value) return emit('close')
  if (adding.value) {
    const made = await save(() => $fetch<{ id: string }>('/api/shift-templates', { method: 'POST', body: form }))
    if (!made) return
    await refresh()
    choice.value = made.id
    adding.value = false
    return
  }
  const result = await save(() => choice.value === 'copy'
    ? roster.fill('/api/roster/copy-week', { from: addDays(week, -7), to: week })
    : roster.fill(`/api/shift-templates/${choice.value}/apply`, { weekStart: week }))
  if (!result) return
  if (result.skipped.length === 0) {
    show(`${plural(result.added, 'shift')} added`, { action: { label: 'undo', run: () => void roster.undo().catch(fail) } })
    return emit('close')
  }
  added.value = result.added
  skipped.value = result.skipped
  done.value = true
}
async function removeTemplate(id: string) {
  await $fetch(`/api/shift-templates/${id}`, { method: 'DELETE' }).catch(fail)
  if (choice.value === id) choice.value = 'copy'
  await refresh()
}
</script>

<template>
  <ModalForm
    :title="`fill the week of ${formatDay(week)}`"
    :submit="done ? 'ok' : adding ? 'save the pattern' : 'fill'"
    :busy="busy"
    :error="error"
    @submit="submit"
    @close="emit('close')"
  >
    <template v-if="done">
      <p>{{ plural(added, 'shift') }} added. {{ skipped.length }} didn't fit:</p>
      <ul class="flex flex-col gap-1">
        <li v-for="reason in skipped" :key="reason" class="border-l-4 border-warn bg-warn-soft px-2 py-1">
          {{ reason }}
        </li>
      </ul>
    </template>
    <template v-else-if="adding">
      <TextField v-model="form.name" label="name" placeholder="Tom, nights" required maxlength="100" />
      <SelectField v-model="form.employeeId" label="who" :options="roster.facts.crew.filter(p => p.status === 'active').map(p => ({ value: p.id, label: p.name }))" required />
      <SelectField v-model="form.vehicleId" label="vehicle" :options="[{ value: null, label: 'none' }, ...roster.facts.vehicles.filter(v => !v.retired).map(v => ({ value: v.id as string | null, label: v.name }))]" />
      <div class="grid grid-cols-2 gap-3">
        <TextField v-model="form.startTime" label="from" type="time" required />
        <TextField v-model="form.endTime" label="to" type="time" required />
      </div>
      <fieldset class="flex flex-wrap gap-x-4 gap-y-1">
        <legend class="label mb-1">
          days
        </legend>
        <label v-for="[n, name] in DAYS" :key="n" class="flex items-center gap-1.5"><input v-model="form.weekdays" type="checkbox" :value="n"> {{ name }}</label>
      </fieldset>
    </template>
    <template v-else>
      <p class="text-ink-2">
        shifts that would clash with what's already there are left out, and you'll see which.
      </p>
      <label class="flex items-center gap-2"><input v-model="choice" type="radio" value="copy"> copy the week before</label>
      <div v-for="template in templates" :key="template.id" class="flex items-start gap-2">
        <label class="flex flex-1 gap-2"><input v-model="choice" type="radio" :value="template.id" class="mt-0.5"><span>{{ template.name }}<span class="note block">{{ label(template) }}</span></span></label>
        <button type="button" class="text-[13px] text-ink-3 hover:text-bad" @click="removeTemplate(template.id)">
          remove
        </button>
      </div>
      <button type="button" class="btn self-start" @click="adding = true">
        new pattern
      </button>
    </template>
  </ModalForm>
</template>
