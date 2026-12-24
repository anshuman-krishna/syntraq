<script setup lang="ts">
import type { Conflict } from '#shared/roster'
import { formatDay } from '#shared/time'

defineProps<{ conflicts: Conflict[] }>()
defineEmits<{ open: [shiftId: string] }>()
</script>

<template>
  <section class="panel" aria-label="problems">
    <h2 class="border-b border-line px-3 py-2 text-[14px]">
      {{ plural(conflicts.length, 'problem') }} this week
    </h2>
    <ul>
      <li v-for="conflict in conflicts" :key="conflict.kind + conflict.shiftIds.join()" class="border-b border-line last:border-0">
        <button class="flex w-full gap-2 px-3 py-2 text-left hover:bg-sunken" @click="$emit('open', conflict.shiftIds.at(-1)!)">
          <span class="w-1 shrink-0 self-stretch" :class="conflict.level === 'block' ? 'bg-bad' : 'bg-warn'" />
          <span><span class="label block" :class="conflict.level === 'block' ? 'text-bad' : 'text-warn'">{{ conflict.level === 'block' ? 'clash' : 'check' }}, {{ formatDay(conflict.date) }}</span>{{ conflict.message }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
