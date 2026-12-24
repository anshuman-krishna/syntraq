<script setup lang="ts">
import type { Shift } from '#shared/roster'

// the server decides whose shift it is. this only shows up when it could be yours.
const { shift, mine = undefined } = defineProps<{ shift: Pick<Shift, 'id' | 'status' | 'date' | 'employeeId'>, mine?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const { may } = useViewer()
const { show, fail } = useToast()
const action = computed(() => shift.status === 'scheduled' ? 'start' : shift.status === 'active' ? 'finish' : null)

async function clock() {
  try {
    await $fetch(`/api/shifts/${shift.id}/clock`, { method: 'POST', body: { action: action.value } })
    show(action.value === 'start' ? 'shift started' : 'shift finished')
    emit('done')
  } catch (error) {
    fail(error)
  }
}
</script>

<template>
  <div v-if="action && (mine || may('roster:edit'))">
    <button class="btn w-full" :class="mine && 'btn-main'" @click="clock">
      {{ action }} {{ mine ? 'my shift' : 'this shift for them' }}
    </button>
  </div>
</template>
