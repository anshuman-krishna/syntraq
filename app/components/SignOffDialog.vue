<script setup lang="ts">
const { entityType, entityId } = defineProps<{ entityType: 'shift' | 'maintenance', entityId: string }>()
const emit = defineEmits<{ close: [] }>()
const { user } = useViewer()
const { show } = useToast()
const { busy, error, save } = useSave(() => 'the sign-off you asked for')
const { data } = useLoad('/api/approvals')
const people = computed(() => (data.value?.approvers ?? []).filter(person => person.id !== user.value?.id).map(person => ({ value: person.id, label: `${person.name}, ${person.role}` })))
const form = reactive({ assignedTo: '', note: '' })
watch(people, list => form.assignedTo ||= list[0]?.value ?? '')

async function submit() {
  if (!await save(() => $fetch('/api/approvals', { method: 'POST', body: { entityType, entityId, ...form } }))) return
  show('asked. the answer will be in your inbox')
  emit('close')
}
</script>

<template>
  <ModalForm title="ask for a sign-off" submit="ask" :busy="busy" :error="error" @submit="submit" @close="emit('close')">
    <p v-if="data && !people.length">
      there's no other manager or admin to ask.
    </p>
    <SelectField v-model="form.assignedTo" label="who" :options="people" required />
    <TextField v-model="form.note" label="what they should know" maxlength="500" />
  </ModalForm>
</template>
