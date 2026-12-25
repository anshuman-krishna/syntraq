<script setup lang="ts">
export interface Step {
  name: string
  description: string
  result: 'pass' | 'fail' | null
  note: string
}
const { answer } = defineProps<{
  steps: readonly Step[]
  finished?: boolean
  saving?: boolean
  // says whether it was kept
  answer: (step: number, result: Step['result'], note: string) => Promise<boolean> | boolean
}>()

// the step being failed, which needs a word on what's wrong before it's saved
const failing = ref<number | null>(null)
const note = ref('')
function startFailing(step: number, current: string) {
  failing.value = step
  note.value = current
}
async function give(step: number, result: Step['result'], text = '') {
  if (await answer(step, result, text)) failing.value = null
}
</script>

<template>
  <ol>
    <li v-for="(step, index) in steps" :key="index" class="border-b border-line px-3 py-3 last:border-0">
      <div class="flex items-start gap-3">
        <span class="w-5 shrink-0 text-ink-3">{{ index + 1 }}</span>
        <span class="mr-auto"><span class="font-medium">{{ step.name }}</span><span v-if="step.description" class="block text-ink-2">{{ step.description }}</span>
          <span v-if="step.note" class="block text-bad">{{ step.note }}</span></span>
        <span v-if="finished" class="tag" :class="step.result === 'fail' ? 'tag-bad' : 'tag-on'">{{ step.result }}</span>
        <span v-else class="flex gap-1.5">
          <button class="btn" :aria-pressed="step.result === 'pass'" :aria-label="`${step.name}: pass`" @click="give(index, step.result === 'pass' ? null : 'pass')">pass</button>
          <button class="btn" :aria-pressed="step.result === 'fail'" :aria-label="`${step.name}: fail`" @click="startFailing(index, step.note)">fail</button>
        </span>
      </div>
      <form v-if="failing === index" class="mt-2 flex gap-2 pl-8" @submit.prevent="give(index, 'fail', note)">
        <input v-model="note" class="input" aria-label="what's wrong" placeholder="what's wrong with it?" maxlength="300" required autofocus>
        <button class="btn btn-main" :disabled="saving">
          save
        </button>
      </form>
    </li>
  </ol>
</template>
