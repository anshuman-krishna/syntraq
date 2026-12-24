<script setup lang="ts">
const { user, has, may } = useViewer()
const route = useRoute()

const links = computed(() => [
  { to: '/today', label: 'today' },
  { to: '/roster', label: 'roster' },
  { to: '/crew', label: 'crew' },
  { to: '/fleet', label: 'fleet' },
  { to: '/checklists', label: 'checklists' },
  { to: '/approvals', label: 'sign-offs' },
  { to: '/chat', label: 'chat' },
  ...(may('reports:read') ? [{ to: '/reports', label: 'hours' }] : []),
  { to: '/settings', label: 'settings' },
])
// what someone on a phone in a cab needs; the rest is behind "more"
const tabs = computed(() => links.value.filter(link => ['/today', '/roster', '/checklists', '/chat'].includes(link.to)))
const moreOpen = ref(false)
const searchOpen = ref(false)
const askOpen = ref(false)
watch(() => route.path, () => moreOpen.value = false)

const people = ref<{ id: string, name: string }[]>([])
onLive((message) => {
  if (message.type === 'present') people.value = message.people
})
onMounted(() => connectLive(async () => {
  await useViewer().reload().catch(() => {})
  if (!user.value) await navigateTo('/login')
}))
onBeforeUnmount(disconnectLive)

const others = computed(() => people.value.filter(person => person.id !== user.value?.id))
const active = (to: string) => route.path === to || route.path.startsWith(`${to}/`)

// a full load, so nothing of this company stays in memory
const leave = () => location.assign('/login')
let browser: BroadcastChannel | undefined
onMounted(() => {
  browser = new BroadcastChannel('signed out')
  browser.onmessage = leave
})
onBeforeUnmount(() => browser?.close())
async function signOut() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  browser?.postMessage('')
  leave()
}

function onKey(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchOpen.value = true
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="min-h-dvh md:grid md:grid-cols-[176px_minmax(0,1fr)]">
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-panel focus:p-2">skip to the page</a>

    <aside class="sticky top-0 hidden h-dvh flex-col border-r border-line bg-panel md:flex" data-no-print>
      <div class="px-4 pb-3 pt-4">
        <p class="font-semibold leading-tight">
          {{ user?.companyName }}
        </p>
        <p v-if="user?.demo" class="mt-1 text-[13px] text-ink-3">
          sample company, yours for 24 hours
        </p>
      </div>
      <nav aria-label="pages" class="flex flex-col">
        <NuxtLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          class="border-l-[3px] px-[13px] py-1.5 text-ink no-underline hover:bg-sunken hover:no-underline"
          :class="active(link.to) ? 'border-accent bg-accent-soft font-semibold' : 'border-transparent'"
          :aria-current="active(link.to) ? 'page' : undefined"
        >
          {{ link.label }}
        </NuxtLink>
      </nav>
      <div class="mt-auto px-4 pb-4 text-[13px] text-ink-2">
        <p v-if="others.length" class="mb-3">
          also here: {{ others.map(person => person.name.split(' ')[0]).join(', ') }}
        </p>
        <p>{{ user?.name }}, {{ user?.role }}</p>
        <button class="mt-1 text-accent hover:underline" @click="signOut">
          sign out
        </button>
      </div>
    </aside>

    <div class="flex min-w-0 flex-col">
      <div class="flex items-center gap-2 border-b border-line bg-panel px-3 py-2 md:px-6" data-no-print>
        <span class="truncate font-semibold md:hidden">{{ user?.companyName }}</span>
        <button class="btn ml-auto font-normal text-ink-2 md:ml-0 md:w-64 md:justify-between" @click="searchOpen = true">
          <span>search</span><kbd class="hidden font-sans text-[13px] text-ink-3 md:inline">ctrl k</kbd>
        </button>
        <span class="hidden md:block md:flex-1" />
        <button v-if="has.assistant && !user?.demo" class="btn" :aria-expanded="askOpen" @click="askOpen = !askOpen">
          ask
        </button>
        <NotificationMenu />
      </div>
      <main id="main" class="min-w-0 flex-1 px-3 pb-24 pt-4 md:px-6 md:pb-8">
        <slot />
      </main>
    </div>

    <nav
      class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line-strong bg-panel pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="pages"
      data-no-print
    >
      <NuxtLink
        v-for="tab in tabs"
        :key="tab.to"
        :to="tab.to"
        class="flex h-13 items-center justify-center border-t-[3px] text-[13px] text-ink no-underline"
        :class="active(tab.to) ? 'border-accent font-semibold' : 'border-transparent'"
        :aria-current="active(tab.to) ? 'page' : undefined"
      >
        {{ tab.label }}
      </NuxtLink>
      <button
        class="h-13 border-t-[3px] text-[13px]"
        :class="tabs.some(tab => active(tab.to)) ? 'border-transparent' : 'border-accent font-semibold'"
        :aria-expanded="moreOpen"
        @click="moreOpen = !moreOpen"
      >
        more
      </button>
      <div v-if="moreOpen" class="absolute inset-x-0 bottom-full border-t border-line-strong bg-panel py-2">
        <NuxtLink
          v-for="link in links.filter(l => !tabs.includes(l))"
          :key="link.to"
          :to="link.to"
          class="block px-5 py-2.5 text-ink no-underline"
          :class="active(link.to) && 'font-semibold'"
        >
          {{ link.label }}
        </NuxtLink>
        <button class="block w-full px-5 py-2.5 text-left text-ink-2" @click="signOut">
          sign out {{ user?.name }}
        </button>
      </div>
    </nav>

    <SearchDialog v-if="searchOpen" :pages="links" @close="searchOpen = false" />
    <AskPanel v-if="askOpen" @close="askOpen = false" />
  </div>
</template>
