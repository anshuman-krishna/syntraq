<script setup lang="ts">
useHead({ title: 'checklist' })
const route = useRoute()
const { data, error, refresh } = useFetch('/api/checklists', { server: false, lazy: true })
refreshOn(['checklists'], refresh)
const { fail } = useToast()
const run = computed(() => data.value?.runs.find(item => item.id === route.params.id))

// the step being failed, which needs a word on what's wrong before it's saved
const failing = ref<number | null>(null)
const note = ref('')
const saving = ref(false)
async function answer(step: number, result: 'pass' | 'fail' | null, text = '') {
  if (saving.value) return
  saving.value = true
  try {
    await $fetch(`/api/checklists/runs/${run.value!.id}`, { method: 'PATCH', body: { step, result, note: text } })
    failing.value = null
    await refresh()
  } catch (cause) {
    fail(cause)
  } finally {
    saving.value = false
  }
}
const left = computed(() => run.value?.steps.filter(step => !step.result).length ?? 0)
async function finish() {
  saving.value = true
  await $fetch(`/api/checklists/runs/${run.value!.id}/finish`, { method: 'POST' }).catch(fail)
  await refresh()
  saving.value = false
}
function startFailing(step: number, current: string) {
  failing.value = step
  note.value = current
}
</script>

<template>
  <div class="max-w-xl">
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <EmptyNote v-if="!run" title="this one isn't here any more">
        only the latest fifty are kept on hand.
        <template #action>
          <NuxtLink class="btn text-ink" to="/checklists">
            all checklists
          </NuxtLink>
        </template>
      </EmptyNote>
      <template v-else>
        <PageHead :title="run.vehicleName ? `${run.name}, ${run.vehicleName}` : run.name" :sub="`started by ${run.startedByName}, ${ago(run.createdAt)}`" />
        <p v-if="run.completedAt" class="mb-4 border-l-4 px-3 py-2" :class="run.failed ? 'border-bad bg-bad-soft' : 'border-accent bg-accent-soft'" role="status">
          finished {{ ago(run.completedAt) }}. {{ run.failed ? `${plural(run.failed, 'thing')} to fix` : 'everything passed' }}
        </p>
        <ol class="panel">
          <li v-for="(step, index) in run.steps" :key="index" class="border-b border-line px-3 py-3 last:border-0">
            <div class="flex items-start gap-3">
              <span class="w-5 shrink-0 text-ink-3">{{ index + 1 }}</span>
              <span class="mr-auto"><span class="font-medium">{{ step.name }}</span><span v-if="step.description" class="block text-ink-2">{{ step.description }}</span>
                <span v-if="step.note" class="block text-bad">{{ step.note }}</span></span>
              <span v-if="run.completedAt" class="tag" :class="step.result === 'fail' ? 'tag-bad' : 'tag-on'">{{ step.result }}</span>
              <span v-else class="flex gap-1.5">
                <button class="btn" :aria-pressed="step.result === 'pass'" :aria-label="`${step.name}: pass`" @click="answer(index, step.result === 'pass' ? null : 'pass')">pass</button>
                <button class="btn" :aria-pressed="step.result === 'fail'" :aria-label="`${step.name}: fail`" @click="startFailing(index, step.note)">fail</button>
              </span>
            </div>
            <form v-if="failing === index" class="mt-2 flex gap-2 pl-8" @submit.prevent="answer(index, 'fail', note)">
              <input v-model="note" class="input" aria-label="what's wrong" placeholder="what's wrong with it?" maxlength="300" required autofocus>
              <button class="btn btn-main" :disabled="saving">
                save
              </button>
            </form>
          </li>
        </ol>
        <div v-if="!run.completedAt" class="mt-4 flex items-center gap-3">
          <button class="btn btn-main" :disabled="left > 0 || saving" @click="finish">
            finish
          </button>
          <span class="text-ink-2">{{ left ? `${plural(left, 'step')} to go` : 'check your answers. they can\'t be changed after this' }}</span>
        </div>
        <NuxtLink class="mt-4 inline-block" to="/checklists">
          all checklists
        </NuxtLink>
      </template>
    </LoadState>
  </div>
</template>
