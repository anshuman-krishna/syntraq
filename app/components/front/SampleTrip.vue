<script setup lang="ts">
import type { Step } from '~/components/StepList.vue'

// the first of the starting points for a checklist, on the list that fills it in
const { name, steps: [...lines] } = STARTERS[0]!
const steps = ref<Step[]>(lines.map(([step, description]) => ({ name: step, description, result: null, note: '' })))
const finished = ref(false)
const left = computed(() => steps.value.filter(step => !step.result).length)
const failed = computed(() => steps.value.filter(step => step.result === 'fail').length)
function answer(index: number, result: Step['result'], note: string) {
  steps.value = steps.value.map((step, at) => at === index ? { ...step, result, note } : step)
  return true
}
function again() {
  steps.value = steps.value.map(step => ({ ...step, result: null, note: '' }))
  finished.value = false
}
</script>

<template>
  <div class="mt-4 rounded border border-line">
    <p class="label border-b border-line bg-sunken px-3 py-1.5">
      {{ name }}, Truck 7
    </p>
    <StepList :steps="steps" :finished="finished" :answer="answer" />
  </div>
  <div class="mt-3 flex min-h-10 flex-wrap items-center gap-3">
    <template v-if="finished">
      <p role="status">
        finished. {{ failed ? `${plural(failed, 'thing')} to fix` : 'everything passed' }}
      </p>
      <button class="btn" @click="again">
        start over
      </button>
    </template>
    <template v-else>
      <button class="btn btn-main" :disabled="left > 0" @click="finished = true">
        finish
      </button>
      <span class="text-ink-2">{{ left ? `${plural(left, 'step')} to go` : 'check your answers. they can\'t be changed after this' }}</span>
    </template>
  </div>
</template>
