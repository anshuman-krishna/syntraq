<script setup lang="ts">
import { formatDay } from '#shared/time'

const { changes, names } = defineProps<{ changes: RosterChange[], names: BoardNames }>()
const step = defineModel<number>({ required: true })
defineEmits<{ close: [] }>()

const playing = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
function stop() {
  clearInterval(timer)
  playing.value = false
}
function play() {
  if (playing.value) return stop()
  if (step.value === changes.length) step.value = 0
  playing.value = true
  // the whole week in about twenty seconds, however many changes there were
  const pace = Math.max(1, Math.ceil(changes.length / 60))
  timer = setInterval(() => {
    step.value = Math.min(changes.length, step.value + pace)
    if (step.value === changes.length) stop()
  }, 350)
}
onBeforeUnmount(stop)

const text = computed(() => {
  const change = changes[step.value - 1]
  if (!change) return 'before the first change'
  return `${change.userName} ${describeChange(change, names)}, ${formatDay((change.after ?? change.before)!.date)}`
})
const when = computed(() => changes[step.value - 1]?.createdAt)
</script>

<template>
  <section class="panel flex flex-wrap items-center gap-x-3 gap-y-2 border-accent px-3 py-2" aria-label="history of this week">
    <button class="btn w-16" @click="play">
      {{ playing ? 'stop' : 'play' }}
    </button>
    <button class="btn px-2.5" :disabled="step === 0" aria-label="one change back" @click="stop(); step--">
      ‹
    </button>
    <input
      v-model.number="step"
      type="range"
      min="0"
      :max="changes.length"
      class="min-w-40 flex-1 accent-accent"
      aria-label="change"
      :aria-valuetext="text"
      @pointerdown="stop"
    >
    <button class="btn px-2.5" :disabled="step === changes.length" aria-label="one change on" @click="stop(); step++">
      ›
    </button>
    <span class="font-narrow text-ink-2">{{ step }} of {{ changes.length }}</span>
    <button class="btn" @click="$emit('close')">
      back to now
    </button>
    <p class="flex basis-full flex-wrap justify-between gap-x-6">
      <span>{{ text }}<span v-if="when" class="note">, {{ ago(when) }}</span></span>
      <span class="note">this is the past, nothing in it can be changed</span>
    </p>
  </section>
</template>
