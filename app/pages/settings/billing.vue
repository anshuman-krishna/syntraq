<script setup lang="ts">
definePageMeta({ needs: 'billing:manage' })
const { user } = useViewer()
const { data, error, refresh } = useFetch('/api/billing', { server: false, lazy: true })
const { busy, error: saveError, save } = useSave()

const plan = computed(() => data.value?.plans.find(item => item.id === data.value!.current))
const rows = computed(() => {
  if (!data.value || !plan.value) return []
  const { usage } = data.value
  return [
    { label: 'active crew', used: usage.crew, max: plan.value.maxEmployees },
    { label: 'sign-ins and open invites', used: usage.users, max: plan.value.maxUsers },
    { label: 'shifts this month', used: usage.shifts, max: plan.value.maxShiftsPerMonth },
    { label: 'checklists', used: usage.checklists, max: plan.value.maxWorkflows },
  ]
})
const buyable = computed(() => data.value?.enabled && !user.value?.demo)
async function go(path: '/api/billing/checkout' | '/api/billing/portal', planId?: string) {
  const reply = await save(() => $fetch<{ url: string }>(path, { method: 'POST', body: planId ? { planId } : undefined }))
  if (reply) location.assign(reply.url)
}

// stripe's checkout sends people back to this address, but anyone can type it, and stripe may
// tell the server a little later. so the page says what the server knows, and keeps asking
const fromCheckout = useRoute().query.paid !== undefined
let asking: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  if (fromCheckout) asking = setInterval(() => data.value?.paid ? clearInterval(asking) : void refresh(), 4000)
})
onBeforeUnmount(() => clearInterval(asking))
</script>

<template>
  <LoadState :pending="!data" :error="error" @retry="refresh()">
    <p v-if="fromCheckout && buyable" class="mb-5 border-l-4 border-accent bg-accent-soft px-3 py-2" role="status">
      {{ data!.paid ? `you're on the ${plan!.name} plan now.` : 'stripe hasn\'t confirmed a payment yet. this page changes by itself when it does.' }}
    </p>
    <SettingsBlock title="what you use" :about="data!.renewsAt ? `renews ${new Date(data!.renewsAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''">
      <table class="grid-table">
        <tbody>
          <tr v-for="row in rows" :key="row.label">
            <td class="pl-0!">
              {{ row.label }}
            </td>
            <td class="num pr-0!" :class="row.used >= row.max ? 'text-bad' : row.used >= row.max * 0.8 && 'text-warn'">
              {{ row.used.toLocaleString() }} of {{ row.max.toLocaleString() }}
            </td>
          </tr>
        </tbody>
      </table>
    </SettingsBlock>
    <SettingsBlock title="plan">
      <ul class="panel">
        <li v-for="offer in data!.plans" :key="offer.id" class="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
          <span class="mr-auto"><span class="font-medium">{{ offer.name }}</span>{{ offer.price ? `, $${offer.price} a month` : '' }}
            <span class="note block">{{ offer.maxEmployees.toLocaleString() }} crew, {{ offer.maxUsers.toLocaleString() }} sign-ins, {{ offer.maxShiftsPerMonth.toLocaleString() }} shifts a month</span></span>
          <span v-if="offer.id === data!.current" class="tag tag-on">yours</span>
          <button v-else-if="buyable && offer.price && !data!.paid" class="btn" :disabled="busy" @click="go('/api/billing/checkout', offer.id)">
            switch
          </button>
        </li>
      </ul>
      <p v-if="saveError" class="mt-3 text-bad" role="alert">
        {{ saveError }}
      </p>
      <button v-if="buyable && data!.paid" class="btn mt-3" :disabled="busy" @click="go('/api/billing/portal')">
        change or cancel at stripe
      </button>
      <p v-if="!data!.enabled" class="mt-3 text-ink-2">
        payments aren't set up on this server, so the plan can't be changed from here.
      </p>
    </SettingsBlock>
  </LoadState>
</template>
