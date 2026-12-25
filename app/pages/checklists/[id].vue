<script setup lang="ts">
useHead({ title: 'checklist' })
const route = useRoute()
const { data, error, refresh } = useLoad('/api/checklists')
refreshOn(['checklists'], refresh)
const { fail } = useToast()
const run = computed(() => data.value?.runs.find(item => item.id === route.params.id))

const saving = ref(false)
async function answer(step: number, result: 'pass' | 'fail' | null, note: string) {
  if (saving.value) return false
  saving.value = true
  try {
    await $fetch(`/api/checklists/runs/${run.value!.id}`, { method: 'PATCH', body: { step, result, note } })
    await refresh()
    return true
  } catch (cause) {
    fail(cause)
    return false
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
        <StepList :steps="run.steps" :finished="run.completedAt !== null" :saving="saving" :answer="answer" class="panel" />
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
