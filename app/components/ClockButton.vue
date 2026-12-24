<script setup lang="ts">
import { canStart, type Shift } from '#shared/roster'
import { minutesNowIn } from '#shared/time'

// the server decides whose shift it is. this only shows up when it could be yours.
const { shift, mine = undefined } = defineProps<{ shift: Pick<Shift, 'id' | 'status' | 'date' | 'startTime' | 'endTime'>, mine?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const { user, may } = useViewer()
const { show, fail } = useToast()
const action = computed(() => {
  if (shift.status === 'active') return 'finish'
  return shift.status === 'scheduled' && canStart(shift, minutesNowIn(user.value?.timezone ?? 'UTC')) ? 'start' : null
})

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
