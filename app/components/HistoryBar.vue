<script setup lang="ts">
import { formatDay } from '#shared/time'

const { changes, names } = defineProps<{ changes: RosterChange[], names: BoardNames }>()
const step = defineModel<number>({ required: true })
// settled is when it comes to rest on a change, stepped to by hand or left there by the playing
const emit = defineEmits<{ close: [], settled: [] }>()

const playing = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
function stop() {
  clearInterval(timer)
  playing.value = false
}
function rest(at: number) {
  stop()
  step.value = at
  emit('settled')
}
function play() {
  if (playing.value) return rest(step.value)
  if (step.value === changes.length) step.value = 0
  playing.value = true
  // the whole week in about twenty seconds, however many changes there were
  const pace = Math.max(1, Math.ceil(changes.length / 60))
  timer = setInterval(() => {
    const next = Math.min(changes.length, step.value + pace)
    if (next === changes.length) rest(next)
    else step.value = next
  }, 350)
}
onBeforeUnmount(stop)

const text = computed(() => {
  const change = changes[step.value - 1]
  if (!change) return 'before the first change'
  const { before, after, userName } = change
  const what = `${userName} ${describeChange(change, names)}`
  // a move has said both days already
  return before && after && before.date !== after.date ? what : `${what}, ${formatDay((after ?? before)!.date)}`
})
const when = computed(() => changes[step.value - 1]?.createdAt)
</script>

<template>
  <section class="panel flex flex-wrap items-center gap-x-3 gap-y-2 border-accent px-3 py-2" aria-label="history of this week">
    <button class="btn w-16" @click="play">
      {{ playing ? 'stop' : 'play' }}
    </button>
    <button class="btn px-2.5" :disabled="step === 0" aria-label="one change back" @click="rest(step - 1)">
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
      @change="rest(($event.target as HTMLInputElement).valueAsNumber)"
    >
    <button class="btn px-2.5" :disabled="step === changes.length" aria-label="one change on" @click="rest(step + 1)">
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
