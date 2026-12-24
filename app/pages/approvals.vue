<script setup lang="ts">
useHead({ title: 'sign-offs' })
const { user } = useViewer()
const { data, error, refresh } = useFetch('/api/approvals', { server: false, lazy: true })
refreshOn(['approvals'], refresh)
const { show, fail } = useToast()

const items = computed(() => data.value?.approvals ?? [])
const pending = computed(() => items.value.filter(item => item.status === 'pending'))
const answered = computed(() => items.value.filter(item => item.status !== 'pending'))
// an admin can stand in for someone who's away, but nobody answers their own request
const canAnswer = (item: typeof items.value[number]) => !item.mine && (item.forMe || user.value?.role === 'admin')

async function resolve(id: string, status: 'approved' | 'rejected') {
  try {
    await $fetch(`/api/approvals/${id}/resolve`, { method: 'POST', body: { status } })
    show(status)
  } catch (cause) {
    fail(cause)
  }
  await refresh()
}
</script>

<template>
  <div class="max-w-3xl">
    <PageHead title="sign-offs" sub="ask for one from a shift, or from booked shop work" />
    <LoadState :pending="!data" :error="error" @retry="refresh()">
      <EmptyNote v-if="!items.length" title="nothing has needed a sign-off">
        when a shift runs long or a repair costs real money, whoever is planning it can ask a manager to agree first.
      </EmptyNote>
      <template v-else>
        <p v-if="!pending.length" class="panel mb-6 px-4 py-4 text-ink-2">
          nothing is waiting
        </p>
        <ul v-else class="panel mb-6">
          <li v-for="item in pending" :key="item.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-3 last:border-0">
            <span class="mr-auto min-w-0">
              <NuxtLink v-if="item.link" :to="item.link" class="font-medium">{{ item.subject }}</NuxtLink><span v-else class="font-medium">{{ item.subject }}</span>
              <span v-if="item.note" class="block">{{ item.note }}</span>
              <span class="note block">{{ item.mine ? 'you' : item.requestedBy }} asked {{ item.forMe ? 'you' : item.assignedTo }}, {{ ago(item.createdAt) }}</span>
            </span>
            <span v-if="canAnswer(item)" class="flex gap-2">
              <button class="btn" @click="resolve(item.id, 'rejected')">reject</button>
              <button class="btn btn-main" @click="resolve(item.id, 'approved')">approve</button>
            </span>
            <span v-else class="tag">waiting</span>
          </li>
        </ul>
        <template v-if="answered.length">
          <h2 class="mb-2 text-base">
            answered
          </h2>
          <ul class="panel">
            <li v-for="item in answered" :key="item.id" class="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0">
              <span class="mr-auto">{{ item.subject }} <span class="note block">{{ item.requestedBy }} asked {{ item.assignedTo }}, answered {{ ago(item.resolvedAt!) }}</span></span>
              <span class="tag" :class="item.status === 'approved' ? 'tag-on' : 'tag-bad'">{{ item.status }}</span>
            </li>
          </ul>
        </template>
      </template>
    </LoadState>
  </div>
</template>
