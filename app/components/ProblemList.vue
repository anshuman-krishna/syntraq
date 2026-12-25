<script setup lang="ts">
import type { Conflict } from '#shared/roster'
import { formatDay } from '#shared/time'

// in the past they can be read and not opened. the ones the last change is part of are marked the
// way its shift is on the board
const { conflicts, past = false, changed = null } = defineProps<{ conflicts: Conflict[], past?: boolean, changed?: string | null }>()
defineEmits<{ open: [shiftId: string] }>()
const heading = computed(() => conflicts.length === 0
  ? 'no problems at this point'
  : `${plural(conflicts.length, 'problem')} ${past ? 'at this point' : 'this week'}`)
</script>

<template>
  <section class="panel" aria-label="problems">
    <h2 class="px-3 py-2 text-[14px]">
      {{ heading }}
    </h2>
    <ul v-if="conflicts.length" class="border-t border-line">
      <li v-for="conflict in conflicts" :key="conflict.kind + conflict.shiftIds.join()" class="border-b border-line last:border-0">
        <component
          :is="past ? 'div' : 'button'"
          class="flex w-full gap-2 px-3 py-2 text-left"
          :class="past ? changed && conflict.shiftIds.includes(changed) && 'shadow-[inset_0_0_0_2px_var(--accent)]' : 'hover:bg-sunken'"
          @click="past || $emit('open', conflict.shiftIds.at(-1)!)"
        >
          <span class="w-1 shrink-0 self-stretch" :class="conflict.level === 'block' ? 'bg-bad' : 'bg-warn'" />
          <span><span class="label block" :class="conflict.level === 'block' ? 'text-bad' : 'text-warn'">{{ conflict.level === 'block' ? 'clash' : 'check' }}, {{ formatDay(conflict.date) }}</span>{{ conflict.message }}</span>
        </component>
      </li>
    </ul>
  </section>
</template>
