<script setup lang="ts">
useHead({ title: 'settings' })
const { may } = useViewer()
const tabs = computed(() => [
  { to: '/settings/account', label: 'account' },
  { to: '/settings/notifications', label: 'notifications' },
  ...(may('company:manage')
    ? [
        { to: '/settings/company', label: 'company' },
        { to: '/settings/team', label: 'team' },
        { to: '/settings/integrations', label: 'integrations' },
        { to: '/settings/billing', label: 'plan' },
        { to: '/settings/activity', label: 'activity' },
      ]
    : []),
])
</script>

<template>
  <div class="max-w-4xl">
    <PageHead title="settings" />
    <nav class="mb-6 flex flex-wrap gap-x-5 gap-y-1 border-b border-line" aria-label="settings">
      <NuxtLink
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="-mb-px whitespace-nowrap border-b-2 border-transparent pb-2 text-ink-2 no-underline hover:text-ink hover:no-underline"
        active-class="border-accent! text-ink! font-semibold"
      >
        {{ tab.label }}
      </NuxtLink>
    </nav>
    <NuxtPage />
  </div>
</template>
