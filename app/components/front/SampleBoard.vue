<script setup lang="ts">
import { clock } from '~/county/day'

const day = useSampleDay()
const rows: BoardRow[] = day.crew.map(person => ({ id: person.id, label: person.name, detail: person.role }))
const says = computed(() => day.refused || day.message?.message)
const bad = computed(() => day.refused !== '' || day.message?.level === 'block')
</script>

<template>
  <div class="panel">
    <DayBoard
      class="border-0! rounded-none!"
      :date="day.date"
      :rows="rows"
      by="crew"
      :shifts="day.now.shifts"
      :names="day.names"
      :problems="day.problems"
      :dragging="day.draft?.id ?? null"
      :now="day.minute"
      editable
      @draft="day.onDraft"
      @commit="day.commit"
    />
    <!-- a row grows while a shift is over it, and the board gets longer than the window. what the move breaks has to stay in sight -->
    <div
      class="z-30 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-b-[inherit] border-t border-line bg-panel px-3 py-2"
      :class="says && 'sticky bottom-0'"
    >
      <p class="min-w-0 flex-1 basis-72" role="status" :class="bad ? 'text-bad' : says ? 'text-warn' : 'text-ink-2'">
        <template v-if="says">
          {{ says }}
        </template>
        <template v-else>
          no problems.
          <span class="pointer-coarse:hidden">pull Tom's shift earlier, or drop Ray's morning on Priya's row</span>
          <span class="hidden pointer-coarse:inline">hold Ray's morning shift, then drag it onto Priya's row</span>
        </template>
      </p>
      <!-- the clock belongs to the trucks behind the board. without them there is nothing to set -->
      <div v-if="day.scene !== 'none'" class="flex basis-full items-center gap-2 sm:basis-auto">
        <button v-if="day.scene !== 'still'" class="btn w-16" :disabled="day.scene === 'waiting'" @click="day.playing = !day.playing">
          {{ day.playing ? 'stop' : 'play' }}
        </button>
        <input
          v-model.number="day.minute"
          type="range"
          :min="day.from"
          :max="day.to"
          step="5"
          class="w-full min-w-32 accent-accent sm:w-56"
          aria-label="time of day"
          :aria-valuetext="clock(day.minute)"
          :disabled="day.scene === 'waiting'"
          @pointerdown="day.playing = false"
          @keydown="day.playing = false"
        >
        <span class="w-11 text-right font-narrow font-medium">{{ clock(day.minute) }}</span>
      </div>
    </div>
  </div>
</template>
