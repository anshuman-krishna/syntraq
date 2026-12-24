<script setup lang="ts">
const open = ref(false)
const root = useTemplateRef('root')
const { data, refresh } = useFetch('/api/notifications', { server: false, lazy: true })
refreshOn(['notifications'], refresh)

async function read(id?: string) {
  await $fetch('/api/notifications/read', { method: 'POST', body: { id } }).catch(() => {})
  await refresh()
}
function onPointer(event: Event) {
  if (!root.value?.contains(event.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('pointerdown', onPointer))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointer))
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="open = false">
    <button class="btn" :aria-expanded="open" @click="open = !open">
      inbox<span v-if="data?.unread" class="font-semibold text-accent">{{ data.unread }}</span>
    </button>
    <div v-if="open" class="panel absolute right-0 top-full z-40 mt-1 w-[min(360px,calc(100vw-24px))] border-line-strong">
      <div class="flex items-center border-b border-line px-3 py-2">
        <h2 class="mr-auto text-[14px]">
          inbox
        </h2>
        <button v-if="data?.unread" class="text-[13px] text-accent" @click="read()">
          mark all read
        </button>
      </div>
      <p v-if="!data?.items.length" class="px-3 py-5 text-ink-2">
        nothing yet. changes to your shifts, sign-offs and replies turn up here.
      </p>
      <ul v-else class="max-h-96 overflow-y-auto">
        <li v-for="item in data.items" :key="item.id" class="border-b border-line last:border-0">
          <NuxtLink
            :to="item.link ?? '/today'"
            class="block px-3 py-2 text-ink no-underline hover:bg-sunken hover:no-underline"
            :class="!item.read && 'border-l-[3px] border-accent'"
            @click="read(item.id); open = false"
          >
            <span class="flex gap-2"><span class="mr-auto" :class="!item.read && 'font-semibold'">{{ item.title }}</span><span class="note shrink-0">{{ ago(item.createdAt) }}</span></span>
            <span class="text-ink-2">{{ item.message }}</span>
          </NuxtLink>
        </li>
      </ul>
    </div>
  </div>
</template>
